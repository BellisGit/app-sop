---
name: arsenal-config-audit
description: Audit or tune plugin manifests, MCP settings, app connectors, keybindings, hooks, and related agent configuration for consistency and safe defaults. Use when the user wants to debug plugin loading, configuration drift, or extension wiring.
---

# Arsenal Config Audit

Treat configuration as code: inspect it systematically and change it conservatively.

## Focus Areas

- `.codex-plugin/plugin.json`
- `.mcp.json`
- `.app.json`
- marketplace entries
- keybinding or hook config
- repo-local versus home-local installation paths

## Workflow

1. Read the active config files before proposing edits.
2. Validate path assumptions, command names, and relative-path behavior.
3. Check for mismatches between manifest metadata and files that actually exist.
4. Prefer minimal edits that make the plugin discoverable and runnable.
5. After changes, run the smallest useful validation command or loader check available.

## Rules

- Do not invent connectors, server URLs, or hooks that are not actually available.
- If a config field is optional and uncertain, omit it rather than guessing.
- Call out cross-platform path risks explicitly.
