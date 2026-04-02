---
name: arsenal-session-debug
description: Diagnose stuck, frozen, or unusually slow local coding-agent sessions by checking processes, child processes, resource usage, and logs. Use when another local session appears hung or the user wants a non-destructive triage pass.
---

# Arsenal Session Debug

This is diagnostics only.

## Workflow

1. Identify the suspect process or process family.
2. Gather process state, CPU, RSS, uptime, and child processes.
3. Look for common failure shapes:
   - sustained high CPU
   - stopped or zombie state
   - very high memory usage
   - a hung child process such as `git`, `node`, or a shell command
4. Inspect local debug logs if the session or request ID can be inferred.
5. Report the likely bottleneck and the evidence behind it.

## Rules

- Do not kill, signal, or restart processes unless the user explicitly asks.
- Separate observations from diagnosis.
- If nothing looks stuck, say so directly instead of forcing a theory.
