---
status: accepted
date: 2026-11-20
author: claude-code
---

# Decisions agents log are accepted

## Context

The user doesn't want to review every decision an agent logs. Proposed decisions piled up (0001–0007) waiting for a review that wasn't happening, and the commit message now shows each decision with its status.

## Decision

log_decision writes status "accepted" by default. An agent passes status "proposed" only for a choice the user should make. The varvar skill's example uses accepted and says the same. Decisions logged in the UI (and promoted from the canvas) still start as proposed, and the user can change any status in the Decisions tab.

## Consequences

No review queue for routine choices; the record is in git and the commit message, and a wrong decision is fixed by superseding or rejecting it. Agents must use "proposed" when they need the user's call, otherwise their guess becomes the record.
