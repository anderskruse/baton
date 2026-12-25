import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { Commit, Handoff, Project, ProjectDetail } from '../src/notes.ts';
import './styles.css';

const REFRESH_MS = 30_000;
const DECISION_STATUSES = ['proposed', 'accepted', 'rejected', 'superseded'];

async function api<T>(path: string, body?: unknown): Promise<T> {
  const post = body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) };
  const res = await fetch(`/api/projects${path}`, post || undefined);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error);
  return data;
}

/** Load a path now, when the window gets focus, and every 30 seconds while it is visible. */
function useApi<T>(path: string) {
  const [state, setState] = useState<{ path: string; data?: T; error?: string }>({ path });
  const load = useCallback(
    () => api<T>(path).then((data) => setState({ path, data }), (e: Error) => setState((s) => ({ ...s, path, error: e.message }))),
    [path],
  );
  useEffect(() => {
    load();
    const timer = setInterval(() => !document.hidden && load(), REFRESH_MS);
    window.addEventListener('focus', load);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', load);
    };
  }, [load]);
  return { data: state.path === path ? state.data : undefined, error: state.error, load };
}

function useHash(): string[] {
  const read = () => location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  const [parts, setParts] = useState(read);
  useEffect(() => {
    const on = () => setParts(read());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return parts;
}

const link = (...parts: string[]) => `#/${parts.map(encodeURIComponent).join('/')}`;

function ago(date?: string): string {
  if (!date) return '';
  const minutes = Math.max(0, (Date.now() - new Date(date).getTime()) / 60_000);
  if (minutes < 60) return `${Math.floor(minutes)}m ago`;
  if (minutes < 60 * 24) return `${Math.floor(minutes / 60)}h ago`;
  return `${Math.floor(minutes / 60 / 24)}d ago`;
}

const Badge = ({ tone = '', children }: { tone?: string; children: ReactNode }) => <span className={`badge ${tone}`}>{children}</span>;
const Text = ({ children }: { children: string }) => <div className="md"><Markdown remarkPlugins={[remarkGfm]}>{children}</Markdown></div>;
const statusTone = (s: string) => (/^(done|accepted)$/i.test(s) ? 'ok' : /^(blocked|rejected)$/i.test(s) ? 'danger' : /superseded/i.test(s) ? '' : 'accent');

function Signals({ p }: { p: Project }) {
  return (
    <div className="row wrap">
      {p.branch && <Badge>{p.branch}</Badge>}
      {p.unhandled.length > 0 && <Badge tone="warn">{p.unhandled.length} without handoff</Badge>}
      {p.uncommitted > 0 && <Badge tone="warn">{p.uncommitted} uncommitted</Badge>}
      {p.ahead > 0 && <Badge>{p.ahead} to push</Badge>}
      {p.behind > 0 && <Badge>{p.behind} behind</Badge>}
      {!!p.handoff?.openAssumptions && <Badge tone="accent">{p.handoff.openAssumptions} unchecked assumptions</Badge>}
      {p.setup === 'outdated' && <Badge>stafet outdated</Badge>}
    </div>
  );
}

function Overview({ projects }: { projects: Project[] }) {
  return (
    <main>
      <header><h1>All repos</h1></header>
      <div className="cards">
        {projects.map((p) => (
          <a key={p.id} className="card" href={link(p.id)}>
            <div className="row">
              <strong className="grow">{p.id}</strong>
              {p.handoff?.status && <Badge tone={statusTone(p.handoff.status)}>{p.handoff.status}</Badge>}
              <small>{ago(p.lastCommit?.date)}</small>
            </div>
            {p.handoff?.next ? <p><b>Next</b> {p.handoff.next.replace(/[`*]/g, '')}</p> : <p className="muted">{p.lastCommit?.subject ?? 'No commits yet'}</p>}
            <Signals p={p} />
          </a>
        ))}
      </div>
    </main>
  );
}

function Handoffs({ p }: { p: ProjectDetail }) {
  const [file, setFile] = useState<string>();
  const shown = p.handoffs.find((h) => h.file === (file ?? p.handoff?.file));
  if (!shown) return <p className="muted">No handoffs yet. An agent writes one with its next commit.</p>;
  const label = (h: Handoff) => (h.person ? `${h.person} with ${h.agent}` : h.agent);
  return (
    <>
      <Unhandled commits={p.unhandled} />
      <div className="split">
        <nav className="list">
          {p.handoffs.map((h) => (
            <button key={h.file} className={h === shown ? 'on' : ''} onClick={() => setFile(h.file)}>
              {h.date.replace('T', ' ')}
              <small>{h.branch}</small>
            </button>
          ))}
        </nav>
        <article>
          <div className="row wrap">
            {shown.status && <Badge tone={statusTone(shown.status)}>{shown.status}</Badge>}
            {shown.task && <Badge>{shown.task}</Badge>}
            <span className="muted">{label(shown)}, {shown.date.replace('T', ' ')}, on {shown.branch}</span>
          </div>
          <Text>{shown.body}</Text>
        </article>
      </div>
    </>
  );
}

function Unhandled({ commits }: { commits: Commit[] }) {
  if (!commits.length) return null;
  return (
    <details className="notice">
      <summary>{commits.length} {commits.length === 1 ? 'commit' : 'commits'} since the last handoff</summary>
      <ul>{commits.map((c) => <li key={c.sha}><code>{c.sha}</code> {c.subject} <small>{c.author}, {ago(c.date)}</small></li>)}</ul>
    </details>
  );
}

type SetStatus = (kind: 'tasks' | 'decisions', file: string, status: string) => void;

function StatusSelect({ value, options, onChange }: { value: string; options: string[]; onChange: (s: string) => void }) {
  return (
    <select aria-label="Status" value={value} onChange={(e) => onChange(e.target.value)}>
      {[...new Set([...options, value])].map((s) => <option key={s}>{s}</option>)}
    </select>
  );
}

function Tasks({ p, setStatus }: { p: ProjectDetail; setStatus: SetStatus }) {
  if (!p.tasks.length) return <p className="muted">No tasks yet. Ask an agent to add one.</p>;
  const columns = [...new Set([...p.taskStatuses, ...p.tasks.map((t) => t.status)])];
  return (
    <div className="board">
      {columns.map((status) => {
        const tasks = p.tasks.filter((t) => t.status === status);
        return (
          <section key={status}>
            <h2>{status} <small>{tasks.length}</small></h2>
            {tasks.map((t) => (
              <details key={t.file} className="card">
                <summary><small>{t.id}</small> {t.title}</summary>
                <div className="row wrap">
                  <StatusSelect value={t.status} options={p.taskStatuses} onChange={(s) => setStatus('tasks', t.file, s)} />
                  {t.labels.map((l) => <Badge key={l}>{l}</Badge>)}
                </div>
                <Text>{t.body}</Text>
              </details>
            ))}
          </section>
        );
      })}
    </div>
  );
}

function Decisions({ p, setStatus }: { p: ProjectDetail; setStatus: SetStatus }) {
  if (!p.decisions.length) return <p className="muted">No decisions yet. Agents record lasting choices here.</p>;
  return (
    <div className="stack">
      {p.decisions.map((d) => (
        <details key={d.file} className="card">
          <summary>
            <small>{d.id}</small> <span className="grow">{d.title}</span> <Badge tone={statusTone(d.status)}>{d.status}</Badge> <small>{d.date}</small>
          </summary>
          <StatusSelect value={d.status} options={DECISION_STATUSES} onChange={(s) => setStatus('decisions', d.file, s)} />
          <Text>{d.body}</Text>
        </details>
      ))}
    </div>
  );
}

function ProjectPage({ id, tab, onChange }: { id: string; tab: string; onChange: () => void }) {
  const path = `/${encodeURIComponent(id)}`;
  const { data: p, error, load } = useApi<ProjectDetail>(path);
  const [message, setMessage] = useState('');
  const act = async (action: string, body: object) => {
    const result = await api<{ warning?: string }>(`${path}/${action}`, body).catch((e: Error) => ({ warning: e.message }));
    setMessage(result.warning ?? '');
    load();
    onChange();
  };
  const setStatus: SetStatus = (kind, file, status) => act('status', { kind, file, status });
  if (!p) return <main><p className="muted">{error ?? 'Loading…'}</p></main>;
  const tabs = { handoffs: p.handoffs.length, tasks: p.tasks.length, decisions: p.decisions.length };
  return (
    <main>
      <header className="row wrap">
        <h1>{p.name}</h1>
        <Signals p={p} />
        <span className="grow" />
        {p.setup !== 'ok' && <button className="primary" onClick={() => act('setup', {})}>{p.setup === 'none' ? 'Set up stafet' : 'Update stafet'}</button>}
      </header>
      {(message || error) && <p className="notice" role="alert">{message || error}</p>}
      {p.summary && <p className="muted">{p.summary}</p>}
      <nav className="tabs">
        {Object.entries(tabs).map(([name, count]) => (
          <a key={name} href={link(id, name)} aria-current={name === tab ? 'page' : undefined}>{name} <small>{count}</small></a>
        ))}
      </nav>
      {tab === 'tasks' ? <Tasks p={p} setStatus={setStatus} /> : tab === 'decisions' ? <Decisions p={p} setStatus={setStatus} /> : <Handoffs p={p} />}
    </main>
  );
}

function App() {
  const [id, tab = 'handoffs'] = useHash();
  const { data: projects, error, load } = useApi<Project[]>('');
  const [filter, setFilter] = useState('');
  useEffect(() => { document.title = id ? `${id} · stafet` : 'stafet'; }, [id]);
  const shown = (projects ?? []).filter((p) => `${p.id} ${p.name} ${p.branch}`.toLowerCase().includes(filter.toLowerCase()));
  return (
    <div className="app">
      <aside>
        <a className="brand" href="#/">stafet<small>Where were we?</small></a>
        <input type="search" placeholder="Filter repos" aria-label="Filter repos" value={filter} onChange={(e) => setFilter(e.target.value)} />
        <nav className="list">
          {shown.map((p) => (
            <a key={p.id} href={link(p.id)} className={p.id === id ? 'on' : ''}>
              <span className="grow">{p.id}</span>
              {p.unhandled.length > 0 && <span className="dot" title="Commits without handoff" />}
              <small>{ago(p.lastCommit?.date).replace(' ago', '')}</small>
            </a>
          ))}
        </nav>
      </aside>
      {id ? <ProjectPage key={id} id={id} tab={tab} onChange={load} /> : projects ? <Overview projects={shown} /> : <main><p className="muted">{error ?? 'Reading your repos…'}</p></main>}
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
