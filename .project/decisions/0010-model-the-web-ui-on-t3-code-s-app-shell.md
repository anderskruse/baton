---
status: accepted
date: 2026-12-08
author: claude-code
---

# Model the web UI on T3 Code's app shell

## Context

The web UI had a top bar and a card grid. Moving between repos meant going back to the overview each time, and the look was generic. The user asked for a UI inspired by T3 Code (pingdotgg/t3code).

## Decision

Use a T3 Code-style shell: a persistent project sidebar, a slim header bar per page that holds the page's actions, and a ⌘K command palette. The styling uses zinc neutrals, one blue-violet accent and pure black in dark mode. It stays plain CSS with inline icons, with no Tailwind or component library, so the build and dependencies don't change.

## Consequences

Switching repos takes one click or ⌘K, and the sidebar dots show each repo's state at a glance. The project list now loads once in ProjectsProvider and is shared, so new views should use useProjects rather than fetch it again. Styling still lives in web/src/styles.css; a later move to Tailwind or shadcn would be a separate decision.
