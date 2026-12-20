// ⌘K palette: jump to a project, a tab of the current project, or run an action.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { ProjectSummary } from '@shared/types';
import { useAction, useProjects, useSource } from '../lib/app';
import { navigate, type Route } from '../lib/router';
import { PROJECT_TABS } from '../lib/tabs';
import { ArrowRightIcon, GridIcon, RefreshIcon } from './icons';
import { Kbd, ProjectDot } from './ui';

interface Item {
  id: string;
  group: string;
  label: string;
  hint?: string;
  icon: ReactNode;
  keywords: string;
  run: () => void;
}

function score(item: Item, q: string): number {
  if (!q) return 1;
  const label = item.label.toLowerCase();
  if (label.startsWith(q)) return 3;
  if (label.includes(q)) return 2;
  return item.keywords.includes(q) ? 1 : 0;
}

export function CommandPalette({ open, onClose, route }: { open: boolean; onClose: () => void; route: Route }) {
  const source = useSource();
  const { data } = useProjects();
  const [run] = useAction();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActive(0);
    }
  }, [open]);

  const items = useMemo(() => {
    const all: Item[] = [];
    const current = route.page === 'project' ? data?.find((p) => p.id === route.id) : undefined;
    if (current) {
      for (const t of PROJECT_TABS) {
        all.push({
          id: `tab:${t.id}`,
          group: current.name,
          label: t.label,
          hint: current.name,
          icon: <ArrowRightIcon size={14} />,
          keywords: t.id,
          run: () => navigate({ page: 'project', id: current.id, tab: t.id, item: null }),
        });
      }
    }
    all.push({
      id: 'overview',
      group: 'Go to',
      label: 'All projects',
      icon: <GridIcon size={14} />,
      keywords: 'overview home',
      run: () => navigate({ page: 'overview' }),
    });
    const byActivity = [...(data ?? [])].sort((a, b) => (b.lastActivity ?? '').localeCompare(a.lastActivity ?? ''));
    for (const p of byActivity) all.push(projectItem(p));
    if (source.rescan) {
      all.push({
        id: 'rescan',
        group: 'Actions',
        label: 'Rescan repos',
        icon: <RefreshIcon size={14} />,
        keywords: 'scan refresh reload',
        run: () => void run(() => source.rescan!(), 'Rescan started'),
      });
    }
    const q = query.trim().toLowerCase();
    return all
      .map((it, i) => ({ it, s: score(it, q), i }))
      .filter((x) => x.s > 0)
      .sort((a, b) => (q ? b.s - a.s : 0) || a.i - b.i)
      .map((x) => x.it);
  }, [data, route, query, source, run]);

  useEffect(() => setActive(0), [query]);
  useEffect(() => {
    listRef.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  if (!open) return null;

  const choose = (it: Item | undefined) => {
    if (!it) return;
    onClose();
    it.run();
  };

  // Group headings in result order.
  let lastGroup = '';
  return (
    <div className="palette-backdrop" onMouseDown={onClose}>
      <div
        className="palette"
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setActive((a) => Math.min(a + 1, items.length - 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, 0));
          } else if (e.key === 'Enter') {
            e.preventDefault();
            choose(items[active]);
          } else if (e.key === 'Escape') {
            e.preventDefault();
            onClose();
          }
        }}
      >
        <input
          className="palette-input"
          placeholder="Jump to a project, tab or action…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          autoFocus
          role="combobox"
          aria-expanded="true"
          aria-controls="palette-list"
          aria-activedescendant={items[active] ? `pi-${items[active].id}` : undefined}
        />
        <div className="palette-list" id="palette-list" role="listbox" ref={listRef}>
          {!items.length && <div className="palette-empty">No matches</div>}
          {items.map((it, i) => {
            const heading = !query.trim() && it.group !== lastGroup ? it.group : null;
            lastGroup = it.group;
            return (
              <div key={it.id}>
                {heading && <div className="palette-group">{heading}</div>}
                <div
                  id={`pi-${it.id}`}
                  role="option"
                  aria-selected={i === active}
                  data-active={i === active}
                  className="palette-item"
                  onMouseMove={() => setActive(i)}
                  onClick={() => choose(it)}
                >
                  <span className="palette-icon">{it.icon}</span>
                  <span className="palette-label">{it.label}</span>
                  {it.hint && <span className="palette-hint">{it.hint}</span>}
                </div>
              </div>
            );
          })}
        </div>
        <div className="palette-foot">
          <span>
            <Kbd>↑</Kbd>
            <Kbd>↓</Kbd> to move
          </span>
          <span>
            <Kbd>↵</Kbd> to open
          </span>
          <span>
            <Kbd>esc</Kbd> to close
          </span>
        </div>
      </div>
    </div>
  );
}

function projectItem(p: ProjectSummary): Item {
  return {
    id: `p:${p.id}`,
    group: 'Projects',
    label: p.name,
    hint: p.git.branch ?? undefined,
    icon: <ProjectDot s={p} />,
    keywords: [p.id, p.summary, ...p.tags].join(' ').toLowerCase(),
    run: () => navigate({ page: 'project', id: p.id, tab: 'handoff', item: null }),
  };
}
