---
name: clean-room-plugin-blueprint
description: Design a Codex plugin from a reference repository without copying source code or prompt text verbatim. Use when the user wants to turn an external repo into skills, scripts, MCP tools, hooks, or assets while staying on the clean-room side of the line.
---

# Clean-Room Plugin Blueprint

This skill turns a reference repository into plugin architecture, not into a vendored source dump.

## Guardrails

- Do not copy proprietary, leaked, or license-unclear source into the plugin.
- Do not lift prompt text, private docs, or internal assets verbatim.
- Prefer derived metadata, architecture maps, file-name catalogs, original skills, and original scripts.
- Keep provenance explicit so future readers know what snapshot was analyzed.

## Workflow

1. Inventory the reference repo first with `repo-arsenal-inventory` or the bundled analyzer script.
2. Split findings into four buckets:
   - reusable architecture patterns
   - safe derived metadata
   - clean-room skills to author
   - local tooling to implement
3. Map the result into plugin components:
   - `skills/` for reusable workflows
   - `scripts/` for deterministic local analysis
   - `.mcp.json` plus a local server only when it adds real leverage
   - `assets/` for original icons and derived reports
4. Keep the plugin focused on operational leverage. Avoid mirroring every file or subsystem just because it exists.
5. Finish with an installable manifest, a marketplace entry if needed, and at least one verification step.

## Deliverables

- A plugin manifest with real paths and sane metadata.
- Original skill files that express the valuable workflows in your own words.
- Scripts or MCP tools that analyze local repos rather than bundling external code.
- A provenance note that names the reference source and the clean-room boundary.
