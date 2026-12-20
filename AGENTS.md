# varvar

A local web app that shows every git repo's state in one place, plus the skill, hooks and CLI that let coding agents keep each repo's handoffs, decisions and tasks as plain files. The spec is the source of truth for scope; the README describes what is built.

## Working here
- Node 20.19+ and TypeScript, ES modules. `npm install`, then `npm test`, `npm run typecheck`, `npm run build`.
- `npm run dev` runs the hub API (tsx watch, :4319, or the next free port if a `varvar` hub already holds it) and the Vite dev server together.
- `src/shared/` must stay browser-safe (no Node imports): the web UI and a future GitHub mode parse files with it.
- All file formats live in `src/shared/` (handoff, decision, backlog, brainstorm, projectMeta). Change a format there and add a test in `test/formats.test.ts`. The varvar skill (`src/shared/skill.ts`) teaches agents the handoff and decision formats by example; update it too.
- Every write goes through `src/node/writes.ts`, which enforces the allowed folders. Agent-facing writes (hooks, `varvar note`) may only touch `.project/` and `backlog/`.
- Tasks must stay readable by Backlog.md's own CLI. Check with `npx backlog.md task list --plain` after changing `src/shared/backlog.ts`.
- Never add code that commits on its own, pushes, or merges. Only the "Commit project notes" button commits, and only note files. The varvar git hooks (`src/hooks/git.ts`) may add `.project/` and `backlog/` changes, the varvar skill, a refreshed varvar section of `AGENTS.md`, and the handoff and decisions as text, to a commit someone else makes; they must never block a commit.
- varvar owns the skill and the `## varvar` section of `AGENTS.md` (`HUB_SNIPPET`); `refreshAgentFiles` rewrites them in every repo at session start, so change them in `src/shared/` and nowhere else.
- Tests create throwaway git repos in the OS temp dir; set `VARVAR_HOME` to keep tests away from `~/.varvar`.

## varvar
- At the start, read the newest handoff in .project/handoffs/ and what changed since its commit.
- Before you commit or finish, write a new handoff (done, next, open questions, gotchas) and record lasting choices as decisions in .project/decisions/, not only in chat. The varvar git hooks put both into the commit.
- Work items go in backlog/ (npx backlog.md task create), new ideas in the brainstorm Inbox (varvar note).
- The varvar skill in .claude/skills/varvar/SKILL.md has the file formats and commands.
