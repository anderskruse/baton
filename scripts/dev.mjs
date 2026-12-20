// npm run dev: the hub API (tsx watch) plus the Vite dev server with hot reload.
// If the hub port is taken (say by a `varvar` hub already running), the dev hub
// takes the next free port, unless HUB_PORT was set explicitly.
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';

const free = (port) =>
  new Promise((resolve) => {
    const s = createServer();
    s.once('error', () => resolve(false));
    s.listen(port, '127.0.0.1', () => s.close(() => resolve(true)));
  });

async function pickPort() {
  if (process.env.HUB_PORT) return process.env.HUB_PORT;
  for (let p = 4319; p < 4339; p++) {
    if (await free(p)) {
      if (p !== 4319) console.log(`varvar dev: port 4319 is in use (another varvar hub?), so the dev hub uses ${p}.`);
      return String(p);
    }
  }
  throw new Error('varvar dev: no free port in 4319–4338; set HUB_PORT.');
}

const port = await pickPort();
const procs = [
  spawn('npx', ['tsx', 'watch', 'src/cli.ts', 'serve', '--no-open', '--port', port], { stdio: 'inherit' }),
  spawn('npx', ['vite'], { stdio: 'inherit', env: { ...process.env, HUB_PORT: port } }),
];
const stop = () => procs.forEach((p) => p.kill('SIGTERM'));
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
for (const p of procs) p.on('exit', (code) => { stop(); process.exitCode = code ?? 0; });
