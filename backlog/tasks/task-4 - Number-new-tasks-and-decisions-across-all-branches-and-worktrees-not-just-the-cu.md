---
id: TASK-4
title: Number new tasks and decisions across all branches and worktrees, not just the current checkout
status: To Do
assignee: []
reporter: claude-code
created_date: '2026-11-23T08:26:00Z'
labels:
  - bug
dependencies: []
priority: medium
ordinal: 4000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
add_task and log_decision pick the next id from the backlog and decisions folders of the current checkout only. With two sessions working in parallel in different git worktrees or branches of the same repo, both get the same next id.

Seen in terrein, 2026-11-21/22:
- add_task in the worktree ~/Code/terrein-pipeline (branch pipeline/firstagenda-and-core-tables) created "TASK-25", although main already had TASK-25..TASK-32. It had to be renumbered by hand to TASK-33 (file name, id and ordinal).
- Decision numbers collided three times between the two sessions (0011, 0014, 0016) and had to be renumbered. The sessions now announce "taking 00NN" / "taking TASK-NN" to each other by message as a workaround.

Possible fix: before numbering, scan every local branch and worktree (git for-each-ref plus `git ls-tree` for backlog/tasks and the decisions folder, or `git worktree list`) and the remote-tracking branches, and take max+1 over all of them. Or keep a small reservation file in the common git dir (.git/varvar-ids, shared by worktrees), so two sessions on one machine never get the same id. Also: get_tasks in a worktree should say that it only lists that checkout's tasks.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Two worktrees of one repo never get the same next task id or decision number
- [ ] #2 A test with two worktrees on different branches, each adding a task
<!-- AC:END -->

