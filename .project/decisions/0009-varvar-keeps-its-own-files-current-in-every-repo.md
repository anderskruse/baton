---
status: superseded
superseded_by: "0015"
date: 2026-11-21
author: claude-code
---

# varvar keeps its own files current in every repo

## Context

init only created missing files, so repos set up earlier kept an outdated varvar skill and AGENTS.md section (e.g. terrein still said "never commit" and "Before you finish"). Fixing them meant copying files by hand in every repo, every time the skill changed.

## Decision

varvar owns the varvar skill and the `## varvar` section of AGENTS.md (heading to the next # or ## heading). refreshAgentFiles rewrites both when they differ from the current version, never touching the rest of AGENTS.md and never creating AGENTS.md. It runs in `varvar init` and in the Claude Code SessionStart hook. The pre-commit hook stages the skill, and stages AGENTS.md only when its sole change against HEAD is the refreshed section. The UI warns when the section is out of date and offers Update section.

## Consequences

Changing HUB_SNIPPET or SKILL_MD reaches every repo at its next session and lands in its next commit, with no manual step. Edits inside the varvar section are overwritten, so repo-specific rules belong in other sections. A deleted skill comes back at the next session.
