---
status: accepted
date: 2026-12-25
author: claude-code
---

# The product is called stafet

## Context
At least six other projects for coding agents are called baton, and the npm name is taken. "where-were-we" is used by a very similar skill. stafet is free on npm, PyPI and Homebrew, and only one agent project on GitHub, without stars, uses it.

## Decision
The name is stafet, Danish for relay race. The tagline stays "Where were we?". It is used for the GitHub repo, command, skill (`.claude/skills/stafet/`), `## stafet` section in `AGENTS.md`, web app, package and settings folder (`~/.stafet`, `STAFET_HOME`). This replaces 0016.

## Consequences
Setup replaces the skill, section and hook of both earlier names, varvar and baton. GitHub forwards the old baton address. Older notes keep the old names.
