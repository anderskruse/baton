#!/bin/sh
# stafet git hook and handoff helper: an agent's commit must carry this session's handoff.
#   sh handoff.sh new       create this session's handoff, or refresh its date; prints the path
#   sh handoff.sh install   make this script the repo's git pre-commit hook
#   (no argument)           the check git runs before each commit; people are never blocked

# Agents mark the shell they run in. The most specific marker wins, as they can run each other.
agent='' session=''
if [ -n "$CODEX_THREAD_ID$CODEX_SANDBOX" ]; then agent=codex session=$CODEX_THREAD_ID
elif [ -n "$GEMINI_CLI" ]; then agent=gemini
elif [ -n "$OPENCODE" ]; then agent=opencode
elif [ -n "$CURSOR_AGENT" ]; then agent=cursor
elif [ -n "$CLAUDECODE" ]; then agent=claude-code session=$CLAUDE_CODE_SESSION_ID
elif [ -n "$AI_AGENT" ]; then agent=$(printf %s "$AI_AGENT" | tr -c 'a-zA-Z0-9\n' -)
fi

self=$(cd "$(dirname "$0")" && pwd)/$(basename "$0")
cd "$(git rev-parse --show-toplevel)" || exit 1
dir=.project/handoffs

new() {
  mkdir -p "$dir"
  now=$(date +%Y-%m-%dT%H:%M)
  branch=$(git branch --show-current)
  file=''
  [ -n "$session" ] && file=$(grep -ls "^session: $session\$" "$dir"/*.md | tail -1)
  if [ -n "$file" ]; then
    tmp=$(mktemp)
    awk -v d="$now" -v b="$branch" '
      /^---$/ { n++ }
      n == 1 && /^date:/ { $0 = "date: " d }
      n == 1 && /^branch:/ { $0 = "branch: " b }
      { print }' "$file" > "$tmp" && cat "$tmp" > "$file"
    rm -f "$tmp"
  else
    person=$(git config user.name)
    first=$(printf %s "${person%% *}" | tr 'A-Z' 'a-z' | tr -cd 'a-z0-9')
    base=$dir/$(date +%Y-%m-%d-%H%M)-${first:-someone}-${agent:-manual}
    file=$base.md i=2
    while [ -e "$file" ]; do file=$base-$i.md i=$((i + 1)); done
    cat > "$file" <<END
---
date: $now
agent: ${agent:-manual}
person: $person
branch: $branch
session: $session
task:
status: in-progress
---

## Goal

## Done

## Verified

## Assumptions

## Next

## Open questions

## Gotchas
END
  fi
  echo "$file"
}

install() {
  hook=$(git rev-parse --git-path hooks/pre-commit)
  if [ -n "$(git config core.hooksPath)" ] || { [ -f "$hook" ] && ! grep -qE '(stafet|baton|varvar) git hook' "$hook"; }; then
    echo "stafet: this repo has its own git hooks. Add this line to its pre-commit hook: sh .claude/skills/stafet/handoff.sh" >&2
    exit 1
  fi
  mkdir -p "$(dirname "$hook")"
  [ "$self" -ef "$hook" ] || cp "$self" "$hook"
  chmod +x "$hook"
  # stafet used to be called varvar, which also had a commit-msg hook.
  old=$(dirname "$hook")/commit-msg
  if [ -f "$old" ] && grep -q '# varvar git hook' "$old"; then rm "$old"; fi
}

stop() {
  cat >&2 <<END
stafet: commit stopped. $1

1. Run: sh "$self" new
   It prints this session's handoff file (the same file for the whole session).
2. Bring every section up to date. Write "- None" in an empty one. Set status to
   in-progress, blocked or done, and task to the task's id if there is one.
3. git add that file and commit again. Don't use --no-verify.
END
  exit 1
}

check() {
  [ -n "$agent" ] && [ -d .project ] || exit 0
  # Finishing a merge, rebase, cherry-pick or revert is not new work.
  for f in MERGE_HEAD CHERRY_PICK_HEAD REVERT_HEAD rebase-merge rebase-apply; do
    [ -e "$(git rev-parse --git-path $f)" ] && exit 0
  done
  work=$(git diff --cached --name-only -- . ':(exclude).project' ':(exclude)backlog' \
    ':(exclude)AGENTS.md' ':(exclude)CLAUDE.md' ':(exclude).claude/skills/stafet' ':(exclude).claude/skills/baton' ':(exclude).claude/skills/varvar')
  [ -n "$work" ] || exit 0

  file=''
  for f in $(git diff --cached --name-only --diff-filter=AMR -- "$dir"); do
    if [ -z "$session" ] || git show ":$f" | grep -q "^session: $session\$"; then file=$f; fi
  done
  [ -n "$file" ] || stop "It changes code but has no up-to-date handoff from this session."

  problems=$(git show ":$file" | awk '
    /^---$/ { n++; next }
    n == 1 && /^status: *(in-progress|blocked|done) *$/ { ok = 1 }
    /^## / { s = substr($0, 4); sub(/ +$/, "", s); next }
    NF { filled[s] = 1 }
    END {
      if (!ok) print "status"
      k = split("Goal,Done,Verified,Assumptions,Next,Open questions,Gotchas", want, ",")
      for (i = 1; i <= k; i++) if (!filled[want[i]]) print want[i]
    }' | paste -sd, -)
  [ -z "$problems" ] || stop "Missing or empty in $file: $problems"
}

case $1 in
  new) new ;;
  install) install ;;
  *) check ;;
esac
