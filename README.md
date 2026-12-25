# baton

**Where were we?**

Coding agents forget everything between sessions. baton makes them write it down the same way every time, and shows it for all your repos in one place.

It has two parts:

- **A skill** that agents follow to write handoffs, decisions and tasks as Markdown files in your repo.
- **A web app** on your own computer that shows those files.

## Start

```sh
npm install
npm run build
npm link      # once, so you can run `baton` anywhere
baton        # opens http://localhost:4319
```

You need Node 22.18 or newer. The first run creates `~/.baton/config.yaml`; list your code folders there under `roots`.

Open a repo in the web app and press **Set up baton**. That adds the files below and commits nothing. When baton has changed since, the button says **Update baton**.

## The rule

**Every commit an agent makes to your code contains an up-to-date handoff.**

- Each session has one handoff. The first commit creates it and later commits update it.
- A git hook checks it and stops the commit if the handoff is missing or incomplete. The message tells the agent what to do.
- It works with Claude Code, Codex, Gemini CLI, OpenCode and Cursor, which mark the shell they run in.
- Your own commits are never stopped. Neither are commits that only change notes.

An agent can still skip the hook with `git commit --no-verify`, and a fresh clone has no hook until an agent there follows the skill. The web app shows how many commits came after the last handoff.

## The files

```
AGENTS.md                    a short baton section that points agents to the skill
.claude/skills/baton/       the skill, and the script that creates and checks handoffs
.project/handoffs/           one file per session
.project/decisions/          lasting choices, numbered
backlog/tasks/               tasks in Backlog.md format
```

A handoff starts with fields other tools can read, followed by fixed sections:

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
## Done
## Verified
## Assumptions
## Next
## Open questions
## Gotchas
```

To connect something like Trello later: `task` finds the card, `status` moves it, and `session` tells you whether to update a comment or add one.

## Working on baton

```sh
npm test
npm run typecheck
npm run dev      # web app with hot reload; run `baton` next to it for the data
```
