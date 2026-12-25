import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { describe, test } from 'node:test';
import { parseHandoff, parseTask, withStatus } from '../src/notes.ts';
import { AGENTS_SECTION, findRepos, readProject, setStatus, setUp, withSection, type Config } from '../src/repos.ts';
import { createServer } from '../src/server.ts';

const SKILL = '.claude/skills/stafet';
const MARKERS = /^(CLAUDE|CODEX|GEMINI|OPENCODE|CURSOR|AI_AGENT|GIT_)/;
const PERSON = Object.fromEntries(Object.entries(process.env).filter(([k]) => !MARKERS.test(k)));
const CLAUDE = { ...PERSON, CLAUDECODE: '1', CLAUDE_CODE_SESSION_ID: 's1' };

function tempRepo() {
  const root = mkdtempSync(path.join(os.tmpdir(), 'stafet-'));
  const repo = path.join(root, 'demo');
  mkdirSync(repo);
  const git = (...args: string[]) => execFileSync('git', args, { cwd: repo, env: PERSON, encoding: 'utf8' }).trim();
  git('init', '-q', '-b', 'main');
  git('config', 'user.name', 'Ada Lovelace');
  git('config', 'user.email', 'ada@example.com');
  git('config', 'commit.gpgsign', 'false');
  const write = (file: string, text: string) => {
    mkdirSync(path.dirname(path.join(repo, file)), { recursive: true });
    writeFileSync(path.join(repo, file), text);
  };
  const commit = (env: object, ...args: string[]) => spawnSync('git', ['commit', '-qm', 'work', ...args], { cwd: repo, env: env as NodeJS.ProcessEnv, encoding: 'utf8' });
  const handoff = (env: object, script = `${SKILL}/handoff.sh`) =>
    execFileSync('sh', [script, 'new'], { cwd: repo, env: env as NodeJS.ProcessEnv, encoding: 'utf8' }).trim();
  const fill = (file: string) => write(file, readFileSync(path.join(repo, file), 'utf8').replace(/^(## .+)$/gm, '$1\n- None'));
  const config: Config = { roots: [root], repos: [], ignore: [], max_depth: 3, port: 0, open_browser: false };
  return { root, repo, git, write, commit, handoff, fill, config };
}

async function readyRepo() {
  const r = tempRepo();
  assert.equal(await setUp(r.repo), '');
  r.git('add', '-A');
  assert.equal(r.commit(CLAUDE).status, 0, 'a commit with only notes needs no handoff');
  r.write('app.js', '1');
  r.git('add', 'app.js');
  return r;
}

describe('the commit check', { concurrency: true }, () => {
  test('stops an agent without a handoff, and lets a person through', async () => {
    const r = await readyRepo();
    const stopped = r.commit(CLAUDE);
    assert.equal(stopped.status, 1);
    assert.match(stopped.stderr, /no up-to-date handoff/);
    assert.equal(r.commit(PERSON).status, 0);
  });

  test('recognises every supported agent', async () => {
    const r = await readyRepo();
    for (const marker of ['CODEX_THREAD_ID', 'CODEX_SANDBOX', 'GEMINI_CLI', 'OPENCODE', 'CURSOR_AGENT', 'AI_AGENT']) {
      assert.equal(r.commit({ ...PERSON, [marker]: 'x' }).status, 1, marker);
    }
  });

  test('wants every section filled, then reuses the file for the next commit', async () => {
    const r = await readyRepo();
    const file = r.handoff(CLAUDE);
    assert.match(file, /^\.project\/handoffs\/[\d-]+-ada-claude-code\.md$/);
    r.git('add', file);
    assert.match(r.commit(CLAUDE).stderr, /Missing or empty in .*: Goal,Done,Verified,Assumptions,Next,Open questions,Gotchas/);
    r.fill(file);
    r.git('add', file);
    assert.equal(r.commit(CLAUDE).status, 0);

    r.write('app.js', '2');
    assert.equal(r.commit(CLAUDE, '-a').status, 1, 'the next commit needs an updated handoff');
    assert.equal(r.handoff(CLAUDE), file);
    r.write(file, `${readFileSync(path.join(r.repo, file), 'utf8')}- More\n`);
    assert.equal(r.commit(CLAUDE, '-a').status, 0);
  });

  test("does not accept another session's handoff or an unknown status", async () => {
    const r = await readyRepo();
    const file = r.handoff(CLAUDE);
    r.fill(file);
    r.git('add', file);
    assert.equal(r.commit({ ...CLAUDE, CLAUDE_CODE_SESSION_ID: 's2' }).status, 1);
    r.write(file, readFileSync(path.join(r.repo, file), 'utf8').replace('in-progress', 'almost'));
    r.git('add', file);
    assert.match(r.commit(CLAUDE).stderr, /: status/);
  });

  test('works from a subfolder, and the hook itself can create the handoff', async () => {
    const r = await readyRepo();
    r.write('sub/b.js', '1');
    const out = execFileSync('sh', ['../.git/hooks/pre-commit', 'new'], { cwd: path.join(r.repo, 'sub'), env: CLAUDE, encoding: 'utf8' }).trim();
    assert.ok(existsSync(path.join(r.repo, out)));
  });

  test('lets an agent finish a merge', async () => {
    const r = await readyRepo();
    r.commit(PERSON);
    r.git('checkout', '-qb', 'other');
    r.write('app.js', 'other');
    r.commit(PERSON, '-a');
    r.git('checkout', '-q', 'main');
    r.write('app.js', 'main');
    r.commit(PERSON, '-a');
    assert.throws(() => execFileSync('git', ['merge', 'other'], { cwd: r.repo, env: PERSON, stdio: 'ignore' }));
    r.write('app.js', 'both');
    r.git('add', 'app.js');
    assert.equal(r.commit(CLAUDE).status, 0);
  });
});

describe('setup', { concurrency: true }, () => {
  test('keeps existing instructions, and is up to date afterwards', async () => {
    const r = tempRepo();
    r.write('AGENTS.md', '# Mine\n\n## varvar\n- old\n\n## Rules\nKeep me\n');
    r.write('CLAUDE.md', 'My notes\n');
    assert.equal((await readProject('demo', r.repo)).setup, 'none');
    await setUp(r.repo);
    assert.equal(readFileSync(path.join(r.repo, 'AGENTS.md'), 'utf8'), `# Mine\n\n${AGENTS_SECTION}\n## Rules\nKeep me\n`);
    assert.equal(readFileSync(path.join(r.repo, 'CLAUDE.md'), 'utf8'), 'My notes\n\n@AGENTS.md\n');
    assert.equal((await readProject('demo', r.repo)).setup, 'ok');
    assert.equal(withSection(withSection('')), AGENTS_SECTION);
  });

  test("replaces the hooks and skills of its earlier names but never someone else's", async () => {
    const r = tempRepo();
    r.write('.git/hooks/pre-commit', '#!/bin/sh\n# varvar git hook: old\n');
    r.write('.claude/skills/varvar/SKILL.md', 'old');
    r.write('.claude/skills/baton/handoff.sh', 'old');
    r.write('.git/hooks/commit-msg', '#!/bin/sh\n# varvar git hook: old\n');
    assert.equal(await setUp(r.repo), '');
    assert.ok(!existsSync(path.join(r.repo, '.git/hooks/commit-msg')));
    for (const old of ['varvar', 'baton']) assert.ok(!existsSync(path.join(r.repo, '.claude/skills', old)));

    r.write('.git/hooks/pre-commit', '#!/bin/sh\necho mine\n');
    chmodSync(path.join(r.repo, '.git/hooks/pre-commit'), 0o755);
    assert.match(await setUp(r.repo), /has its own git hooks/);
    assert.match(readFileSync(path.join(r.repo, '.git/hooks/pre-commit'), 'utf8'), /echo mine/);
  });
});

describe('reading notes', { concurrency: true }, () => {
  test('the example in the skill is a complete handoff', () => {
    const skill = readFileSync(new URL(`../${SKILL}/SKILL.md`, import.meta.url), 'utf8');
    const h = parseHandoff('x.md', /```markdown\n(---\ndate[\s\S]*?)```/.exec(skill)![1]);
    assert.deepEqual([h.date, h.agent, h.person, h.branch, h.task, h.status], ['2026-11-01T14:30', 'claude-code', 'Anders Kruse', 'main', 'TASK-12', 'in-progress']);
    assert.equal(h.next, 'The most important next step first');
    assert.equal(h.openAssumptions, 1);
  });

  test('older handoffs without the new fields still work', () => {
    const h = parseHandoff('2026-11-01-1430-claude-code.md', '## Done\n- a\n\n## Next\n- None\n');
    assert.deepEqual([h.date, h.status, h.next], ['2026-11-01T14:30', '', '']);
  });

  test('a status change touches only that line', () => {
    const text = '---\nid: TASK-1\ntitle: "status: odd"\nstatus: To Do\nlabels:\n  - a\n---\n\nstatus: body\n';
    const changed = withStatus(text, 'Done');
    assert.equal(changed, text.replace('status: To Do', 'status: Done'));
    assert.deepEqual(parseTask('t.md', changed).labels, ['a']);
  });

  test('finds repos, picks the handoff of the branch and counts commits without one', async () => {
    const r = await readyRepo();
    r.write('.project/handoffs/2026-01-01-1000-a.md', '---\ndate: 2026-01-01T10:00\nbranch: main\n---\n## Next\n- Ours\n');
    r.write('.project/handoffs/2026-02-01-1000-b.md', '---\ndate: 2026-02-01T10:00\nbranch: other\n---\n## Next\n- Theirs\n');
    r.git('add', '-A');
    r.commit(PERSON);
    r.write('app.js', '2');
    r.commit(PERSON, '-a');
    r.write('new.js', '');
    const id = [...(await findRepos(r.config)).keys()];
    assert.deepEqual(id, ['demo']);
    const p = await readProject('demo', r.repo);
    assert.equal(p.handoff?.next, 'Ours');
    assert.equal(p.unhandled.length, 1);
    assert.equal(p.uncommitted, 1);
  });
});

test('the server answers local pages only, and changes a status', async (t) => {
  const r = tempRepo();
  r.write('backlog/tasks/task-1 - A.md', '---\nid: TASK-1\ntitle: A\nstatus: To Do\n---\n');
  const server = createServer(r.config).listen(0, '127.0.0.1');
  t.after(() => server.close());
  await new Promise((done) => server.once('listening', done));
  const { port } = server.address() as AddressInfo;
  const call = (method: string, url: string, headers: http.OutgoingHttpHeaders = {}, body = '') =>
    new Promise<{ status?: number; text: string }>((done, fail) => {
      const req = http.request({ port, host: '127.0.0.1', method, path: url, headers }, (res) => {
        let text = '';
        res.on('data', (d) => (text += d)).on('end', () => done({ status: res.statusCode, text }));
      });
      req.on('error', fail).end(body);
    });
  const json = { 'content-type': 'application/json' };
  const change = JSON.stringify({ kind: 'tasks', file: 'task-1 - A.md', status: 'Done' });

  assert.equal(JSON.parse((await call('GET', '/api/projects')).text)[0].id, 'demo');
  assert.equal((await call('GET', '/api/projects', { host: 'evil.example' })).status, 403);
  assert.equal((await call('POST', '/api/projects/demo/status', { ...json, origin: 'http://evil.example' }, change)).status, 403);
  assert.equal((await call('POST', '/api/projects/demo/status', {}, change)).status, 415);
  assert.equal((await call('GET', '/..%2f..%2fpackage.json')).status, 404);
  assert.equal((await call('POST', '/api/projects/demo/status', json, change)).status, 200);
  assert.equal((await readProject('demo', r.repo)).tasks[0].status, 'Done');
  await assert.rejects(setStatus(r.repo, 'tasks', '../config.yml', 'Done'));
});
