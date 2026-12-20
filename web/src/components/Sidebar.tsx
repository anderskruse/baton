// Left rail: every repo at a glance, most recently active first.
import { useMemo } from 'react';
import type { DataSource } from '@shared/datasource';
import type { ProjectSummary } from '@shared/types';
import { useAction, useProjects, useSource } from '../lib/app';
import { href, type Route } from '../lib/router';
import { GridIcon, RefreshIcon, SearchIcon } from './icons';
import { Kbd, ProjectDot, isMac, shortAge } from './ui';

const byActivity = (a: ProjectSummary, b: ProjectSummary) => (b.lastActivity ?? '').localeCompare(a.lastActivity ?? '');

export function Sidebar({ route, onSearch, onNavigate }: { route: Route; onSearch: () => void; onNavigate: () => void }) {
  const source = useSource();
  const { data, scanning } = useProjects();
  const [run, busy] = useAction();
  const currentId = route.page === 'project' ? route.id : null;

  const { live, shelved } = useMemo(() => {
    const all = [...(data ?? [])].sort(byActivity);
    return {
      live: all.filter((p) => p.status !== 'archived'),
      shelved: all.filter((p) => p.status === 'archived'),
    };
  }, [data]);

  const row = (p: ProjectSummary) => (
    <li key={p.id}>
      <a
        className={`side-row ${currentId === p.id ? 'on' : ''} ${p.initialised ? '' : 'side-row-new'}`}
        href={href({ page: 'project', id: p.id, tab: 'handoff', item: null })}
        aria-current={currentId === p.id ? 'page' : undefined}
        title={p.summary || p.name}
        onClick={onNavigate}
      >
        <ProjectDot s={p} />
        <span className="side-name">{p.name}</span>
        <span className="side-meta">{shortAge(p.lastActivity)}</span>
      </a>
    </li>
  );

  return (
    <aside className="sidebar">
      <div className="sidebar-head">
        <a href="#/" className="brand" onClick={onNavigate}>
          <span className="logo" aria-hidden />
          varvar
        </a>
      </div>

      <button className="side-search" onClick={onSearch}>
        <SearchIcon size={14} />
        <span>Search</span>
        <span className="side-search-kbd">
          <Kbd>{isMac ? '⌘' : 'Ctrl'}</Kbd>
          <Kbd>K</Kbd>
        </span>
      </button>

      <nav className="side-nav">
        <a
          className={`side-row ${route.page === 'overview' ? 'on' : ''}`}
          href="#/"
          aria-current={route.page === 'overview' ? 'page' : undefined}
          onClick={onNavigate}
        >
          <GridIcon size={14} />
          <span className="side-name">All projects</span>
          {data && <span className="side-meta">{data.length}</span>}
        </a>
      </nav>

      <div className="side-section">
        <div className="side-label">
          <span>Projects</span>
          {source.rescan && (
            <button
              className="icon-btn"
              title="Rescan repos"
              aria-label="Rescan repos"
              disabled={busy || scanning}
              onClick={() => run(() => source.rescan!())}
            >
              <RefreshIcon size={13} className={`icon ${busy || scanning ? 'spinning' : ''}`} />
            </button>
          )}
        </div>
        <ul className="side-list">{live.map(row)}</ul>
        {shelved.length > 0 && (
          <details className="side-archived">
            <summary className="side-label">
              <span>Archived</span>
              <span className="side-meta">{shelved.length}</span>
            </summary>
            <ul className="side-list">{shelved.map(row)}</ul>
          </details>
        )}
      </div>

      <footer className="sidebar-foot">
        <span className={`source source-${source.kind}`} title={capabilityText(source)}>
          <span className={`dot ${source.capabilities.live ? 'dot-ok' : 'dot-muted'}`} aria-hidden />
          {source.label}
        </span>
      </footer>
    </aside>
  );
}

function capabilityText(s: DataSource): string {
  const c = s.capabilities;
  return [
    c.write ? 'Can edit project files' : 'Read-only',
    c.uncommitted ? 'Shows uncommitted work' : 'Pushed state only',
    c.live ? 'Live updates' : 'No live updates',
  ].join(' · ');
}
