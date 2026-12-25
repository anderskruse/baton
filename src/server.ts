// The local web server: a small JSON API plus the built web app.
import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findRepos, loadConfig, readProject, setStatus, setUp, type Config } from './repos.ts';

const WEB = fileURLToPath(new URL('../dist/web', import.meta.url));
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' };
const LOCAL = /^(localhost|127\.0\.0\.1)(:\d+)?$/;

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** Only this computer's own pages may talk to stafet: blocks DNS rebinding and other sites' requests. */
function guard(req: http.IncomingMessage) {
  const { host = '', origin } = req.headers;
  if (!LOCAL.test(host)) throw new HttpError(403, 'stafet only answers on localhost');
  if (req.method === 'GET') return;
  if (origin && origin !== `http://${host}`) throw new HttpError(403, 'Request from another site');
  if (!req.headers['content-type']?.startsWith('application/json')) throw new HttpError(415, 'Send JSON');
}

async function body(req: http.IncomingMessage): Promise<Record<string, string>> {
  let text = '';
  for await (const chunk of req) text += chunk;
  return JSON.parse(text || '{}');
}

async function api(req: http.IncomingMessage, parts: string[], config: Config): Promise<unknown> {
  const [, id, action] = parts;
  const repos = await findRepos(config);
  if (parts[0] !== 'projects') throw new HttpError(404, 'Not found');
  if (!id) {
    const all = await Promise.all([...repos].map(([i, dir]) => readProject(i, dir)));
    all.sort((a, b) => (b.lastCommit?.date ?? '').localeCompare(a.lastCommit?.date ?? ''));
    return all.map(({ handoffs, decisions, tasks, taskStatuses, ...summary }) => summary);
  }
  const repo = repos.get(id);
  if (!repo) throw new HttpError(404, `No repo called ${id}`);
  if (req.method === 'GET' && !action) return readProject(id, repo);
  if (req.method === 'POST' && action === 'setup') return { warning: await setUp(repo) };
  if (req.method === 'POST' && action === 'status') {
    const { kind, file, status } = await body(req);
    if ((kind !== 'tasks' && kind !== 'decisions') || !file || !status) throw new HttpError(400, 'Need kind, file and status');
    await setStatus(repo, kind, file, status);
    return {};
  }
  throw new HttpError(404, 'Not found');
}

export function createServer(config: Config): http.Server {
  return http.createServer(async (req, res) => {
    const send = (status: number, type: string, data: string | Buffer) => res.writeHead(status, { 'content-type': type }).end(data);
    try {
      guard(req);
      const parts = new URL(req.url ?? '/', 'http://localhost').pathname.split('/').filter(Boolean).map(decodeURIComponent);
      if (parts[0] === 'api') return send(200, 'application/json', JSON.stringify(await api(req, parts.slice(1), config)));
      const file = path.join(WEB, ...(parts.length ? parts : ['index.html']));
      if (!file.startsWith(WEB + path.sep)) throw new HttpError(404, 'Not found');
      const data = await fs.readFile(file).catch(() => { throw new HttpError(404, 'Not found. Did you run `npm run build`?'); });
      send(200, TYPES[path.extname(file)] ?? 'application/octet-stream', data);
    } catch (e) {
      send(e instanceof HttpError ? e.status : 500, 'application/json', JSON.stringify({ error: (e as Error).message }));
    }
  });
}

export async function start(): Promise<void> {
  const config = await loadConfig();
  const url = `http://localhost:${config.port}`;
  const ready = (message: string) => {
    console.log(message);
    if (config.open_browser) execFile(process.platform === 'darwin' ? 'open' : 'xdg-open', [url], () => {});
  };
  createServer(config)
    .on('error', async (e: NodeJS.ErrnoException) => {
      const running = e.code === 'EADDRINUSE' && (await fetch(`${url}/api/projects`).then((r) => r.ok, () => false));
      if (running) return ready(`stafet is already running at ${url}`);
      console.error(`stafet could not start: ${e.message}. You can change the port in ~/.stafet/config.yaml.`);
      process.exitCode = 1;
    })
    .listen(config.port, '127.0.0.1', () => ready(`stafet is running at ${url}`));
}
