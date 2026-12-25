---
name: stafet
description: Keep this repo's project notes (handoffs, decisions, tasks) as Markdown files. Use at the start of a session to read the latest handoff, before every commit to update this session's handoff, and when the user asks for a handoff or makes a lasting choice.
---

# stafet project notes

Notes are plain files: handoffs and decisions in `.project/`, tasks in `backlog/`. Git is the history and the stafet web app shows them for all repos.

## At the start

1. `sh .claude/skills/stafet/handoff.sh install` sets up the git hook in this clone. It is safe to repeat.
2. Read the handoff to continue from: the newest one from your branch, or the newest of all if the branch has none.
   ```sh
   grep '^date:' .project/handoffs/*.md | sort -k2 | tail -5
   grep '^branch:' .project/handoffs/*.md | grep "$(git branch --show-current)$"
   ```
3. See what changed since: `git log --oneline $(git log -1 --format=%H -- <that file>)..HEAD` and `git status --short`.

## Handoffs: one per session, in every commit

**The rule:** each commit that changes code also contains this session's handoff, up to date. The git hook stops an agent's commit without it. Never get around it with `--no-verify`.

Before each commit, or when the user asks for a handoff:

1. `sh .claude/skills/stafet/handoff.sh new` creates the file, fills in the front matter and prints the path. Later in the same session it returns the same file with a new date. If it creates a second file for your session, delete that and keep editing the first.
2. Update every section so it describes the whole session so far. Write `- None` in an empty one.
3. `git add` the handoff together with the code, plus any decisions and tasks you changed.
4. In the commit message, say what changed and why, and the next step if there is one.

```markdown
---
date: 2026-11-01T14:30
agent: claude-code
person: Anders Kruse
branch: main
session: 8f3a2c
task: TASK-12
status: in-progress
---

## Goal
- What the user asked for, in one line

## Done
- What changed this session

## Verified
- What you ran and what it showed; also what you did not test

## Assumptions
- [ ] A gap you filled without asking. If wrong: what must change.

## Next
- The most important next step first

## Open questions
- Anything the user should decide

## Gotchas
- Traps the next session should know about
```

- `status`: `in-progress`, `blocked` (say on what under Open questions) or `done`.
- `task`: the id of the task it belongs to. Leave it empty if there is none.
- **Assumptions**: only those that would change the code if wrong, usually none to three. Use `- [x]` for one you checked, and say how.

Other tools read these files, so keep the headings and field names exactly as they are. Don't edit another session's handoff.

## Decisions: lasting choices

Create `.project/decisions/NNNN-short-title.md`, with NNNN one higher than the highest number on any branch:

```sh
{ ls .project/decisions; git log --all --format= --name-only -- .project/decisions | xargs -n1 basename; } | grep '^[0-9]' | sort | tail -1
```

```markdown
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
```

Use `status: proposed` only for a choice the user should make. When a new decision replaces an old one, set the old one to `status: superseded` and add `superseded_by: "NNNN"`.

## Tasks

Tasks use Backlog.md's format. Change them with its CLI:

```sh
npx backlog.md task list --plain
npx backlog.md task create "Title" -d "What and why" --plain
npx backlog.md task edit <id> -s "In Progress" --plain
```

## Pull requests

When the user asks for a pull request, build the description from the branch's handoffs and decisions: the goal, what to look at first, unchecked assumptions, what was verified and what was not.
