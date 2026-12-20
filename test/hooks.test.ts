import { promises as fs, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { gitHookScript, installGitHooks, removeGitHooks } from '../src/hooks/git.js';
import { isGitCommit } from '../src/hooks/claude.js';
import { hubHooks, mergeHooks, removeClaudeMcp, setupClaude } from '../src/hooks/setup.js';
import { makeRepo, sh, tmp, write } from './helpers.js';

let root: string;
let runHook: (event: string, stdin: string) => Promise<string>;

beforeAll(async () => {
  root = await fs.realpath(tmp('hub-hooks-'));
  process.env.VARVAR_HOME = path.join(root, 'home');
  ({ runHook } = await import('../src/hooks/claude.js'));
});
afterAll(() => rmSync(root, { recursive: true, force: true }));

const input = (event: string, cwd: string, extra: Record<string, unknown> = {}) =>
  JSON.stringify({ session_id: 'sess-1', cwd, hook_event_name: event, ...extra });

async function handoffs(repo: string) {
  return (await fs.readdir(path.join(repo, '.project/handoffs'))).filter((f) => f.endsWith('.md'));
}

describe('Claude Code hooks', () => {
  it('do nothing in repos without .project/', async () => {
    const repo = makeRepo(root, 'plain');
    expect(await runHook('session-start', input('SessionStart', repo))).toBe('');
    expect(await runHook('stop', input('Stop', repo))).toBe('');
  });

  it('enforce a handoff only after the session changed something', async () => {
    const repo = makeRepo(root, 'proj');
    write(repo, '.project/project.yaml', 'name: proj\n');
    await fs.mkdir(path.join(repo, '.project/handoffs'), { recursive: true });

    const start = JSON.parse(await runHook('session-start', input('SessionStart', repo, { source: 'startup' })));
    expect(start.hookSpecificOutput.hookEventName).toBe('SessionStart');
    expect(start.hookSpecificOutput.additionalContext).toContain('no handoff yet');
    expect(start.hookSpecificOutput.additionalContext).toMatch(/varvar CLI .*varvar\.js/);

    // A question-and-answer turn: nothing changed, so stopping is fine.
    expect(await runHook('stop', input('Stop', repo))).toBe('');

    // Work happened (notes alone don't count).
    write(repo, 'backlog/tasks/task-1 - x.md', '---\nid: TASK-1\n---\n');
    expect(await runHook('stop', input('Stop', repo))).toBe('');
    write(repo, 'feature.ts', 'export const x = 1;\n');
    const blocked = JSON.parse(await runHook('stop', input('Stop', repo)));
    expect(blocked.decision).toBe('block');
    expect(blocked.reason).toContain('varvar skill');
    expect(blocked.reason).not.toContain('write_handoff');

    // Already continuing because of this hook: never block twice in a row.
    expect(await runHook('stop', input('Stop', repo, { stop_hook_active: true }))).toBe('');
    // Waiting on background work is not the end of the session.
    expect(await runHook('stop', input('Stop', repo, { background_tasks: [{ id: 't', type: 'shell' }] }))).toBe('');

    // Gives up after a couple of blocks; SessionEnd will draft a handoff instead.
    JSON.parse(await runHook('stop', input('Stop', repo)));
    expect(await runHook('stop', input('Stop', repo))).toBe('');

    // Session ends without a handoff: the hub drafts one.
    await runHook('session-end', input('SessionEnd', repo, { reason: 'prompt_input_exit' }));
    const files = await handoffs(repo);
    expect(files).toHaveLength(1);
    const text = await fs.readFile(path.join(repo, '.project/handoffs', files[0]), 'utf8');
    expect(text).toContain('agent: claude-code');
    expect(text).toContain('auto: true');
    expect(text).toContain('feature.ts');
  });

  it('let the session stop once a handoff exists', async () => {
    const repo = makeRepo(root, 'proj2');
    write(repo, '.project/project.yaml', 'name: proj2\n');
    sh(repo, 'config', 'varvar.hooks', 'false'); // no git hooks: this test is about the Stop hook
    await runHook('session-start', input('SessionStart', repo));
    write(repo, 'a.ts', 'x');
    sh(repo, 'add', '.');
    sh(repo, 'commit', '-qm', 'work');
    expect(JSON.parse(await runHook('stop', input('Stop', repo))).decision).toBe('block');
    write(repo, '.project/handoffs/2099-01-01-0000-claude-code.md', '---\nagent: claude-code\n---\n## Next\n- x\n');
    // A future-dated name still needs a fresh mtime; this one was just written.
    expect(await runHook('stop', input('Stop', repo))).toBe('');
    await runHook('session-end', input('SessionEnd', repo));
    expect(await handoffs(repo)).toHaveLength(1);
  });

  it('install idempotently next to other hooks', () => {
    const cmd = "/usr/bin/node '/opt/hub/bin/hub.js'";
    const foreign = { hooks: [{ type: 'command' as const, command: 'say done' }] };
    const once = mergeHooks({ model: 'x', hooks: { Stop: [foreign] } }, hubHooks(cmd));
    const twice = mergeHooks(once, hubHooks(cmd));
    expect(twice).toEqual(once);
    expect(twice.model).toBe('x');
    expect(twice.hooks!.Stop).toHaveLength(2);
    expect(twice.hooks!.Stop[0]).toEqual(foreign);
    expect(twice.hooks!.SessionEnd[0].hooks[0]).toMatchObject({ command: `${cmd} hook session-end`, timeout: 15 });
    expect(twice.hooks!.PreToolUse).toEqual([{ matcher: 'Bash', hooks: [{ type: 'command', command: `${cmd} hook pre-tool-use`, timeout: 15 }] }]);
    // Moving from the old bin/hub.js to bin/varvar.js replaces the old entries.
    const renamed = mergeHooks(once, hubHooks("/usr/bin/node '/opt/varvar/bin/varvar.js'"));
    expect(renamed.hooks!.Stop).toHaveLength(2);
    expect(renamed.hooks!.Stop[1].hooks[0].command).toContain('varvar.js');
  });
});

describe('handoff before commit (PreToolUse)', () => {
  it('recognises git commit commands', () => {
    expect(isGitCommit('git commit -m "x"')).toBe(true);
    expect(isGitCommit('git add -A && git commit -qm x')).toBe(true);
    expect(isGitCommit('git -C ../x commit --amend')).toBe(true);
    expect(isGitCommit("git -c user.name=a commit -m 'x'")).toBe(true);
    expect(isGitCommit('git log --grep commit')).toBe(false);
    expect(isGitCommit('npm run commit')).toBe(false);
    expect(isGitCommit('gitcommit')).toBe(false);
  });

  it('find a real git commit wherever a command can start', () => {
    expect(isGitCommit('FOO=1 git commit -m x')).toBe(true);
    expect(isGitCommit('env GIT_AUTHOR_NAME=a git commit -m x')).toBe(true);
    expect(isGitCommit('(cd sub && git commit -m x)')).toBe(true);
    expect(isGitCommit('npm test; git commit -m x')).toBe(true);
    expect(isGitCommit('npm test\ngit commit -m x')).toBe(true);
    expect(isGitCommit('npm test || git commit -m x')).toBe(true);
    expect(isGitCommit('echo $(git commit -m x)')).toBe(true);
    expect(isGitCommit('git -C "my dir" commit -m x')).toBe(true);
    expect(isGitCommit('git --no-pager --git-dir .git commit')).toBe(true);
    expect(isGitCommit('/usr/bin/git commit -m x')).toBe(true);
    expect(isGitCommit('bash -c "git add -A && git commit -m x"')).toBe(true);
    expect(isGitCommit('if true; then git commit -m x; fi')).toBe(true);
    expect(isGitCommit("git commit -m \"$(cat <<'EOF'\nSubject\n\nBody\nEOF\n)\"")).toBe(true);
  });

  it('ignore git commit in quotes, heredoc bodies and comments', () => {
    expect(isGitCommit('echo "then run git commit again"')).toBe(false);
    expect(isGitCommit("grep -n 'git commit' src/hooks/claude.ts")).toBe(false);
    expect(isGitCommit('ls # git commit later')).toBe(false);
    expect(isGitCommit("python3 - <<'EOF'\nmsg = 'run the same git commit again'\ngit commit\nEOF")).toBe(false);
    expect(isGitCommit('cat <<-END > notes.txt\n\tgit commit -m x\n\tEND\necho done')).toBe(false);
    expect(isGitCommit('git commit-tree HEAD^{tree}')).toBe(false);
    expect(isGitCommit('git log --format=%s -1 commit')).toBe(false);
    // Text after a heredoc is a command again.
    expect(isGitCommit("cat > f <<EOF\ngit commit\nEOF\ngit commit -m x")).toBe(true);
    // The command that tripped the hook on 2026-12-16 (shortened).
    const script = `cd /x && python3 - <<'EOF'
p='src/hooks/claude.ts'; s=open(p).read()
s=s.replace("'then run the same git commit again. '", "")
open(p,'w').write(s)
EOF
grep -n "write_handoff" src/hooks/claude.ts`;
    expect(isGitCommit(script)).toBe(false);
  });

  it('asks once per HEAD for a handoff before the agent commits', async () => {
    const repo = makeRepo(root, 'precommit');
    write(repo, '.project/project.yaml', 'name: p\n');
    sh(repo, 'config', 'varvar.hooks', 'false');
    const pre = (command: string, session = 'sess-pre') =>
      runHook('pre-tool-use', JSON.stringify({ session_id: session, cwd: repo, tool_name: 'Bash', tool_input: { command } }));
    await runHook('session-start', JSON.stringify({ session_id: 'sess-pre', cwd: repo }));

    expect(await pre('git status')).toBe('');
    const denied = JSON.parse(await pre('git commit -am "work"'));
    expect(denied.hookSpecificOutput).toMatchObject({ hookEventName: 'PreToolUse', permissionDecision: 'deny' });
    expect(denied.hookSpecificOutput.permissionDecisionReason).toContain('handoff file');
    // The agent retries without a handoff: let it through rather than loop.
    expect(await pre('git commit -am "work"')).toBe('');
    // Unknown session (hooks installed mid-session): never block.
    expect(await pre('git commit -m x', 'other-session')).toBe('');

    // After a commit, a new commit needs a handoff written after that commit.
    write(repo, 'a.ts', 'x');
    sh(repo, 'add', 'a.ts');
    sh(repo, 'commit', '-qm', 'a');
    write(repo, `.project/handoffs/${new Date().toISOString().slice(0, 10)}-2359-claude-code.md`, '---\nagent: claude-code\n---\n## Next\n- x\n');
    expect(await pre('git commit -m b')).toBe('');
  });
});

describe('git hooks', () => {
  // Real commits through the real hook scripts, running the TypeScript CLI via tsx.
  let shim: string;
  beforeAll(async () => {
    const cli = fileURLToPath(new URL('../src/cli.ts', import.meta.url));
    shim = path.join(root, 'varvar-shim.mjs');
    await fs.writeFile(
      shim,
      `import { register } from ${JSON.stringify(import.meta.resolve('tsx/esm/api'))};\nregister();\nawait import(${JSON.stringify(new URL(`file://${cli}`).href)});\n`,
    );
  });

  async function install(repo: string) {
    const res = await installGitHooks(repo);
    for (const h of [...res.installed, ...res.unchanged]) await fs.writeFile(path.join(res.dir, h), gitHookScript(h as 'pre-commit', [process.execPath, shim]), { mode: 0o755 });
    return res;
  }

  it('put the handoff and decisions into the next commit', async () => {
    const repo = makeRepo(root, 'githooks');
    write(repo, '.project/project.yaml', 'name: g\n');
    sh(repo, 'add', '-A');
    sh(repo, 'commit', '-qm', 'notes');
    expect((await install(repo)).installed).toEqual(['pre-commit', 'commit-msg']);

    write(repo, '.project/handoffs/2026-11-20-1430-claude-code.md', '---\ndate: 2026-11-20T14:30\nagent: claude-code\n---\n\n## Done\n- Built the thing\n\n## Next\n- Ship it\n\n## Open questions\n- None\n\n## Gotchas\n- None\n');
    write(repo, '.project/decisions/0001-use-hooks.md', '---\nstatus: proposed\n---\n\n# Use hooks\n\n## Decision\n\nGit hooks carry notes.\n');
    write(repo, 'feature.ts', 'export const x = 1;\n');
    sh(repo, 'add', 'feature.ts');
    sh(repo, 'commit', '-q', '-m', 'Add feature\n\nCo-Authored-By: Claude <noreply@anthropic.com>');

    const files = sh(repo, 'show', '--name-only', '--format=', 'HEAD').trim().split('\n').sort();
    expect(files).toEqual(['.project/decisions/0001-use-hooks.md', '.project/handoffs/2026-11-20-1430-claude-code.md', 'feature.ts']);
    expect(sh(repo, 'status', '--short')).toBe('');
    const msg = sh(repo, 'log', '-1', '--format=%B');
    expect(msg).toContain('Add feature\n\nHandoff (claude-code, 2026-11-20 14:30)\n\nDone:\n- Built the thing\n\nNext:\n- Ship it\n\nDecisions:\n- 0001 Use hooks (proposed)\n  Git hooks carry notes.');
    expect(msg).not.toContain('Open questions');
    expect(msg.trim().split('\n\n').at(-1)).toBe(
      'Varvar-Handoff: 2026-11-20-1430-claude-code.md\nVarvar-Decision: 0001\nCo-Authored-By: Claude <noreply@anthropic.com>',
    );

    // Accepting the decision later shows up as a change in the next commit.
    write(repo, '.project/decisions/0001-use-hooks.md', '---\nstatus: accepted\n---\n\n# Use hooks\n\n## Decision\n\nGit hooks carry notes.\n');
    write(repo, 'feature.ts', 'export const x = 2;\n');
    sh(repo, 'commit', '-qam', 'Tweak');
    expect(sh(repo, 'log', '-1', '--format=%B')).toContain('- 0001 Use hooks (accepted, changed)');

    // Amending keeps the message as it is.
    sh(repo, 'commit', '-q', '--amend', '--no-edit');
    expect(sh(repo, 'log', '-1', '--format=%B').match(/Varvar-Decision/g)).toHaveLength(1);
  });

  it('leave partial commits and plain commits alone', async () => {
    const repo = makeRepo(root, 'githooks-partial');
    write(repo, '.project/project.yaml', 'name: g\n');
    sh(repo, 'add', '-A');
    sh(repo, 'commit', '-qm', 'notes');
    await install(repo);
    write(repo, '.project/handoffs/2026-11-20-1500-x.md', '---\nagent: x\n---\n## Done\n- y\n');
    write(repo, 'a.ts', 'a');
    sh(repo, 'add', 'a.ts');
    sh(repo, 'commit', '-qm', 'Only a', '--', 'a.ts');
    expect(sh(repo, 'show', '--name-only', '--format=', 'HEAD').trim()).toBe('a.ts');
    expect(sh(repo, 'log', '-1', '--format=%B').trim()).toBe('Only a');
    expect(sh(repo, 'status', '--short', '--untracked-files=all')).toBe('?? .project/handoffs/2026-11-20-1500-x.md\n');
  });

  it('never overwrite other hooks, and stay off once removed', async () => {
    const repo = makeRepo(root, 'githooks-foreign');
    const hooks = path.join(repo, '.git/hooks');
    await fs.mkdir(hooks, { recursive: true });
    await fs.writeFile(path.join(hooks, 'pre-commit'), '#!/bin/sh\nnpx lint-staged\n', { mode: 0o755 });
    const res = await installGitHooks(repo);
    expect(res.installed).toEqual(['commit-msg']);
    expect(res.skipped[0]).toMatchObject({ hook: 'pre-commit' });
    expect(await fs.readFile(path.join(hooks, 'pre-commit'), 'utf8')).toBe('#!/bin/sh\nnpx lint-staged\n');
    expect((await installGitHooks(repo)).unchanged).toEqual(['commit-msg']);

    expect((await removeGitHooks(repo)).removed).toEqual(['commit-msg']);
    expect(await fs.readFile(path.join(hooks, 'pre-commit'), 'utf8')).toContain('lint-staged');
    expect((await installGitHooks(repo, { auto: true })).installed).toEqual([]);
    // An explicit install turns them back on.
    expect((await installGitHooks(repo)).installed).toEqual(['commit-msg']);

    sh(repo, 'config', 'core.hooksPath', '.husky');
    expect((await installGitHooks(repo)).skipped.map((s) => s.hook)).toEqual(['pre-commit', 'commit-msg']);
  });

  it('stage AGENTS.md only when varvar refreshed its own section', async () => {
    const repo = makeRepo(root, 'githooks-agents');
    write(repo, '.project/project.yaml', 'name: g\n');
    write(repo, 'AGENTS.md', '# G\n\n## varvar\n- Before you finish, call write_handoff.\n\n## Mine\n- keep\n');
    sh(repo, 'add', '-A');
    sh(repo, 'commit', '-qm', 'old notes');
    await install(repo);

    // SessionStart refreshed the section and wrote the skill: both ride along.
    await runHook('session-start', JSON.stringify({ session_id: 'sess-agents', cwd: repo }));
    await install(repo); // SessionStart's auto-install would point at dist/; keep the test shim
    expect(sh(repo, 'status', '--short', '--untracked-files=all')).toBe(' M AGENTS.md\n?? .claude/skills/varvar/SKILL.md\n');
    write(repo, 'a.ts', 'a');
    sh(repo, 'add', 'a.ts');
    sh(repo, 'commit', '-qm', 'work');
    expect(sh(repo, 'show', '--name-only', '--format=', 'HEAD').trim().split('\n').sort()).toEqual(['.claude/skills/varvar/SKILL.md', 'AGENTS.md', 'a.ts']);
    expect(await fs.readFile(path.join(repo, 'AGENTS.md'), 'utf8')).toContain('Before you commit or finish');

    // Your own edits to AGENTS.md are never staged for you.
    write(repo, 'AGENTS.md', (await fs.readFile(path.join(repo, 'AGENTS.md'), 'utf8')) + '- my new rule\n');
    write(repo, 'b.ts', 'b');
    sh(repo, 'add', 'b.ts');
    sh(repo, 'commit', '-qm', 'more');
    expect(sh(repo, 'show', '--name-only', '--format=', 'HEAD').trim()).toBe('b.ts');
    expect(sh(repo, 'status', '--short')).toBe(' M AGENTS.md\n');
  });

  it('are installed by SessionStart in varvar repos', async () => {
    const repo = makeRepo(root, 'githooks-session');
    write(repo, '.project/project.yaml', 'name: s\n');
    await runHook('session-start', JSON.stringify({ session_id: 'sess-git', cwd: repo }));
    expect(await fs.readFile(path.join(repo, '.git/hooks/commit-msg'), 'utf8')).toContain('git-hook commit-msg');
  });
});

describe('setup claude --write', () => {
  // A fake `claude` CLI that keeps one "varvar" registration in a file and logs its calls.
  async function fakeClaude(dir: string) {
    await fs.mkdir(dir, { recursive: true });
    const bin = path.join(dir, 'claude');
    await fs.writeFile(
      bin,
      `#!/bin/sh
state="${dir}/varvar.txt"
echo "$*" >> "${dir}/calls.log"
case "$2" in
  get) [ -f "$state" ] || exit 1; cat "$state" ;;
  remove) rm -f "$state" ;;
  add) shift 5; echo "Args: $*" > "$state" ;;
esac
`,
      { mode: 0o755 },
    );
    return { bin, calls: async () => (await fs.readFile(path.join(dir, 'calls.log'), 'utf8')).trim().split('\n') };
  }

  it('removes an old varvar MCP server registration', async () => {
    const fake = await fakeClaude(path.join(root, 'fake-claude'));
    await fs.writeFile(path.join(root, 'fake-claude/varvar.txt'), 'Args: /usr/bin/node /opt/varvar/bin/varvar.js mcp\n');
    expect(await removeClaudeMcp({ claude: fake.bin })).toEqual({ status: 'removed' });
    expect(await removeClaudeMcp({ claude: fake.bin })).toEqual({ status: 'absent' });
    expect(await fake.calls()).toEqual(['mcp get varvar', 'mcp remove varvar --scope user', 'mcp get varvar']);
    expect(await removeClaudeMcp({ claude: path.join(root, 'no-such-claude') })).toMatchObject({ status: 'no-claude' });
  });

  it('only touches Claude Code on --write, at user scope', async () => {
    const fake = await fakeClaude(path.join(root, 'fake-claude-2'));
    const home = path.join(root, 'fake-home');
    const dry = await setupClaude({ scope: 'user', repo: root, write: false, home, claude: fake.bin });
    expect(dry.mcpRemoved).toBeNull();
    await expect(fs.access(path.join(root, 'fake-claude-2/calls.log'))).rejects.toThrow();
    const res = await setupClaude({ scope: 'user', repo: root, write: true, home, claude: fake.bin });
    expect(res.mcpRemoved).toEqual({ status: 'absent' });
    expect(JSON.parse(await fs.readFile(path.join(home, '.claude/settings.json'), 'utf8')).hooks.PreToolUse).toHaveLength(1);
  });

  it('drops varvar from a project .mcp.json and keeps other servers', async () => {
    const repo = makeRepo(root, 'setup-project');
    write(repo, '.mcp.json', JSON.stringify({ mcpServers: { varvar: { command: 'node', args: ['varvar.js', 'mcp'] }, other: { command: 'x' } } }));
    const res = await setupClaude({ scope: 'project', repo, write: true });
    expect(res.mcpFile).toBe(path.join(repo, '.mcp.json'));
    expect(JSON.parse(await fs.readFile(path.join(repo, '.mcp.json'), 'utf8'))).toEqual({ mcpServers: { other: { command: 'x' } } });
    expect((await setupClaude({ scope: 'project', repo, write: false })).mcpFile).toBeNull();
  });
});
