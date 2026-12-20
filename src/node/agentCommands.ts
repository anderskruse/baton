// CLI commands the varvar skill tells agents to use, for the two things plain
// file edits do badly: adding a note to the brainstorm Inbox (brainstorm.json
// has sorted keys and stable ids) and searching every repo at once.
import { NODE_KINDS, type NodeKind } from '../shared/types.js';
import { formatHit, searchRepo, type SearchHit } from './history.js';
import { mapLimit, type Hub } from './hub.js';
import { AGENT_WRITABLE, addBrainstormNote } from './writes.js';

export function parseNodeKind(kind: string | undefined): NodeKind {
  const k = (kind ?? 'idea') as NodeKind;
  if (!NODE_KINDS.includes(k)) throw new Error(`Unknown kind "${kind}". Use one of: ${NODE_KINDS.join(', ')}.`);
  return k;
}

/** Add a note to a repo's brainstorm Inbox, where the user places or discards it in the web UI. */
export async function addInboxNote(repo: string, input: { text: string; kind?: string; agent?: string }): Promise<string> {
  const res = await addBrainstormNote(
    { repo, allowed: AGENT_WRITABLE },
    { text: input.text, kind: parseNodeKind(input.kind), author: input.agent || 'agent' },
  );
  return `Added ${res.node.kind} ${res.node.id} to the brainstorm Inbox (${res.path}).`;
}

/** Search commits, handoffs, decisions and tasks in one repo, or in every repo varvar knows. */
export async function searchProjects(hub: Hub, query: string, project?: string): Promise<string> {
  if (query.trim().length < 2) throw new Error('Search for at least two characters.');
  const repos = project ? [await hub.mustResolve(project)] : await hub.discover();
  const results = await mapLimit(repos, 6, async (r) => ({
    r,
    hits: await searchRepo(r.path, query, project ? 20 : 5).catch(() => [] as SearchHit[]),
  }));
  const blocks = results.filter((x) => x.hits.length).map((x) => `## ${x.r.id} (${x.r.path})\n${x.hits.map(formatHit).join('\n')}`);
  if (!blocks.length) return `No matches for "${query}"${project ? '' : ` in ${repos.length} repos`}.`;
  return blocks.join('\n\n');
}
