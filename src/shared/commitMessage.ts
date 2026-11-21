// The handoff and decisions that go into a commit message. Used by the varvar
// git hook (commit-msg) and by "Commit project notes". Browser-safe.
import { listItems } from './markdown.js';
import type { Decision, Handoff } from './types.js';

export interface CommitNotes {
  handoffs: Handoff[];
  decisions: { decision: Decision; added: boolean }[];
}

export const HANDOFF_TRAILER = 'Varvar-Handoff';
export const DECISION_TRAILER = 'Varvar-Decision';
const MARKER_RE = /^Varvar-(?:Handoff|Decision):/m;
const TRAILER_LINE_RE = /^[A-Za-z0-9][A-Za-z0-9-]*:\s/;

const SECTIONS: [keyof Handoff['sections'], string][] = [
  ['done', 'Done'],
  ['next', 'Next'],
  ['open_questions', 'Open questions'],
  ['gotchas', 'Gotchas'],
];

function sectionText(markdown: string): string | null {
  const items = listItems(markdown); // drops "None" placeholders
  return items.length ? items.map((i) => `- ${i}`).join('\n') : null;
}

/** True when the message already carries varvar notes (amend, or a notes commit). */
export function hasCommitNotes(message: string): boolean {
  return MARKER_RE.test(message);
}

/** The body text and trailers for a commit, or null when there is nothing to say. */
export function formatCommitNotes(notes: CommitNotes): { body: string; trailers: string[] } | null {
  const blocks: string[] = [];
  const trailers: string[] = [];
  const handoffs = [...notes.handoffs].sort((a, b) => a.file.localeCompare(b.file));
  for (const h of handoffs) {
    const flag = h.auto && !h.reviewed ? ', auto-drafted, unreviewed' : '';
    const parts = [`Handoff (${h.agent}, ${h.date.replace('T', ' ')}${flag})`];
    for (const [key, label] of SECTIONS) {
      const text = sectionText(h.sections[key]);
      if (text) parts.push(`${label}:\n${text}`);
    }
    blocks.push(parts.join('\n\n'));
    trailers.push(`${HANDOFF_TRAILER}: ${h.file}`);
  }
  const decisions = [...notes.decisions].sort((a, b) => a.decision.number - b.decision.number);
  if (decisions.length) {
    const lines = decisions.map(({ decision: d, added }) => {
      const head = `- ${d.id} ${d.title} (${d.status}${added ? '' : ', changed'})`;
      return d.summary ? `${head}\n  ${d.summary}` : head;
    });
    blocks.push(`Decisions:\n${lines.join('\n')}`);
    trailers.push(...decisions.map(({ decision: d }) => `${DECISION_TRAILER}: ${d.id}`));
  }
  if (!blocks.length) return null;
  return { body: blocks.join('\n\n'), trailers };
}

/**
 * Add the notes to a commit message file's contents: after the author's text,
 * before an existing trailer block (Co-Authored-By, Signed-off-by), with our
 * trailers joined to that block. Comment lines and a `git commit -v` scissors
 * section stay at the end. An empty message is left alone so git still aborts.
 */
export function addCommitNotes(message: string, notes: CommitNotes, commentChar = '#'): string {
  if (hasCommitNotes(message)) return message;
  const formatted = formatCommitNotes(notes);
  if (!formatted) return message;

  const lines = message.replace(/\r\n/g, '\n').split('\n');
  const cc = commentChar.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const scissors = new RegExp(`^${cc} -+ >8 -+$`);
  let end = lines.findIndex((l) => scissors.test(l));
  if (end < 0) end = lines.length;
  // Trailing comment and blank lines (the editor template) stay at the end.
  let contentEnd = end;
  while (contentEnd > 0 && (lines[contentEnd - 1].trim() === '' || lines[contentEnd - 1].startsWith(commentChar))) contentEnd--;
  const content = lines.slice(0, contentEnd).join('\n').trim();
  if (!content) return message;
  const tail = lines.slice(contentEnd, lines.length).join('\n').replace(/^\n+/, '');

  const paragraphs = content.split(/\n[ \t]*\n/);
  const last = paragraphs[paragraphs.length - 1].split('\n');
  const hasTrailers = paragraphs.length > 1 && last.every((l) => TRAILER_LINE_RE.test(l) || /^\s+\S/.test(l));
  const before = hasTrailers ? paragraphs.slice(0, -1) : paragraphs;
  const trailerBlock = [...formatted.trailers, ...(hasTrailers ? last : [])].join('\n');
  const out = [...before, formatted.body, trailerBlock].join('\n\n') + '\n';
  return tail ? `${out}\n${tail}${tail.endsWith('\n') ? '' : '\n'}` : out;
}
