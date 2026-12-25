# stafet

A skill that makes coding agents write systematic project notes, and a local web app that shows them for all repos. The README describes it.

## Working here
- Keep it small. Few files, few dependencies, no new commands. Prefer teaching the skill over adding code.
- `.claude/skills/stafet/` is the source of the skill; the web app copies it to other repos. `handoff.sh` is also the git hook, so it must stay plain POSIX sh and work without stafet or Node.
- The hook may stop an agent's commit, never a person's.
- `src/notes.ts` reads the file formats and has no Node imports, because the web app shares its types. If a format changes, change the skill, `handoff.sh` and the tests with it.
- Older handoffs lack some fields and sections. Keep reading them.
- The web app never commits, pushes, merges or fetches.
- Node runs the TypeScript directly, so there is no server build. `npm run build` builds the web app.
- Run `npm test` and `npm run typecheck` before committing.

## stafet
- Project notes are Markdown files: handoffs and decisions in .project/, tasks in backlog/. Read .claude/skills/stafet/SKILL.md for how to write them.
- At the start, run `sh .claude/skills/stafet/handoff.sh install` and read the newest handoff in .project/handoffs/.
- Every commit that changes code contains this session's handoff, up to date. A git hook checks it.
- Record lasting choices in .project/decisions/, not only in chat.
