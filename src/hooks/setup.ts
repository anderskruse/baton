// `varvar setup claude`: register the MCP server and the handoff hooks with Claude Code.
// (`varvar setup git` installs the git hooks: see git.ts.)
import { execFile } from 'node:child_process';
import { existsSync, promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

function packageRoot(): string {
  let dir = path.dirname(fileURLToPath(import.meta.url));
  while (!existsSync(path.join(dir, 'package.json'))) {
    const parent = path.dirname(dir);
    if (parent === dir) throw new Error('Could not find the varvar package root');
    dir = parent;
  }
  return dir;
}

export const shellQuote = (s: string) => (/^[\w@%+=:,./-]+$/.test(s) ? s : `'${s.replace(/'/g, `'\\''`)}'`);

/** Absolute command that runs this hub, independent of PATH. */
export function hubCommandParts(): string[] {
  return [process.execPath, path.join(packageRoot(), 'bin', 'varvar.js')];
}

export function hubCommand(): string {
  return hubCommandParts().map(shellQuote).join(' ');
}

interface HookHandler {
  type: 'command';
  command: string;
  timeout?: number;
}
interface HookGroup {
  matcher?: string;
  hooks: HookHandler[];
}
type Settings = { hooks?: Record<string, HookGroup[]> } & Record<string, unknown>;

export function hubHooks(cmd: string): Record<string, HookGroup[]> {
  return {
    SessionStart: [{ hooks: [{ type: 'command', command: `${cmd} hook session-start`, timeout: 15 }] }],
    // Asks for the handoff before the agent runs `git commit`, so it goes into that commit.
    PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: `${cmd} hook pre-tool-use`, timeout: 15 }] }],
    Stop: [{ hooks: [{ type: 'command', command: `${cmd} hook stop`, timeout: 30 }] }],
    // SessionEnd hooks get 1.5 s by default; a per-hook timeout raises the budget.
    SessionEnd: [{ hooks: [{ type: 'command', command: `${cmd} hook session-end`, timeout: 15 }] }],
  };
}

const isHubHook = (h: HookHandler) => / hook (session-start|pre-tool-use|stop|session-end)$/.test(h.command) && /(?:hub|varvar)(\.js)?['"]? hook /.test(h.command);

/** Add our hooks, replacing earlier varvar (or Project Hub) entries and keeping everything else. */
export function mergeHooks(settings: Settings, hooks: Record<string, HookGroup[]>): Settings {
  const out: Settings = { ...settings, hooks: { ...(settings.hooks ?? {}) } };
  for (const [event, groups] of Object.entries(hooks)) {
    const existing = (out.hooks![event] ?? [])
      .map((g) => ({ ...g, hooks: g.hooks.filter((h) => !isHubHook(h)) }))
      .filter((g) => g.hooks.length);
    out.hooks![event] = [...existing, ...groups];
  }
  return out;
}

export interface SetupResult {
  settingsFile: string;
  settingsJson: string;
  mcpFile: string | null;
  mcpJson: string | null;
  mcpCommand: string | null;
  /** What happened to the user-scope MCP registration on --write. */
  mcpRegistered: McpRegistration | null;
  written: boolean;
}

export type McpRegistration =
  | { status: 'added' | 'updated' | 'unchanged' }
  | { status: 'no-claude' | 'failed'; error: string };

function run(cmd: string, args: string[]): Promise<{ code: number; stdout: string; stderr: string; missing: boolean }> {
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout: 60_000 }, (err, stdout, stderr) => {
      const e = err as (NodeJS.ErrnoException & { code?: unknown }) | null;
      resolve({
        code: e ? (typeof e.code === 'number' ? e.code : 1) : 0,
        stdout: String(stdout),
        stderr: String(stderr),
        missing: e?.code === 'ENOENT',
      });
    });
  });
}

/**
 * Register varvar's MCP server with Claude Code at user scope by running the
 * \`claude\` CLI. Leaves an existing "varvar" entry alone when it already runs
 * this install; replaces it when it points somewhere else.
 */
export async function registerClaudeMcp(opts: { claude?: string; parts?: string[] } = {}): Promise<McpRegistration> {
  const claude = opts.claude ?? 'claude';
  const [node, bin] = opts.parts ?? hubCommandParts();
  const current = await run(claude, ['mcp', 'get', 'varvar']);
  if (current.missing) return { status: 'no-claude', error: `\`${claude}\` is not on PATH` };
  if (current.code === 0 && current.stdout.includes(bin)) return { status: 'unchanged' };
  if (current.code === 0) await run(claude, ['mcp', 'remove', 'varvar', '--scope', 'user']);
  const added = await run(claude, ['mcp', 'add', '--scope', 'user', 'varvar', '--', node, bin, 'mcp']);
  if (added.code !== 0) return { status: 'failed', error: (added.stderr || added.stdout).trim() || `exit ${added.code}` };
  return { status: current.code === 0 ? 'updated' : 'added' };
}

async function readJson(file: string): Promise<Record<string, unknown>> {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8')) as Record<string, unknown>;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return {};
    throw new Error(`Could not parse ${file}: ${(e as Error).message}`);
  }
}

export async function setupClaude(opts: {
  scope: 'user' | 'project';
  repo: string;
  write: boolean;
  home?: string;
  /** The claude CLI to register the MCP server with (tests pass a fake). */
  claude?: string;
}): Promise<SetupResult> {
  const cmd = hubCommand();
  const home = opts.home ?? os.homedir();
  const settingsFile = opts.scope === 'user' ? path.join(home, '.claude', 'settings.json') : path.join(opts.repo, '.claude', 'settings.json');
  const settings = mergeHooks((await readJson(settingsFile)) as Settings, hubHooks(cmd));
  const settingsJson = JSON.stringify(settings, null, 2) + '\n';

  let mcpFile: string | null = null;
  let mcpJson: string | null = null;
  let mcpCommand: string | null = null;
  const [node, bin] = hubCommandParts();
  if (opts.scope === 'project') {
    mcpFile = path.join(opts.repo, '.mcp.json');
    const mcp = await readJson(mcpFile);
    const servers = { ...((mcp.mcpServers as Record<string, unknown>) ?? {}), varvar: { command: node, args: [bin, 'mcp'] } };
    mcpJson = JSON.stringify({ ...mcp, mcpServers: servers }, null, 2) + '\n';
  } else {
    mcpCommand = `claude mcp add --scope user varvar -- ${shellQuote(node)} ${shellQuote(bin)} mcp`;
  }

  let mcpRegistered: McpRegistration | null = null;
  if (opts.write) {
    await fs.mkdir(path.dirname(settingsFile), { recursive: true });
    await fs.writeFile(settingsFile, settingsJson);
    if (mcpFile && mcpJson) await fs.writeFile(mcpFile, mcpJson);
    if (opts.scope === 'user') mcpRegistered = await registerClaudeMcp({ claude: opts.claude, parts: [node, bin] });
  }
  return { settingsFile, settingsJson, mcpFile, mcpJson, mcpCommand, mcpRegistered, written: opts.write };
}
