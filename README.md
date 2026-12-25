# stafet

**Where were we?**

*Stafet* is Danish for relay race: one runner hands over, the next one carries on.

Stafet is for teams that build software with coding agents. Agents forget everything between sessions, and your teammates never see what was said in yours. Stafet makes every agent leave the same short handoff with its code, so the next person or agent can pick up from there.

## What your team gets

- **Pick up each other's work.** Every handoff says what the goal was, what is done and what comes next.
- **Review with context.** It also says what the agent tested, what it didn't, and what it assumed without asking. A diff doesn't show that.
- **Remember why.** Lasting choices are kept as numbered decisions, next to the code.
- **Use any agent.** Claude Code, Codex, Gemini CLI, OpenCode and Cursor follow the same rule.
- **No new service.** Everything is Markdown in your repo. It is shared when you push and reviewed in your pull requests, on any git host.

## The rule

**Every commit an agent makes to your code contains an up-to-date handoff.**

Each session has one handoff. The first commit creates it and later commits update it. A git hook stops an agent's commit if the handoff is missing or incomplete, and tells the agent what to do. Commits made by people are never stopped.

A handoff looks like this:

```markdown
---
date: 2026-11-01T14:30
agent: claude-code
person: Ada Lovelace
branch: login
session: 8f3a2c
task: TASK-12
status: in-progress
---

## Goal
- Let customers log in with their email

## Done
- Login form and session cookie

## Verified
- Unit tests pass. Not tested: expired sessions

## Assumptions
- [ ] Emails are unique. If wrong: login can pick the wrong account.

## Next
- Add password reset

## Open questions
- How long should a session last?

## Gotchas
- None
```

## Set up your team

**One person** does this once. You need Node 22.18 or newer.

```sh
git clone https://github.com/anderskruse/stafet.git
cd stafet
npm install
npm run build
npm link      # adds the `stafet` command
stafet        # opens http://localhost:4319
```

1. List your code folders under `roots` in `~/.stafet/config.yaml`.
2. Open a repo in the web app and press **Set up stafet**. It adds the files below and commits nothing.
3. Commit those files and push.

**Everyone else** just pulls. The skill comes with the repo, and their agent installs the git hook when it starts work there. They only need to install stafet if they want the web app.

```
AGENTS.md                    a short section that points agents to the skill
CLAUDE.md                    points Claude Code to AGENTS.md
.claude/skills/stafet/       the skill, and the script that creates and checks handoffs
.project/handoffs/           one file per session
.project/decisions/          lasting choices, numbered
backlog/tasks/               tasks in Backlog.md format, if you use them
```

## The web app

`stafet` runs on your own computer and shows all your repos in one place: the next step, handoffs, tasks, decisions, unchecked assumptions, and commits made since the last handoff. It reads your local copies, so pull to see your teammates' latest work.

## Good to know

- An agent can still skip the hook with `git commit --no-verify`, and a fresh clone has no hook until an agent installs it.
- Handoffs are as visible as your code. In a public repo, everyone can read them.
- Other tools can build on the fields at the top of a handoff. For Trello, say, `task` could find the card and `status` could move it. No such add-on exists yet.

## Working on stafet

```sh
npm test
npm run typecheck
npm run dev      # web app with hot reload; run `stafet` next to it for the data
```
