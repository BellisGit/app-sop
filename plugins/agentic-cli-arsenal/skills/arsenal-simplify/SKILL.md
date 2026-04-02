---
name: arsenal-simplify
description: Review recent code changes for duplication, weak abstractions, unnecessary work, and missed reuse opportunities, then clean them up. Use after landing a feature, before a commit, or when the user wants a pragmatic code-quality pass.
---

# Arsenal Simplify

This skill is for cleanup with a bias toward leverage, not style churn.

## Review Axes

- Reuse: replace hand-rolled logic with existing utilities when the fit is real.
- Quality: remove copy-paste, leaky abstractions, stringly-typed glue, and redundant state.
- Efficiency: cut repeated work, missed parallelism, noisy polling updates, and broad operations on hot paths.

## Workflow

1. Start from the actual diff. If there is no diff, inspect the most recently touched files relevant to the request.
2. Review reuse, quality, and efficiency separately so issues do not blur together.
3. Fix concrete issues directly. Skip theoretical refactors that do not improve the current code path.
4. Keep comments only when they explain a non-obvious constraint or why a workaround exists.
5. Re-run the smallest useful verification after cleanup.

## Constraints

- Preserve user intent and behavior.
- Do not widen scope into unrelated cleanup.
- If delegation is available and explicitly allowed, parallelize the three review axes. Otherwise do the pass locally.
