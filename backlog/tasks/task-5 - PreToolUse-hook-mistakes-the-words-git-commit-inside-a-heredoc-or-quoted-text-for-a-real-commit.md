---
id: TASK-5
title: >-
  PreToolUse hook mistakes the words git commit inside a heredoc or quoted text
  for a real commit
status: Done
assignee: []
created_date: '2026-12-16T13:21:46Z'
updated_date: '2026-12-18T10:02:08Z'
labels: []
dependencies: []
ordinal: 4000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
isGitCommit (src/hooks/claude.ts) matches 'git commit' anywhere after whitespace, so a Bash command whose heredoc or string contains that phrase (e.g. a script editing hook messages) is denied once per HEAD. Seen 2026-12-16 while editing the hook messages. Match only command positions: start of the command or after ; && || | ( and not inside quotes or heredoc bodies.
<!-- SECTION:DESCRIPTION:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Replaced the regex with a small shell tokenizer (src/hooks/shell.ts): splits a command into simple commands, follows quoting, skips heredoc bodies and comments, and looks inside bash -c. Also fixes git commit-tree matching. Tests in test/hooks.test.ts, including the command that tripped the hook.
<!-- SECTION:NOTES:END -->
