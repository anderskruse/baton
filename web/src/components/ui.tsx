import type { ReactNode } from 'react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { relativeTime, toTime } from '@shared/dates';
import type { ProjectSummary } from '@shared/types';
import { useShell } from '../lib/app';
import { BranchIcon, PanelLeftIcon } from './icons';

export function Md({ children }: { children: string }) {
  return (
    <div className="md">
      <Markdown remarkPlugins={[remarkGfm]}>{children}</Markdown>
    </div>
  );
}

export function RelTime({ date, prefix }: { date: string | null | undefined; prefix?: string }) {
  if (!date) return <span className="muted">never</span>;
  const d = new Date(date);
  return (
    <time dateTime={date} title={Number.isNaN(d.getTime()) ? date : d.toLocaleString()}>
      {prefix}
      {relativeTime(date)}
    </time>
  );
}

export function Badge({ kind = 'neutral', children, title }: { kind?: string; children: ReactNode; title?: string }) {
  return (
    <span className={`badge badge-${kind}`} title={title}>
      {children}
    </span>
  );
}

export function StatusBadge({ s }: { s: ProjectSummary }) {
  if (!s.initialised) return <Badge kind="muted">not initialised</Badge>;
  return <Badge kind={s.status ?? 'active'}>{s.status ?? 'active'}</Badge>;
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <h3>{title}</h3>
      {children}
    </div>
  );
}

export function Spinner({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="spinner" role="status">
      <span className="spinner-dot" /> {label}
    </div>
  );
}

/** Branch, sync state, uncommitted work, open branches and worktrees. */
export function GitSignals({ s, compact = false }: { s: ProjectSummary; compact?: boolean }) {
  const g = s.git;
  const open = g.branches.filter((b) => !b.current && !b.merged && b.name !== g.defaultBranch);
  const worktrees = (g.worktrees ?? []).filter((w) => !w.main);
  const u = g.uncommitted;
  return (
    <div className="signals">
      <span className="sig" title={g.upstream ? `Tracking ${g.upstream}` : 'No upstream branch'}>
        <BranchIcon size={13} />
        {g.detached ? 'detached' : (g.branch ?? '—')}
        {g.upstream && (g.ahead || g.behind) ? (
          <span className={`sync ${g.behind ? 'behind' : ''}`}>
            {g.ahead ? ` ↑${g.ahead}` : ''}
            {g.behind ? ` ↓${g.behind}` : ''}
          </span>
        ) : null}
        {!g.upstream && g.branch && !compact ? <span className="muted"> · local only</span> : null}
      </span>
      {u && u.total > 0 && (
        <span
          className="sig sig-dirty"
          title={`${u.staged} staged, ${u.unstaged} unstaged, ${u.untracked} untracked\n${u.files.join('\n')}${u.total > u.files.length ? '\n…' : ''}`}
        >
          <span className="dot dot-warn" aria-hidden /> {u.total} uncommitted
        </span>
      )}
      {u && u.total === 0 && !compact && <span className="sig muted">clean</span>}
      {open.length > 0 && (
        <span className="sig" title={open.map((b) => `${b.name}${b.ahead ? ` ↑${b.ahead}` : ''} — ${b.subject}`).join('\n')}>
          {open.length} open branch{open.length === 1 ? '' : 'es'}
        </span>
      )}
      {worktrees.length > 0 && (
        <span className="sig" title={worktrees.map((w) => `${w.path} [${w.branch ?? 'detached'}]`).join('\n')}>
          {worktrees.length} worktree{worktrees.length === 1 ? '' : 's'}
        </span>
      )}
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="kbd">{children}</kbd>;
}

export const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

/** The one-glance state of a repo, shown as a coloured dot in the sidebar and palette. */
export function projectState(s: ProjectSummary): { kind: 'error' | 'warn' | 'info' | 'ok' | 'muted'; label: string } {
  const g = s.git;
  if (s.error) return { kind: 'error', label: s.error };
  if (g.uncommitted && g.uncommitted.total > 0) return { kind: 'warn', label: `${g.uncommitted.total} uncommitted` };
  if (g.behind) return { kind: 'warn', label: `${g.behind} behind ${g.upstream ?? 'upstream'}` };
  if (g.ahead) return { kind: 'info', label: `${g.ahead} to push` };
  if (!s.initialised) return { kind: 'muted', label: 'Not initialised' };
  if (s.status === 'archived' || s.status === 'paused') return { kind: 'muted', label: s.status };
  if (s.stale) return { kind: 'muted', label: 'Stale' };
  return { kind: 'ok', label: 'Clean' };
}

export function ProjectDot({ s }: { s: ProjectSummary }) {
  const st = projectState(s);
  return <span className={`dot dot-${st.kind}`} title={st.label} aria-label={st.label} role="img" />;
}

/** Compact age for dense rows: "now", "5m", "3h", "2d", "4w", "8mo", "2y". */
export function shortAge(date: string | null | undefined, now = Date.now()): string {
  const t = toTime(date);
  if (!t) return '';
  const s = Math.max(0, (now - t) / 1000);
  if (s < 60) return 'now';
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)}d`;
  if (s < 86400 * 30) return `${Math.floor(s / (86400 * 7))}w`;
  if (s < 86400 * 365) return `${Math.floor(s / (86400 * 30))}mo`;
  return `${Math.floor(s / (86400 * 365))}y`;
}

/** The slim bar at the top of every page, like a window title bar. */
export function PageHeader({ children }: { children: ReactNode }) {
  const { toggleSidebar } = useShell();
  return (
    <header className="page-header">
      <button className="icon-btn sidebar-toggle" onClick={toggleSidebar} aria-label="Show projects">
        <PanelLeftIcon size={16} />
      </button>
      {children}
    </header>
  );
}
