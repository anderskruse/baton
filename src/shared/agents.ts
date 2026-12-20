// AGENTS.md (canonical agent instructions) and the CLAUDE.md pointer.
import { SKILL_DIR } from './skill.js';

export const AGENTS_MD = 'AGENTS.md';
export const CLAUDE_MD = 'CLAUDE.md';

export const HUB_SNIPPET = `## varvar
- At the start, read the newest handoff in .project/handoffs/ and what changed since its commit.
- Before you commit or finish, write a new handoff (done, next, open questions, gotchas) and record lasting choices as decisions in .project/decisions/, not only in chat. The varvar git hooks put both into the commit.
- Work items go in backlog/ (npx backlog.md task create), new ideas in the brainstorm Inbox (varvar note).
- The varvar skill in .claude/skills/varvar/SKILL.md has the file formats and commands.
`;

export const CLAUDE_POINTER = `# CLAUDE.md

Agent instructions for this repo live in AGENTS.md, shared by every coding agent.

@AGENTS.md
`;

export function agentsTemplate(name: string, summary: string): string {
  return `# ${name}

${summary.trim() || 'Instructions for coding agents working in this repository.'}

${HUB_SNIPPET}`;
}

const SNIPPET_HEADING = /^##\s+(?:varvar|Project Hub)\s*$/m;

export function hasHubSnippet(agentsMd: string | null): boolean {
  return !!agentsMd && SNIPPET_HEADING.test(agentsMd);
}

/** Add the varvar section, or bring an existing one up to date. */
export function addHubSnippet(agentsMd: string): string {
  if (hasHubSnippet(agentsMd)) return refreshHubSnippet(agentsMd);
  return `${agentsMd.replace(/\s+$/, '')}\n\n${HUB_SNIPPET}`;
}

/**
 * Replace the varvar section (its heading down to the next # or ## heading)
 * with the current one. varvar owns that section; everything else in
 * AGENTS.md is left exactly as it is. Without a section, returns the input.
 */
export function refreshHubSnippet(agentsMd: string): string {
  const m = SNIPPET_HEADING.exec(agentsMd);
  if (!m) return agentsMd;
  const bodyStart = m.index + m[0].length;
  const next = /^#{1,2}\s/m.exec(agentsMd.slice(bodyStart));
  const after = next ? agentsMd.slice(bodyStart + next.index) : '';
  return `${agentsMd.slice(0, m.index)}${HUB_SNIPPET}${after ? `\n${after}` : ''}`;
}

/** The varvar section exists but differs from the current one. */
export function hubSnippetOutdated(agentsMd: string | null): boolean {
  return !!agentsMd && hasHubSnippet(agentsMd) && refreshHubSnippet(agentsMd) !== agentsMd;
}

/** True when CLAUDE.md imports or references AGENTS.md. */
export function claudePointsToAgents(claudeMd: string | null): boolean {
  if (!claudeMd) return false;
  return /@(?:\.\/)?AGENTS\.md\b/.test(claudeMd) || /\bAGENTS\.md\b/.test(claudeMd);
}

/** Add the import to an existing CLAUDE.md without removing anything. */
export function addClaudePointer(claudeMd: string | null): string {
  if (!claudeMd?.trim()) return CLAUDE_POINTER;
  if (/@(?:\.\/)?AGENTS\.md\b/.test(claudeMd)) return claudeMd;
  return `${claudeMd.replace(/\s+$/, '')}\n\n@AGENTS.md\n`;
}

/** Files the "Commit project notes" button commits. */
export const NOTE_PATHS = ['.project', 'backlog', AGENTS_MD, CLAUDE_MD, SKILL_DIR];

/** Pathspec for "real work": everything except the note files, so committing notes doesn't count as work. */
export const WORK_PATHSPEC = ['.', ...NOTE_PATHS.map((p) => `:(exclude)${p}`)];
