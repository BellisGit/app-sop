---
name: arsenal-loop-automation
description: Turn repeated repo or analysis work into guarded recurring automation with explicit outputs, schedules, and skip rules. Use when the user wants a looped inventory refresh, recurring verification, scheduled triage, or any repeated coding-agent task.
---

# Arsenal Loop Automation

Automate repeated work only after the manual workflow is clear.

## Workflow

1. Define the task precisely: what it should do, what it should produce, and what counts as success.
2. Add guardrails:
   - skip if prerequisites are missing
   - skip if the output already exists and is still fresh
   - avoid destructive actions unless explicitly requested
3. Decide where outputs live and keep the path stable.
4. Choose the lightest schedule that matches the need. Do not over-fire expensive jobs.
5. Make the automation open an inbox item or deliver a concrete result instead of silently running.

## Rules

- Keep schedule details out of the task prompt when the automation system stores them separately.
- Favor deterministic scripts for repeated inventory generation or report building.
- If the user did not explicitly ask for automation, do not force it.
