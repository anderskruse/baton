import { promises as fs, rmSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parseBrainstorm } from '../src/shared/brainstorm.js';
import { openCache } from '../src/node/cache.js';
import { Hub } from '../src/node/hub.js';
import { addInboxNote, searchProjects } from '../src/node/agentCommands.js';
import { logDecision, AGENT_WRITABLE } from '../src/node/writes.js';
import { makeRepo, tmp } from './helpers.js';

let root: string;
let repo: string;
let hub: Hub;

beforeAll(async () => {
  root = await fs.realpath(tmp('hub-agent-'));
  repo = makeRepo(root, 'app', [{ 'README.md': '# app\n' }, { 'src/main.ts': 'x' }]);
  makeRepo(root, 'library', [{ 'lib.ts': 'export {}' }]);
  await fs.mkdir(path.join(repo, '.project'), { recursive: true });
  await fs.writeFile(path.join(repo, '.project/project.yaml'), 'name: App\nstatus: active\n');
  hub = new Hub(
    { roots: [root], repos: [], ignore: [], max_depth: 2, stale_days: 30, port: 0, open_browser: false, allowed_hosts: [] },
    openCache(null),
  );
});
afterAll(() => rmSync(root, { recursive: true, force: true }));

describe('varvar note', () => {
  it('adds a note to the brainstorm Inbox', async () => {
    expect(await addInboxNote(repo, { text: 'Try worktrees', kind: 'question', agent: 'claude-code' })).toContain('brainstorm Inbox');
    const b = parseBrainstorm(await fs.readFile(path.join(repo, '.project/brainstorm.json'), 'utf8'));
    expect(b.nodes).toHaveLength(1);
    expect(b.nodes[0]).toMatchObject({ text: 'Try worktrees', kind: 'question', author: 'claude-code', inbox: true });
  });

  it('rejects an unknown kind and empty text', async () => {
    await expect(addInboxNote(repo, { text: 'x', kind: 'wish' })).rejects.toThrow(/Unknown kind "wish"/);
    await expect(addInboxNote(repo, { text: '  ' })).rejects.toThrow(/needs text/);
  });
});

describe('varvar search', () => {
  it('searches every repo, or one', async () => {
    await logDecision({ repo, allowed: AGENT_WRITABLE }, { title: 'Use live updates', context: '', decision: 'SSE', consequences: '', author: 'a' });
    const all = await searchProjects(hub, 'live updates');
    expect(all).toContain('## app');
    expect(all).toContain('decision 0001');
    expect(await searchProjects(hub, 'commit 2', repo)).toContain('commit');
    expect(await searchProjects(hub, 'nothing like this')).toMatch(/No matches for "nothing like this" in 2 repos/);
    await expect(searchProjects(hub, 'x')).rejects.toThrow(/two characters/);
  });
});
