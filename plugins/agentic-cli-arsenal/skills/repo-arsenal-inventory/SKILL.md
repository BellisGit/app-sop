---
name: repo-arsenal-inventory
description: Analyze agentic CLI, assistant, or coding-agent repositories and turn them into a structured capability inventory. Use when the user wants a map of commands, tools, services, plugins, skills, or architecture seams before designing a plugin, migration, or deep technical summary.
---

# Repo Arsenal Inventory

Use the bundled analyzer before freehand reading. The goal is to replace vague browsing with a reproducible inventory and a small set of high-signal follow-up reads.

## Bundled Resources

- `scripts/build_reference_inventory.py`: CLI entrypoint that writes JSON and Markdown inventories.
- `scripts/arsenal_mcp_server.py`: Local MCP wrapper around the same analyzer.
- `assets/reference/`: Derived inventory artifacts and provenance notes.
- `assets/reference/claude-code-snapshot-inventory.md`: Example Markdown inventory generated from the user-provided reference snapshot.

## Workflow

1. Identify the local repo root. Prefer a full local clone over piecemeal web reading.
2. Run the bundled analyzer from the plugin root or call the MCP tool:

```bash
python scripts/build_reference_inventory.py <repo-path> --json-out <json-path> --md-out <md-path>
```

3. Read the generated Markdown first. Use the JSON only when you need exact counts, names, or machine-readable follow-up.
4. Validate the output against a few real directories so the inventory is grounded in the filesystem.
5. Read only the highest-signal areas next: usually `tools`, `commands`, `services`, `plugins`, `skills`, or the largest top-level folders.

## Output Expectations

- Produce one concise overview: scope, file counts, major subsystems, and notable hotspots.
- Separate raw inventory from interpretation. Do not mix file listings with design recommendations.
- Record provenance when the inventory came from a third-party or research snapshot.
