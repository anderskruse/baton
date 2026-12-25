// Finds git repos, reads their notes and git state, and sets stafet up in them.
import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import {
  parseDecision, parseHandoff, parseTask, parseYaml, withStatus,
  type Commit, type Handoff, type Project, type ProjectDetail,
} from './notes.ts';

const run = promisify(execFile);
const SKILL = '.claude/skills/stafet';
const OLD_SKILLS = ['.claude/skills/varvar', '.claude/skills/baton']; // stafet's earlier names
const SKILL_FILES = ['SKILL.md', 'handoff.sh'];
const OWN_SKILL = fileURLToPath(new URL(`../${SKILL}/`, import.meta.url));
const NOT_WORK = ['.project', 'backlog', 'AGENTS.md', 'CLAUDE.md', SKILL, ...OLD_SKILLS].map((p) => `:(exclude)${p}`);

export const AGENTS_SECTION = `## stafet
- Project notes are Markdown files: handoffs and decisions in .project/, tasks in backlog/. Read ${SKILL}/SKILL.md for how to write them.
- At the start, run \`sh ${SKILL}/handoff.sh install\` and read the newest handoff in .project/handoffs/.
- Every commit that changes code contains this session's handoff, up to date. A git hook checks it.
- Record lasting choices in .project/decisions/, not only in chat.
`;

export interface Config { roots: string[]; repos: string[]; ignore: string[]; max_depth: number; port: number; open_browser: boolean }

export async function loadConfig(): Promise<Config> {
  const file = path.join(process.env.STAFET_HOME ?? path.join(os.homedir(), '.stafet'), 'config.yaml');
  let text = await read(file);
  if (text === null) {
    text = '# Folders to scan for git repos.\nroots:\n  - ~/code\n';
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, text);
    console.log(`Created ${file}. Edit "roots" if your repos are somewhere else.`);
  }
  const config = { roots: [], repos: [], ignore: ['node_modules'], max_depth: 3, port: 4319, open_browser: true, ...parseYaml(text) } as Config;
  const expand = (p: string) => path.resolve(p.replace(/^~(?=\/|$)/, os.homedir()));
  return { ...config, roots: (config.roots ?? []).map(expand), repos: (config.repos ?? []).map(expand) };
}

const read = (file: string) => fs.readFile(file, 'utf8').catch(() => null);

async function git(cwd: string, ...args: string[]): Promise<string> {
  // No optional locks: looking at a repo must never get in the way of a git command running there.
  const env = { ...process.env, GIT_OPTIONAL_LOCKS: '0' };
  const { stdout } = await run('git', ['-c', 'core.quotepath=off', ...args], { cwd, env, maxBuffer: 32 << 20 });
  return stdout.trimEnd();
}
const tryGit = (cwd: string, ...args: string[]) => git(cwd, ...args).catch(() => '');

/** Repo id (its path below the root) → absolute path. */
export async function findRepos(config: Config): Promise<Map<string, string>> {
  const found = new Map<string, string>();
  async function walk(dir: string, root: string, depth: number): Promise<void> {
    const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
    if (entries.some((e) => e.name === '.git')) {
      found.set(path.relative(root, dir) || path.basename(dir), dir);
    } else if (depth > 0) {
      const dirs = entries.filter((e) => e.isDirectory() && !e.name.startsWith('.') && !config.ignore.includes(e.name));
      await Promise.all(dirs.map((e) => walk(path.join(dir, e.name), root, depth - 1)));
    }
  }
  await Promise.all(config.roots.map((r) => walk(r, r, config.max_depth)));
  await Promise.all(config.repos.map((r) => walk(r, path.dirname(r), 0)));
  return found;
}

/** Every Markdown file in a folder, parsed. */
async function readNotes<T>(dir: string, parse: (file: string, text: string) => T): Promise<T[]> {
  const files = (await fs.readdir(dir).catch(() => [])).filter((f) => f.endsWith('.md'));
  return Promise.all(files.map(async (f) => parse(f, (await read(path.join(dir, f))) ?? '')));
}

async function readHandoffs(repo: string): Promise<Handoff[]> {
  const list = await readNotes(path.join(repo, '.project/handoffs'), parseHandoff);
  return list.sort((a, b) => b.date.localeCompare(a.date) || b.file.localeCompare(a.file));
}

async function log(repo: string, ...args: string[]): Promise<Commit[]> {
  const out = await tryGit(repo, 'log', '--format=%h%x1f%cI%x1f%an%x1f%s', ...args);
  return out.split('\n').filter(Boolean).map((line) => {
    const [sha, date, author, subject] = line.split('\x1f');
    return { sha, date, author, subject };
  });
}

async function setupState(repo: string): Promise<Project['setup']> {
  if (!(await fs.stat(path.join(repo, '.project')).catch(() => null))) return 'none';
  const same = async (file: string) => (await read(path.join(repo, SKILL, file))) === (await read(path.join(OWN_SKILL, file)));
  const hook = path.resolve(repo, await tryGit(repo, 'rev-parse', '--git-path', 'hooks/pre-commit'));
  const checks = await Promise.all([
    ...SKILL_FILES.map(same),
    // Our copy, or the repo's own hook calling our script.
    Promise.all([read(hook), read(path.join(OWN_SKILL, 'handoff.sh'))]).then(([a, b]) => a === b || !!a?.includes(`${SKILL}/handoff.sh`)),
    read(path.join(repo, 'AGENTS.md')).then((text) => !!text && withSection(text) === text),
  ]);
  return checks.every(Boolean) ? 'ok' : 'outdated';
}

export async function readProject(id: string, repo: string): Promise<ProjectDetail> {
  const [status, last, handoffs, decisions, tasks, backlog, meta, setup, noted] = await Promise.all([
    tryGit(repo, 'status', '--porcelain=v2', '--branch', '--untracked-files=all'),
    log(repo, '-1'),
    readHandoffs(repo),
    readNotes(path.join(repo, '.project/decisions'), parseDecision),
    readNotes(path.join(repo, 'backlog/tasks'), parseTask),
    read(path.join(repo, 'backlog/config.yml')),
    read(path.join(repo, '.project/project.yaml')),
    setupState(repo),
    tryGit(repo, 'log', '-1', '--format=%H', '--', '.project/handoffs'),
  ]);
  const branch = /^# branch\.head (.+)$/m.exec(status)?.[1] ?? '';
  const ab = /^# branch\.ab \+(\d+) -(\d+)$/m.exec(status);
  const { name, summary } = parseYaml(meta ?? '');
  const statuses = parseYaml(backlog ?? '').statuses;
  const current = handoffs.find((h) => h.branch === branch) ?? handoffs[0];
  return {
    id,
    name: String(name ?? path.basename(repo)),
    summary: String(summary ?? ''),
    path: repo,
    branch,
    lastCommit: last[0] ?? null,
    uncommitted: status.split('\n').filter((l) => l && !l.startsWith('#')).length,
    ahead: Number(ab?.[1] ?? 0),
    behind: Number(ab?.[2] ?? 0),
    setup,
    handoff: current ? { ...current, body: undefined } as Omit<Handoff, 'body'> : null,
    unhandled: noted ? await log(repo, '--no-merges', `${noted}..HEAD`, '--', '.', ...NOT_WORK) : [],
    handoffs,
    decisions: decisions.sort((a, b) => b.file.localeCompare(a.file)),
    tasks: tasks.sort((a, b) => a.file.localeCompare(b.file, 'en', { numeric: true })),
    taskStatuses: Array.isArray(statuses) ? statuses.map(String) : ['To Do', 'In Progress', 'Done'],
  };
}

export async function setStatus(repo: string, kind: 'tasks' | 'decisions', file: string, status: string): Promise<void> {
  const dir = path.join(repo, kind === 'tasks' ? 'backlog/tasks' : '.project/decisions');
  if (!(await fs.readdir(dir)).includes(file)) throw new Error(`No such file: ${file}`);
  const target = path.join(dir, file);
  await fs.writeFile(target, withStatus(await fs.readFile(target, 'utf8'), status));
}

/** AGENTS.md with a current stafet section. Everything outside that section is kept. */
export function withSection(text: string): string {
  const start = /^## +(stafet|baton|varvar)\s*$/m.exec(text);
  if (!start) return `${text.trimEnd()}\n\n${AGENTS_SECTION}`.trimStart();
  const rest = text.slice(start.index + start[0].length);
  const next = /^#{1,2} /m.exec(rest);
  return text.slice(0, start.index) + AGENTS_SECTION + (next ? `\n${rest.slice(next.index)}` : '');
}

/** Set stafet up in a repo, or bring it up to date. Commits nothing. Returns a warning, if any. */
export async function setUp(repo: string): Promise<string> {
  const file = (name: string) => path.join(repo, name);
  await fs.mkdir(file('.project/handoffs'), { recursive: true });
  await fs.mkdir(file('.project/decisions'), { recursive: true });
  await fs.mkdir(file(SKILL), { recursive: true });
  if ((await read(file('.project/project.yaml'))) === null) {
    await fs.writeFile(file('.project/project.yaml'), `name: ${JSON.stringify(path.basename(repo))}\nsummary: ""\n`);
  }
  for (const f of SKILL_FILES) {
    const text = await fs.readFile(path.join(OWN_SKILL, f), 'utf8');
    if ((await read(file(`${SKILL}/${f}`))) !== text) await fs.writeFile(file(`${SKILL}/${f}`), text);
  }
  for (const old of OLD_SKILLS) {
    for (const f of SKILL_FILES) await fs.rm(file(`${old}/${f}`), { force: true });
    await fs.rmdir(file(old)).catch(() => {}); // only when empty
  }
  await fs.writeFile(file('AGENTS.md'), withSection((await read(file('AGENTS.md'))) ?? `# ${path.basename(repo)}\n`));
  const claude = (await read(file('CLAUDE.md'))) ?? '';
  if (!claude.includes('AGENTS.md')) await fs.writeFile(file('CLAUDE.md'), `${claude.trimEnd()}\n\n@AGENTS.md\n`.trimStart());
  return run('sh', [`${SKILL}/handoff.sh`, 'install'], { cwd: repo }).then(() => '', (e) => String(e.stderr || e.message).trim());
}
