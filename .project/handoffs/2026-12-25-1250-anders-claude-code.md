---
date: 2026-12-25T13:41
agent: claude-code
person: Anders Kruse
branch: main
session: 3d2937f2-b5a9-4568-b4ac-7be705698f76
task:
status: in-progress
---

## Goal
- Simplify varvar to its core: a skill that writes systematic Markdown, and a web app. Handoffs written by one fixed rule, for any agent
- Rename varvar to stafet (briefly baton), tagline "Where were we?"
- New public GitHub repo for it, old varvar repo private, README aimed at teams

## Done
- Rebuilt on branch simplify from main. The CLI commands, Claude Code hooks, commit-msg hook, Brainstorm, History, Team, hosted modes and cache are gone (decision 0015)
- New .claude/skills/stafet/handoff.sh: creates one handoff per session and is the git pre-commit hook that stops an agent's commit without it
- New small server (src/) and web app (web/), new README and AGENTS.md
- Removed varvar's hooks from ~/.claude/settings.json; installed the new hook in terrein, Codescape, inpublic and this repo (their worktrees share it)
- Renamed to baton (0016), then to stafet because baton was crowded (0017): GitHub repo, command, skill, AGENTS.md section, web app, ~/.stafet. Setup replaces the files of both old names
- New GitHub repo anderskruse/stafet with simplify as main; anderskruse/varvar is private and kept as the remote varvar
- README rewritten for teams

## Verified
- 13 tests, typecheck and web build pass
- Overview, Handoffs, Tasks and Decisions looked at in headless Chrome with the real repos, wide and narrow
- The hook stopped this session's own staged work until this handoff existed
- Agent markers: Claude Code and OpenCode seen in their shells; CODEX_SANDBOX seen through codex sandbox, CODEX_THREAD_ID and GEMINI_CLI only found in their code. Cursor not tested
- Not tested: a full session in Codex, Gemini CLI or OpenCode that gets stopped and recovers; clicking the web app's buttons in a browser (setup and status changes are tested in code)
- Before going public: no secrets found in the history by pattern search; notes read through, they only name other projects and local paths

## Assumptions
- [ ] Creating tasks, editing AGENTS.md and writing handoffs in the web app are not missed, as agents do it. If wrong: add them back to the web app.

## Next
- Press Update stafet in terrein, Codescape and inpublic, so their agents get the new skill
- Try the team setup with a real teammate: pull, start an agent, check that it installs the hook
- Later: a Trello add-on that reads task, status and session from handoffs

## Open questions
- Which license? Without one, others may read the code but not reuse it
- Rename this folder from varvar to stafet?
- Close TASK-1 (GitHub mode) and TASK-2 (launch agents)? Both fall outside the simplified scope
- Keep or delete the unmerged team-tools branch?

## Gotchas
- This repo is public, so its handoffs and decisions are too
- Until Update stafet is pressed, repos keep the old varvar skill, which mentions varvar note, search and decision, which no longer exist
- The web app must be rebuilt (npm run build) after changes in web/; the server runs from source
- ~/.varvar still holds cache.db and sessions/ from the old version; nothing uses them
