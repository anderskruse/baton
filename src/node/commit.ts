// Commits and commit messages. "Commit project notes" commits only .project/,
// backlog/, the agent files and the varvar skill. Never pushes.
import path from 'node:path';
import { NOTE_PATHS } from '../shared/agents.js';
import { formatCommitNotes, type CommitNotes } from '../shared/commitMessage.js';
import { DECISION_DIR, isDecisionFile, parseDecision } from '../shared/decision.js';
import { HANDOFF_DIR, parseHandoff } from '../shared/handoff.js';
import { readText } from './fsutil.js';
import { git, headSha } from './git.js';

interface ChangedFile {
  path: string;
  /** New in this commit (not in HEAD). */
  added: boolean;
}

/** Parse `git status --porcelain=v1 -z` output, including both sides of renames. */
function parseStatusZ(out: string): ChangedFile[] {
  const parts = out.split('\0');
  const files: ChangedFile[] = [];
  for (let i = 0; i < parts.length; i++) {
    const entry = parts[i];
    if (entry.length < 4) continue;
    const xy = entry.slice(0, 2);
    files.push({ path: entry.slice(3), added: xy === '??' || xy[0] === 'A' });
    if (xy[0] === 'R' || xy[0] === 'C') files.push({ path: parts[++i], added: false });
  }
  return files;
}

async function changedNotes(repo: string): Promise<ChangedFile[]> {
  const out = await git(repo, ['status', '--porcelain=v1', '-z', '--untracked-files=all', '--', ...NOTE_PATHS]);
  const seen = new Set<string>();
  return parseStatusZ(out).filter((f) => !seen.has(f.path) && !!seen.add(f.path));
}

/** Changed note files, including both sides of renames. */
export async function changedNoteFiles(repo: string): Promise<string[]> {
  return (await changedNotes(repo)).map((f) => f.path);
}

/** Handoffs and decisions among the given files, read with `read` (working tree or index). */
export async function collectCommitNotes(files: ChangedFile[], read: (rel: string) => Promise<string | null>): Promise<CommitNotes> {
  const notes: CommitNotes = { handoffs: [], decisions: [] };
  for (const f of files) {
    const dir = path.posix.dirname(f.path);
    const name = path.posix.basename(f.path);
    if (dir === HANDOFF_DIR && name.endsWith('.md')) {
      const text = await read(f.path);
      if (text !== null) notes.handoffs.push(parseHandoff(name, text));
    } else if (dir === DECISION_DIR && isDecisionFile(name)) {
      const text = await read(f.path);
      if (text !== null) notes.decisions.push({ decision: parseDecision(name, text), added: f.added });
    }
  }
  return notes;
}

/** Handoffs and decisions added or changed in the index being committed (honours GIT_INDEX_FILE). */
export async function stagedCommitNotes(repo: string): Promise<CommitNotes> {
  const out = await git(repo, ['diff', '--cached', '--name-status', '-z', '--no-renames', '--diff-filter=AM', '--', HANDOFF_DIR, DECISION_DIR]);
  const parts = out.split('\0').filter(Boolean);
  const files: ChangedFile[] = [];
  for (let i = 0; i + 1 < parts.length; i += 2) files.push({ path: parts[i + 1], added: parts[i] === 'A' });
  return collectCommitNotes(files, (rel) => git(repo, ['show', `:${rel}`]).catch(() => null));
}

export function notesCommitMessage(files: string[], notes: CommitNotes = { handoffs: [], decisions: [] }): string {
  const handoffs = files.filter((f) => f.startsWith('.project/handoffs/') && f.endsWith('.md'));
  const decisions = files.filter((f) => f.startsWith('.project/decisions/') && f.endsWith('.md'));
  const tasks = files.filter((f) => f.startsWith('backlog/') && f.endsWith('.md'));
  const parts: string[] = [];
  if (handoffs.length === 1) parts.push(`handoff ${handoffs[0].split('/').pop()!.replace(/\.md$/, '')}`);
  else if (handoffs.length) parts.push(`${handoffs.length} handoffs`);
  if (decisions.length === 1) parts.push(`decision ${decisions[0].split('/').pop()!.slice(0, 4)}`);
  else if (decisions.length) parts.push(`${decisions.length} decisions`);
  if (tasks.length) parts.push(`${tasks.length} task${tasks.length === 1 ? '' : 's'}`);
  if (files.includes('.project/brainstorm.json')) parts.push('brainstorm');
  if (files.includes('.project/project.yaml')) parts.push('project.yaml');
  if (files.includes('AGENTS.md')) parts.push('AGENTS.md');
  if (files.includes('CLAUDE.md')) parts.push('CLAUDE.md');
  if (files.some((f) => f.startsWith('.claude/skills/varvar/'))) parts.push('varvar skill');
  const other = files.length - handoffs.length - decisions.length - tasks.length;
  if (!parts.length && other) parts.push(`${files.length} file${files.length === 1 ? '' : 's'}`);
  const subject = `Update project notes: ${parts.join(', ')}`;
  const list = files
    .slice(0, 30)
    .map((f) => `- ${f}`)
    .join('\n');
  const formatted = formatCommitNotes(notes);
  return [
    subject,
    ...(formatted ? [formatted.body] : []),
    `Files:\n${list}${files.length > 30 ? `\n- … and ${files.length - 30} more` : ''}`,
    'Committed by varvar.',
    ...(formatted ? [formatted.trailers.join('\n')] : []),
  ].join('\n\n');
}

export async function commitNotes(repo: string): Promise<{ sha: string; message: string; files: string[] }> {
  const changed = await changedNotes(repo);
  const files = changed.map((f) => f.path);
  if (!files.length) throw new Error('No changes in .project/, backlog/, AGENTS.md, CLAUDE.md or the varvar skill to commit.');
  const notes = await collectCommitNotes(changed, (rel) => readText(path.join(repo, rel)));
  const message = notesCommitMessage(files, notes);
  await git(repo, ['add', '-A', '--', ...files]);
  // --only: commit just these paths, leaving anything else the user staged alone.
  // The message already carries the Varvar-* trailers, so the varvar commit-msg hook leaves it alone.
  await git(repo, ['commit', '--only', '-m', message, '--', ...files], { timeout: 120_000 });
  const sha = (await headSha(repo)) ?? '';
  return { sha, message: message.split('\n')[0], files };
}
