import type { ProjectDetail } from '@shared/types';

export interface ProjectTab {
  id: string;
  label: string;
  count?: (d: ProjectDetail) => number | null;
}

export const PROJECT_TABS: ProjectTab[] = [
  { id: 'handoff', label: 'Handoff', count: (d) => d.handoffs.length || null },
  { id: 'agents', label: 'Agent instructions' },
  { id: 'tasks', label: 'Tasks', count: (d) => d.summary.openTasks },
  { id: 'decisions', label: 'Decisions', count: (d) => d.decisions.length || null },
  { id: 'brainstorm', label: 'Brainstorm', count: (d) => d.brainstorm?.nodes.filter((n) => n.inbox).length || null },
  { id: 'history', label: 'History' },
];
