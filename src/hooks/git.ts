// varvar's git hooks, so handoffs and decisions travel with the work:
// - pre-commit stages pending project notes (.project/, backlog/) into the commit,
//   plus the varvar skill, and AGENTS.md when its only change is a refreshed varvar section.
// - commit-msg adds the handoff and the new or changed decisions to the message.
// Neither ever blocks a commit. Both do nothing in repos without .project/.
// Turn them off per repo with `varvar setup git --remove` (sets varvar.hooks=false).
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { AGENTS_MD, refreshHubSnippet } from '../shared/agents.js';
import { addCommitNotes, hasCommitNotes } from '../shared/commitMessage.js';
import { SKILL_FILE } from '../shared/skill.js';
import { PROJECT_DIR } from '../shared/projectMeta.js';
import { stagedCommitNotes } from '../node/commit.js';
import { exists, readText } from '../node/fsutil.js';
import { git, repoRoot } from '../node/git.js';
import { AGENT_WRITABLE } from '../node/writes.js';
import { hubCommandParts, shellQuote } from './setup.js';

export const GIT_HOOKS = ['pre-commit', 'commit-msg'] as const;
export type GitHookName = (typeof GIT_HOOKS)[number];

const MARK = '# varvar git hook';
const OPT_OUT_KEY = 'varvar.hooks';

const PURPOSE: Record<GitHookName, string> = {
  'pre-commit': 'adds pending project notes (.project/, backlog/, the varvar skill) to the commit',
  'commit-msg': 'adds the handoff and decisions to the commit message',
};

export function gitHookScript(name: GitHookName, [node, bin]: string[] = hubCommandParts()): string {
  return `#!/bin/sh
${MARK}: ${PURPOSE[name]}. Never blocks a commit.
# Remove with: varvar setup git --remove
node=${shellQuote(node)}
bin=${shellQuote(bin)}
if [ -x "$node" ] && [ -f "$bin" ]; then "$node" "$bin" git-hook ${name} "$@"; fi
exit 0
`;
}

async function hooksDir(repo: string): Promise<{ dir: string; custom: boolean }> {
  const custom = !!(await git(repo, ['config', '--get', 'core.hooksPath']).catch(() => '')).trim();
  const dir = path.resolve(repo, (await git(repo, ['rev-parse', '--git-path', 'hooks'])).trim());
  return { dir, custom };
}

async function optedOut(repo: string): Promise<boolean> {
  const v = (await git(repo, ['config', '--get', OPT_OUT_KEY]).catch(() => '')).trim().toLowerCase();
  return v === 'false' || v === 'off' || v === 'no' || v === '0';
}

export interface GitHooksResult {
  dir: string;
  installed: string[];
  unchanged: string[];
  skipped: { hook: string; reason: string }[];
}

/**
 * Install the hooks into the repo's hooks folder. Never overwrites a hook
 * someone else wrote, and leaves repos with core.hooksPath (husky and co.)
 * alone. `auto` respects the per-repo opt-out; an explicit install clears it.
 */
export async function installGitHooks(repo: string, opts: { auto?: boolean } = {}): Promise<GitHooksResult> {
  const { dir, custom } = await hooksDir(repo);
  const res: GitHooksResult = { dir, installed: [], unchanged: [], skipped: [] };
  if (opts.auto && (await optedOut(repo))) {
    for (const h of GIT_HOOKS) res.skipped.push({ hook: h, reason: `turned off (git config ${OPT_OUT_KEY} false)` });
    return res;
  }
  if (!opts.auto) await git(repo, ['config', '--unset', OPT_OUT_KEY]).catch(() => undefined);
  if (custom) {
    for (const h of GIT_HOOKS) {
      res.skipped.push({ hook: h, reason: `core.hooksPath is set; call \`varvar git-hook ${h} "$@"\` from your own ${h} hook` });
    }
    return res;
  }
  await fs.mkdir(dir, { recursive: true });
  for (const h of GIT_HOOKS) {
    const file = path.join(dir, h);
    const script = gitHookScript(h);
    const current = await fs.readFile(file, 'utf8').catch(() => null);
    if (current === script) {
      res.unchanged.push(h);
      continue;
    }
    if (current !== null && !current.includes(MARK)) {
      res.skipped.push({ hook: h, reason: `${file} already exists; call \`varvar git-hook ${h} "$@"\` from it` });
      continue;
    }
    await fs.writeFile(file, script, { mode: 0o755 });
    await fs.chmod(file, 0o755);
    res.installed.push(h);
  }
  return res;
}

/** Remove our hooks (only ours) and stop automatic reinstalls in this repo. */
export async function removeGitHooks(repo: string): Promise<{ dir: string; removed: string[] }> {
  const { dir } = await hooksDir(repo);
  const removed: string[] = [];
  for (const h of GIT_HOOKS) {
    const file = path.join(dir, h);
    const current = await fs.readFile(file, 'utf8').catch(() => null);
    if (current?.includes(MARK)) {
      await fs.rm(file, { force: true });
      removed.push(h);
    }
  }
  await git(repo, ['config', OPT_OUT_KEY, 'false']);
  return { dir, removed };
}

/** pre-commit: stage pending notes so they travel with this commit. */
async function preCommit(repo: string): Promise<void> {
  // `git commit <paths>` / `--only` commits through a temporary index: commit only what was named.
  const index = process.env.GIT_INDEX_FILE;
  if (index && path.basename(index).startsWith('next-index')) return;
  const paths: string[] = [];
  for (const d of [...AGENT_WRITABLE, SKILL_FILE]) if (await exists(path.join(repo, d))) paths.push(d);
  // AGENTS.md is yours: stage it only when the sole change is varvar refreshing its own section.
  const agents = await readText(path.join(repo, AGENTS_MD));
  if (agents !== null) {
    const head = await git(repo, ['show', `HEAD:${AGENTS_MD}`]).catch(() => null);
    if (head !== null && head !== agents && refreshHubSnippet(head) === agents) paths.push(AGENTS_MD);
  }
  if (paths.length) await git(repo, ['add', '-A', '--', ...paths]);
}

/** commit-msg: add the staged handoffs and decisions to the message file. */
async function commitMsg(repo: string, abs: string | undefined): Promise<void> {
  if (!abs) return;
  const message = await fs.readFile(abs, 'utf8');
  if (hasCommitNotes(message)) return;
  const notes = await stagedCommitNotes(repo);
  if (!notes.handoffs.length && !notes.decisions.length) return;
  const cc = (await git(repo, ['config', '--get', 'core.commentChar']).catch(() => '')).trim();
  const out = addCommitNotes(message, notes, cc.length === 1 ? cc : '#');
  if (out !== message) await fs.writeFile(abs, out);
}

export async function runGitHook(name: string, args: string[], cwd = process.cwd()): Promise<void> {
  const repo = await repoRoot(cwd);
  if (!repo || !(await exists(path.join(repo, PROJECT_DIR)))) return;
  if (name === 'pre-commit') return preCommit(repo);
  if (name === 'commit-msg') return commitMsg(repo, args[0] && path.resolve(cwd, args[0]));
  throw new Error(`Unknown git hook "${name}". Use ${GIT_HOOKS.join(' or ')}.`);
}
