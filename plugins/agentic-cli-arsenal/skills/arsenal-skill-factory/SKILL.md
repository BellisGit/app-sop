---
name: arsenal-skill-factory
description: Turn a successful repeatable workflow into a reusable Codex skill with clear triggers, inputs, steps, success criteria, and bundled resources. Use when a session or process keeps repeating and should become part of the plugin arsenal.
---

# Arsenal Skill Factory

Capture repeatable process, not just a prompt.

## What To Extract

- Trigger conditions: when should the skill fire automatically
- Inputs: arguments, files, IDs, or approvals the workflow needs
- Steps: the real sequence that produced the result
- Success criteria: what proves each step is done
- Resources: scripts, references, or assets worth bundling

## Workflow

1. Reconstruct the workflow from the conversation, commands, and corrections.
2. Identify where the user tightened scope or corrected assumptions. Those become rules.
3. Keep the SKILL.md concise and push deterministic logic into `scripts/` when the same code would otherwise be rewritten.
4. Write the skill for another agent to use cold. Avoid relying on hidden context from the creation session.
5. Validate the skill after writing it.

## Quality Bar

- The description must say both what the skill does and when to use it.
- The body should make the workflow executable, not aspirational.
- Every non-trivial step should have an outcome or success signal.
