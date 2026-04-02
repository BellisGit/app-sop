---
name: arsenal-verify
description: Verify that a code change or claimed behavior actually works by running focused checks, builds, or app flows. Use after implementation, before commit, or whenever the user asks to confirm behavior instead of just reasoning about it.
---

# Arsenal Verify

Run the narrowest meaningful verification that proves the change works.

## Workflow

1. Identify the behavior under test and the smallest command or flow that exercises it.
2. Prefer targeted checks over full-suite theater:
   - one failing test reproduced and fixed
   - one build command
   - one API endpoint call
   - one focused UI flow
3. If setup is unclear, inspect repo scripts and config before guessing commands.
4. Run the checks, capture the real outcome, and distinguish:
   - passed as expected
   - failed because of the change
   - blocked by environment or unrelated repo state
5. If the first check passes but leaves obvious blind spots, add one more targeted check instead of expanding blindly.

## Reporting Rules

- Include the exact command or flow used.
- State whether the result proves the intended behavior or only provides partial confidence.
- Call out blockers plainly when verification could not be completed.
