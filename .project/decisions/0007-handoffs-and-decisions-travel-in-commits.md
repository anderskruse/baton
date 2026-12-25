---
status: superseded
superseded_by: "0015"
date: 2026-11-20
author: claude-code
---

# Handoffs and decisions travel in commits

## Context

The user doesn't want to write handoffs or commit notes as a separate step, and wants the handoff and the decisions made to show up in the commit message. Handoffs written by agents sat untracked until someone pressed "Commit project notes", and a commit message said nothing about why the work was done. AGENTS.md forbids code that commits on its own.

## Decision

varvar installs two git hooks that make notes part of normal commits, without ever creating a commit itself. pre-commit stages pending .project/ and backlog/ changes (skipped for `git commit <paths>`, which uses a next-index temp index). commit-msg adds the staged handoffs (non-empty sections) and new or changed decisions to the message, before any existing trailer block, with Varvar-Handoff and Varvar-Decision trailers that also make it idempotent. Hooks never block a commit, never overwrite foreign hooks, skip core.hooksPath repos, and are installed by `varvar init`, the UI's Initialise and the Claude Code SessionStart hook; `varvar setup git --remove` opts a repo out (git config varvar.hooks false). A Claude Code PreToolUse hook asks the agent, once per HEAD, to write the handoff and log decisions before `git commit`, so they land in that commit rather than the next. The work commit that carries a handoff doesn't count as "commits since handoff".

## Consequences

Handoffs and decisions are in git history next to the code they describe, with no extra step and no separate notes commits. Agents may now be asked for a handoff per commit, not only per session. A stale pending handoff from an earlier session rides along with the next commit (it is labelled with its date). Repos using husky need two lines added to their own hooks. The hook scripts hard-code the node path; if it moves (e.g. a Homebrew upgrade) they silently do nothing until `varvar setup git` is re-run. "Commit project notes" stays for note-only changes and uses the same message format.
