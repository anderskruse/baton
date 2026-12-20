---
status: accepted
date: 2026-12-16
author: claude-code
---

# Drop the MCP server; agents use the varvar skill and plain files

## Context

varvar had two ways for agents to keep notes: an MCP server (about 14 tools) and the varvar skill as a fallback. Everything the MCP tools do in one repo is plain files plus git and the Backlog.md CLI. The enforcement (asking for a handoff before git commit, blocking stop without one, drafting one at session end, putting handoffs and decisions into commits) comes from the Claude Code and git hooks, not from MCP. The MCP tool definitions cost context in every session and need setup per agent.

## Decision

Remove the MCP server. The varvar skill becomes the only way agents read and write handoffs, decisions and tasks. varvar is the skill, the Claude Code hooks, the git hooks, the CLI and the web UI. The web UI and hub stay as they are; they read the same files through src/node and src/shared.

Work: rewrite the skill as the primary path; change HUB_SNIPPET (the ## varvar section of AGENTS.md) and the SessionStart message to point at the skill; remove the MCP registration from setup and the `varvar mcp` command; delete src/mcp. Optional: CLI commands (e.g. `varvar search`, `varvar note`) for cross-repo search and brainstorm Inbox notes, which the skill can call.

## Consequences

Easier: no tool definitions in every session's context, no MCP setup or server process, one workflow instead of two, works with any agent that can edit files. Harder: cross-repo list and search need a CLI command or grep over the configured roots; handoff and decision formats are no longer guaranteed by the writers in src/shared, so the agent can drift from the template (the SessionStart hook or the web UI could validate and warn); brainstorm Inbox notes need a CLI command since hand-editing brainstorm.json is fragile.
