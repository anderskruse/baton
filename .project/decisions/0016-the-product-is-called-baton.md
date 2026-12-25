---
status: superseded
superseded_by: "0017"
date: 2026-12-25
author: claude-code
---

# The product is called baton

## Context
"varvar" said nothing about what the tool does. After the simplification (0015) that is one thing: passing work from one session to the next.

## Decision
The name is baton, with the tagline "Where were we?". It is used for the command, the skill (`.claude/skills/baton/`), the `## baton` section in `AGENTS.md`, the web app, the package and the settings folder (`~/.baton`, `BATON_HOME`). This replaces 0006. Where 0015 says varvar, read baton.

## Consequences
Setup replaces varvar's skill, `AGENTS.md` section and git hooks in a repo. Notes in `.project/` and `backlog/` don't move. Older handoffs and decisions keep the old name. The repo's own folder is still called varvar until the user renames it.
