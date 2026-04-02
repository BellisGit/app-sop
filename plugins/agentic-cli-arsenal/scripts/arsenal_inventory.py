from __future__ import annotations

import json
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Any


SKILL_FILE_SKIP = {
    "index.ts",
    "claudeApiContent.ts",
    "verifyContent.ts",
    "bundledSkills.ts",
    "loadSkillsDir.ts",
    "mcpSkillBuilders.ts",
}
MODULE_FILE_SKIP = {
    "index",
    "constants",
    "types",
    "content",
}
PATTERN_HINTS = {
    "assistant": "Assistant orchestration layer separated from tools and UI",
    "bridge": "IDE or remote bridge transport for external clients",
    "commands": "User-facing command surface distinct from tool implementations",
    "components": "Terminal or UI component library kept separate from business logic",
    "coordinator": "Parallel or multi-agent coordination entrypoint",
    "entrypoints": "Startup sequencing and boot-time orchestration",
    "hooks": "Lifecycle interception or permission gating hooks",
    "keybindings": "User input bindings isolated from command logic",
    "memdir": "Persistent memory extraction or session storage",
    "plugins": "Plugin registry and toggleable extension boundaries",
    "query": "Dedicated LLM query or reasoning pipeline",
    "remote": "Remote handoff, remote sessions, or trigger support",
    "schemas": "Schema-first validation for config or protocol payloads",
    "server": "Daemon or server mode separate from interactive CLI",
    "services": "External integrations isolated behind a service layer",
    "skills": "Bundled skills or reusable workflow modules",
    "state": "State management isolated from rendering or command parsing",
    "tasks": "Task graph or work item management separated from chat flow",
    "tools": "Permission-gated tool implementations as first-class modules",
    "upstreamproxy": "Proxy or traffic indirection for upstream model access",
    "voice": "Voice or multimodal input surface",
}
IGNORED_DIR_NAMES = {
    ".git",
    ".hg",
    ".svn",
    "__pycache__",
    ".pytest_cache",
    ".mypy_cache",
    ".ruff_cache",
    ".next",
    ".nuxt",
    ".turbo",
    ".cache",
    "node_modules",
    "dist",
    "build",
    "out",
    "coverage",
    "vendor",
    "venv",
    ".venv",
}
IGNORED_FILE_SUFFIXES = {
    ".pyc",
    ".pyo",
}


def build_inventory(repo_path: str | Path, max_items: int = 40) -> dict[str, Any]:
    repo_root = Path(repo_path).expanduser().resolve()
    source_root = repo_root / "src" if (repo_root / "src").is_dir() else repo_root

    top_level_areas = _collect_top_level_areas(source_root)
    commands = _collect_modules(source_root / "commands")
    tools = _collect_modules(source_root / "tools")
    services = _collect_modules(source_root / "services", recursive=False)
    plugins = _collect_modules(source_root / "plugins")
    bundled_skills = _collect_bundled_skills(source_root / "skills" / "bundled")

    total_files = _count_files(source_root)
    total_areas = len(top_level_areas)
    pattern_signals = _derive_pattern_signals(top_level_areas)

    inventory: dict[str, Any] = {
        "repoRoot": str(repo_root),
        "sourceRoot": str(source_root),
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "overview": {
            "totalFiles": total_files,
            "topLevelAreaCount": total_areas,
            "commandCount": len(commands),
            "toolCount": len(tools),
            "serviceCount": len(services),
            "pluginModuleCount": len(plugins),
            "bundledSkillCount": len(bundled_skills),
        },
        "topLevelAreas": top_level_areas[:max_items],
        "commands": commands[:max_items],
        "tools": tools[:max_items],
        "services": services[:max_items],
        "pluginModules": plugins[:max_items],
        "bundledSkills": bundled_skills[:max_items],
        "patternSignals": pattern_signals[:max_items],
    }
    return inventory


def recommend_clean_room_plugin(
    repo_path: str | Path,
    inventory: dict[str, Any] | None = None,
) -> dict[str, Any]:
    inventory = inventory or build_inventory(repo_path)
    bundled_skill_names = {
        item["name"]
        for item in inventory.get("bundledSkills", [])
        if isinstance(item, dict) and item.get("name")
    }
    top_level_names = {
        item["name"]
        for item in inventory.get("topLevelAreas", [])
        if isinstance(item, dict) and item.get("name")
    }

    recommended_skills = [
        {
            "name": "repo-arsenal-inventory",
            "purpose": "Generate a structured map of commands, tools, services, skills, and hotspots before deep reading.",
        },
        {
            "name": "clean-room-plugin-blueprint",
            "purpose": "Turn a reference repository into plugin components without copying source or prompt text verbatim.",
        },
    ]

    if "verify" in bundled_skill_names or "tools" in top_level_names:
        recommended_skills.append(
            {
                "name": "arsenal-verify",
                "purpose": "Run targeted verification tied to the actual change or claim under review.",
            }
        )
    if "simplify" in bundled_skill_names or "components" in top_level_names:
        recommended_skills.append(
            {
                "name": "arsenal-simplify",
                "purpose": "Review recent changes for duplication, poor abstractions, and avoidable hot-path work.",
            }
        )
    if "skillify" in bundled_skill_names or "skills" in top_level_names:
        recommended_skills.append(
            {
                "name": "arsenal-skill-factory",
                "purpose": "Capture a successful workflow as a reusable skill with triggers, inputs, and success criteria.",
            }
        )
    if "stuck" in bundled_skill_names or "server" in top_level_names:
        recommended_skills.append(
            {
                "name": "arsenal-session-debug",
                "purpose": "Diagnose stuck or slow local coding-agent sessions without taking destructive action.",
            }
        )
    if "updateConfig" in bundled_skill_names or "keybindings" in top_level_names:
        recommended_skills.append(
            {
                "name": "arsenal-config-audit",
                "purpose": "Audit config, keybindings, plugin manifests, and MCP settings for consistency and safe defaults.",
            }
        )
    if "loop" in bundled_skill_names or "tasks" in top_level_names:
        recommended_skills.append(
            {
                "name": "arsenal-loop-automation",
                "purpose": "Turn repeated work into guarded recurring automation with explicit outputs and skip rules.",
            }
        )

    return {
        "pluginNameSuggestion": "agentic-cli-arsenal",
        "sourceRepo": inventory["repoRoot"],
        "cleanRoomRules": [
            "Do not vendor proprietary or leaked source code, prompts, or private assets into the plugin.",
            "Prefer derived metadata, architecture maps, original skill instructions, and local analyzers.",
            "Keep source-material analysis separate from plugin implementation artifacts.",
            "Record provenance for generated inventory files so future users know which local snapshot they came from.",
        ],
        "recommendedSkills": recommended_skills,
        "recommendedScripts": [
            {
                "name": "build_reference_inventory.py",
                "purpose": "Export JSON and Markdown inventories from a local reference repository.",
            },
            {
                "name": "arsenal_mcp_server.py",
                "purpose": "Expose repo-inventory and plugin-blueprint helpers through a local MCP server.",
            },
        ],
        "recommendedAssets": [
            "A generated inventory snapshot in JSON and Markdown",
            "A provenance note explaining the reference source and clean-room boundary",
            "Simple icon assets so the plugin renders cleanly in the UI",
        ],
        "recommendedMcpTools": [
            "inventory_agentic_repo",
            "recommend_clean_room_plugin",
            "write_inventory_artifacts",
        ],
    }


def render_inventory_markdown(inventory: dict[str, Any]) -> str:
    overview = inventory["overview"]
    lines = [
        f"# Repository Inventory: {Path(inventory['repoRoot']).name}",
        "",
        "## Overview",
        f"- Repo root: `{inventory['repoRoot']}`",
        f"- Source root: `{inventory['sourceRoot']}`",
        f"- Generated at: `{inventory['generatedAt']}`",
        f"- Files scanned: `{overview['totalFiles']}`",
        f"- Top-level areas: `{overview['topLevelAreaCount']}`",
        f"- Commands: `{overview['commandCount']}`",
        f"- Tools: `{overview['toolCount']}`",
        f"- Services: `{overview['serviceCount']}`",
        f"- Bundled skills: `{overview['bundledSkillCount']}`",
        "",
        "## Top-Level Areas",
    ]
    lines.extend(
        f"- `{item['name']}`: {item['fileCount']} files"
        for item in inventory.get("topLevelAreas", [])
    )

    lines.extend(["", "## Commands"])
    lines.extend(f"- `{name}`" for name in inventory.get("commands", []))

    lines.extend(["", "## Tools"])
    lines.extend(f"- `{name}`" for name in inventory.get("tools", []))

    lines.extend(["", "## Services"])
    lines.extend(f"- `{name}`" for name in inventory.get("services", []))

    lines.extend(["", "## Plugin Modules"])
    lines.extend(f"- `{name}`" for name in inventory.get("pluginModules", []))

    lines.extend(["", "## Bundled Skills"])
    for item in inventory.get("bundledSkills", []):
        description = item.get("description") or "No literal description parsed."
        suffix = f" [{item['featureGate']}]" if item.get("featureGate") else ""
        lines.append(f"- `{item['name']}`: {description}{suffix}")

    lines.extend(["", "## Derived Pattern Signals"])
    lines.extend(f"- {item}" for item in inventory.get("patternSignals", []))
    lines.append("")
    return "\n".join(lines)


def write_inventory_artifacts(
    repo_path: str | Path,
    json_out: str | Path | None = None,
    md_out: str | Path | None = None,
    max_items: int = 40,
) -> dict[str, Any]:
    inventory = build_inventory(repo_path, max_items=max_items)
    written: dict[str, Any] = {"inventory": inventory, "written": {}}

    if json_out:
        json_path = Path(json_out).expanduser().resolve()
        json_path.parent.mkdir(parents=True, exist_ok=True)
        json_path.write_text(
            json.dumps(inventory, indent=2, ensure_ascii=False) + "\n",
            encoding="utf-8",
        )
        written["written"]["json"] = str(json_path)

    if md_out:
        md_path = Path(md_out).expanduser().resolve()
        md_path.parent.mkdir(parents=True, exist_ok=True)
        md_path.write_text(render_inventory_markdown(inventory), encoding="utf-8")
        written["written"]["markdown"] = str(md_path)

    return written


def _collect_top_level_areas(source_root: Path) -> list[dict[str, Any]]:
    if not source_root.is_dir():
        return []

    areas: list[dict[str, Any]] = []
    for child in source_root.iterdir():
        if not child.is_dir():
            continue
        if child.name in IGNORED_DIR_NAMES:
            continue
        areas.append(
            {
                "name": child.name,
                "fileCount": _count_files(child),
            }
        )
    return sorted(areas, key=lambda item: (-item["fileCount"], item["name"]))


def _collect_modules(root: Path, recursive: bool = True) -> list[str]:
    if not root.is_dir():
        return []
    if root.name in IGNORED_DIR_NAMES:
        return []

    pattern = "**/*" if recursive else "*"
    items: list[str] = []
    for path in root.glob(pattern):
        if path.is_dir():
            continue
        if any(part in IGNORED_DIR_NAMES for part in path.parts):
            continue
        if path.suffix.lower() not in {".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"}:
            continue
        if path.name.endswith((".test.ts", ".spec.ts", ".test.js", ".spec.js")):
            continue

        module_name = _module_name(path, root)
        if not module_name:
            continue
        items.append(module_name)

    return sorted(set(items))


def _collect_bundled_skills(root: Path) -> list[dict[str, Any]]:
    if not root.is_dir():
        return []
    if any(part in IGNORED_DIR_NAMES for part in root.parts):
        return []

    skills: list[dict[str, Any]] = []
    for path in sorted(root.glob("*.ts")):
        if path.name in SKILL_FILE_SKIP:
            continue
        text = path.read_text(encoding="utf-8", errors="ignore")
        name = _extract_named_field(text, "name") or path.stem
        description = _extract_description(text)
        feature_gate = _extract_feature_gate(text)
        skills.append(
            {
                "name": name,
                "sourceFile": str(path),
                "description": description,
                "featureGate": feature_gate,
            }
        )
    return skills


def _extract_named_field(text: str, field_name: str) -> str | None:
    match = re.search(rf"{field_name}\s*:\s*['\"]([^'\"]+)['\"]", text)
    if match:
        return match.group(1).strip()
    return None


def _extract_description(text: str) -> str:
    literal_match = re.search(r"description\s*:\s*['\"]([^'\"]+)['\"]", text)
    if literal_match:
        return literal_match.group(1).strip()

    ref_match = re.search(r"description\s*:\s*([A-Z_][A-Z0-9_]*)", text)
    if ref_match:
        const_name = ref_match.group(1)
        const_block = re.search(
            rf"const\s+{re.escape(const_name)}\s*=\s*(.*?)(?:\n\n|\nexport\s+function|\nregisterBundledSkill)",
            text,
            re.DOTALL,
        )
        if const_block:
            string_match = re.search(r"['\"]([^'\"]{8,})['\"]", const_block.group(1))
            if string_match:
                return string_match.group(1).strip()

    return ""


def _extract_feature_gate(text: str) -> str:
    env_match = re.search(r"process\.env\.([A-Z0-9_]+)", text)
    if env_match:
        return f"env:{env_match.group(1)}"

    feature_match = re.search(r"feature\('([^']+)'\)", text)
    if feature_match:
        return f"feature:{feature_match.group(1)}"

    return ""


def _derive_pattern_signals(top_level_areas: list[dict[str, Any]]) -> list[str]:
    names = [item["name"] for item in top_level_areas]
    signals = [PATTERN_HINTS[name] for name in names if name in PATTERN_HINTS]
    return signals


def _module_name(path: Path, root: Path) -> str:
    relative = path.relative_to(root)
    parts = list(relative.parts)
    stem = path.stem

    if stem in MODULE_FILE_SKIP:
        if len(parts) == 1:
            return ""
        parts = parts[:-1]
    else:
        parts[-1] = stem

    return "/".join(parts)


def _count_files(root: Path) -> int:
    total = 0
    for path in root.rglob("*"):
        if not path.is_file():
            continue
        if any(part in IGNORED_DIR_NAMES for part in path.parts):
            continue
        if path.suffix.lower() in IGNORED_FILE_SUFFIXES:
            continue
        total += 1
    return total
