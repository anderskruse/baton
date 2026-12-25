---
status: accepted
date: 2026-12-25
author: claude-code
---

# varvar is a skill, one git hook and a web app

## Context
varvar had grown a CLI with 15 commands, four Claude Code hooks, two git hooks, a canvas, hosted modes and a SQLite cache. The notes in the user's repos show that handoffs and decisions are what gets used. Handoffs were triggered in three different ways, only in Claude Code. The user wants the core idea back, with handoffs written systematically so other tools (for example Trello) can build on them.

## Decision
- One rule: every agent commit that changes code contains that session's handoff, up to date. One handoff per session.
- One script, `.claude/skills/varvar/handoff.sh`, creates the handoff and is the git pre-commit hook. It is plain sh and travels with the skill, so it works in any clone and with any agent, without varvar installed. It recognises agents by the variables they set and never stops a person.
- Handoffs get `session`, `task` and `status` fields for other tools.
- `varvar` only opens the web app. The app reads files and git on request, and writes only a task's or decision's status and the setup files, when the user presses the button.
- Gone: all CLI commands, the Claude Code hooks, the commit-msg hook, automatic rewriting of other repos, Brainstorm, History, Team, Catch up, GitHub and snapshot modes, cache and file watcher.

This replaces 0001, 0002, 0003, 0004, 0007 and 0009. Numbers 0012 to 0014 are on the unmerged `team-tools` branch; its Goal, Verified and Assumptions sections were brought over.

## Consequences
Far less code, and the same rule for every agent. A git hook can now stop a commit, which it never did before. Agents can bypass it with `--no-verify`, and a fresh clone has no hook until an agent runs `handoff.sh install`. Repos keep their old skill until the user presses Update varvar; the hook's message is enough to follow the rule until then. The commit message is no longer extended by a hook.
