// The varvar skill: how agents read and write a repo's notes (handoffs,
// decisions, tasks, brainstorm ideas). Everything is plain files plus git and
// Backlog.md's CLI; the varvar CLI is only needed for brainstorm notes and
// searching other repos.

export const SKILL_DIR = '.claude/skills/varvar';
export const SKILL_FILE = `${SKILL_DIR}/SKILL.md`;

/** The example handoff in the skill. Tests parse it, so keep it a valid handoff. */
export const SKILL_HANDOFF_EXAMPLE = `---
date: 2026-11-01T14:30
agent: claude-code
branch: main
commit: 0de7eb4
---

## Done
- What changed this session, and how it was verified

## Next
- The most important next step first

## Open questions
- Anything the user should decide

## Gotchas
- Traps the next session should know about
`;

export const SKILL_MD = `---
name: varvar
description: Read and write this repo's varvar project notes (handoffs, decisions, tasks, brainstorm ideas). Use at the start of a session to read the latest handoff, and before you commit or finish to write a new handoff and log lasting decisions.
---

# varvar project notes

varvar keeps a repo's notes as plain files: handoffs and decisions in \`.project/\`, tasks in \`backlog/\`. Git is the history, and the varvar web app shows them for all repos.

Only write under \`.project/\` and \`backlog/\`. Never commit, push or merge unless the user asks. When you do commit, write the handoff (and any decisions) first: the varvar git hooks, when installed, add \`.project/\` and \`backlog/\` changes to the commit and the handoff and decisions to its message. Without the hooks, \`git add .project backlog\` with your commit.

## At the start

1. Read \`.project/project.yaml\` (name, summary, status, next_step).
2. Read the newest handoff: \`ls .project/handoffs/*.md | tail -1\` (file names sort by time).
3. See what happened since: \`git log --oneline <commit from the handoff>..HEAD\` and \`git status --short\`.
4. Optional: \`ls .project/decisions/\` for lasting choices, \`npx backlog.md task list --plain\` for open tasks.

## Before you commit or finish: write a handoff

Create a new file (never edit an old one) named with the local time and your agent name:

\`\`\`sh
.project/handoffs/$(date +%Y-%m-%d-%H%M)-claude-code.md
\`\`\`

If that name exists, add \`-2\`. Fill \`date\` with \`date +%Y-%m-%dT%H:%M\`, \`branch\` with \`git branch --show-current\` and \`commit\` with \`git rev-parse --short HEAD\`:

\`\`\`markdown
${SKILL_HANDOFF_EXAMPLE}\`\`\`

Keep all four sections, use \`- None\` for an empty one, and say so in Next if the work is unfinished.

## Lasting choices: log a decision

Create \`.project/decisions/NNNN-short-title.md\`, where NNNN is one more than the highest existing number. Decisions you log count as accepted; use \`status: proposed\` only for a choice the user should make:

\`\`\`markdown
---
status: accepted
date: 2026-11-01
author: claude-code
---

# Short title

## Context

Why the decision was needed.

## Decision

What was decided.

## Consequences

What becomes easier or harder.
\`\`\`

## Work items: add a task

\`\`\`sh
npx backlog.md task create "Title" -d "What and why" --plain
\`\`\`

Change one with \`npx backlog.md task edit <id> -s "In Progress" --plain\` (or \`-s Done\`, \`--append-notes "…"\`).

## Ideas and other repos: the varvar CLI

\`\`\`sh
varvar note "Try worktrees for parallel agents" --kind idea --agent claude-code
varvar search "live updates"
\`\`\`

\`varvar note\` puts an idea, question, risk or note (\`--kind\`) in the brainstorm Inbox, where the user places or discards it; don't edit \`.project/brainstorm.json\` by hand. \`varvar search\` finds commits, handoffs, decisions and tasks in all the user's repos (\`--repo PATH\` for one), so you can reuse what worked elsewhere; \`varvar list\` shows every repo's state. If \`varvar\` isn't on PATH, the varvar message at session start gives the full command. Without varvar installed, put ideas in the handoff's Open questions.
`;
