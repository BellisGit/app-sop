from __future__ import annotations

import json
import traceback
from pathlib import Path
from typing import Any

from arsenal_inventory import (
    build_inventory,
    recommend_clean_room_plugin,
    render_inventory_markdown,
    write_inventory_artifacts,
)


SERVER_NAME = "agentic-cli-arsenal"
SERVER_VERSION = "0.1.0"
DEFAULT_PROTOCOL_VERSION = "2025-03-26"


TOOLS = [
    {
        "name": "inventory_agentic_repo",
        "description": "Analyze a local repository and return a structured inventory of commands, tools, services, plugins, skills, and architecture signals.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "repo_path": {
                    "type": "string",
                    "description": "Absolute or relative path to the local repository.",
                },
                "max_items": {
                    "type": "integer",
                    "description": "Maximum number of entries to keep per section.",
                    "default": 40,
                },
                "markdown": {
                    "type": "boolean",
                    "description": "When true, include a Markdown summary in the text response.",
                    "default": True,
                },
            },
            "required": ["repo_path"],
            "additionalProperties": False,
        },
    },
    {
        "name": "recommend_clean_room_plugin",
        "description": "Generate a clean-room plugin blueprint from a local reference repository without copying source code.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "repo_path": {
                    "type": "string",
                    "description": "Absolute or relative path to the local repository.",
                },
                "max_items": {
                    "type": "integer",
                    "description": "Maximum number of inventory entries to consider.",
                    "default": 40,
                },
            },
            "required": ["repo_path"],
            "additionalProperties": False,
        },
    },
    {
        "name": "write_inventory_artifacts",
        "description": "Write JSON and Markdown inventory artifacts for a local repository to disk.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "repo_path": {
                    "type": "string",
                    "description": "Absolute or relative path to the local repository.",
                },
                "json_out": {
                    "type": "string",
                    "description": "Output path for the JSON inventory file.",
                },
                "md_out": {
                    "type": "string",
                    "description": "Output path for the Markdown inventory file.",
                },
                "max_items": {
                    "type": "integer",
                    "description": "Maximum number of entries to keep per section.",
                    "default": 40,
                },
            },
            "required": ["repo_path"],
            "additionalProperties": False,
        },
    },
]


def main() -> None:
    while True:
        message = read_message()
        if message is None:
            break
        handle_message(message)


def handle_message(message: dict[str, Any]) -> None:
    method = message.get("method")
    request_id = message.get("id")

    if method in {"notifications/initialized", "initialized"}:
        return

    if method == "ping":
        send_response(request_id, {})
        return

    if method == "initialize":
        params = message.get("params", {})
        protocol_version = params.get("protocolVersion", DEFAULT_PROTOCOL_VERSION)
        send_response(
            request_id,
            {
                "protocolVersion": protocol_version,
                "capabilities": {"tools": {"listChanged": False}},
                "serverInfo": {
                    "name": SERVER_NAME,
                    "version": SERVER_VERSION,
                },
            },
        )
        return

    if method == "tools/list":
        send_response(request_id, {"tools": TOOLS})
        return

    if method == "tools/call":
        params = message.get("params", {})
        tool_name = params.get("name")
        arguments = params.get("arguments", {}) or {}
        try:
            result = call_tool(tool_name, arguments)
            send_response(request_id, result)
        except Exception as exc:  # pragma: no cover - defensive transport guard
            details = "".join(traceback.format_exception_only(type(exc), exc)).strip()
            send_response(
                request_id,
                {
                    "content": [{"type": "text", "text": details}],
                    "isError": True,
                },
            )
        return

    send_error(request_id, -32601, f"Method not found: {method}")


def call_tool(tool_name: str, arguments: dict[str, Any]) -> dict[str, Any]:
    repo_path = arguments.get("repo_path")
    max_items = int(arguments.get("max_items", 40))

    if tool_name == "inventory_agentic_repo":
        inventory = build_inventory(repo_path, max_items=max_items)
        if arguments.get("markdown", True):
            text = render_inventory_markdown(inventory)
        else:
            text = json.dumps(inventory, indent=2, ensure_ascii=False)
        return {
            "content": [{"type": "text", "text": text}],
            "structuredContent": inventory,
        }

    if tool_name == "recommend_clean_room_plugin":
        inventory = build_inventory(repo_path, max_items=max_items)
        blueprint = recommend_clean_room_plugin(repo_path, inventory=inventory)
        return {
            "content": [
                {
                    "type": "text",
                    "text": json.dumps(blueprint, indent=2, ensure_ascii=False),
                }
            ],
            "structuredContent": blueprint,
        }

    if tool_name == "write_inventory_artifacts":
        result = write_inventory_artifacts(
            repo_path,
            json_out=arguments.get("json_out"),
            md_out=arguments.get("md_out"),
            max_items=max_items,
        )
        text = json.dumps(result, indent=2, ensure_ascii=False)
        return {
            "content": [{"type": "text", "text": text}],
            "structuredContent": result,
        }

    raise ValueError(f"Unknown tool: {tool_name}")


def read_message() -> dict[str, Any] | None:
    headers: dict[str, str] = {}

    while True:
        line = _readline()
        if line is None:
            return None
        if line in {b"\r\n", b"\n", b""}:
            break
        key, _, value = line.decode("utf-8").partition(":")
        headers[key.strip().lower()] = value.strip()

    content_length = int(headers.get("content-length", "0"))
    if content_length <= 0:
        return None

    body = _read(content_length)
    if body is None:
        return None
    return json.loads(body.decode("utf-8"))


def send_response(request_id: Any, result: dict[str, Any]) -> None:
    send_message({"jsonrpc": "2.0", "id": request_id, "result": result})


def send_error(request_id: Any, code: int, message: str) -> None:
    send_message(
        {
            "jsonrpc": "2.0",
            "id": request_id,
            "error": {"code": code, "message": message},
        }
    )


def send_message(payload: dict[str, Any]) -> None:
    data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    header = f"Content-Length: {len(data)}\r\n\r\n".encode("ascii")
    import sys

    sys.stdout.buffer.write(header)
    sys.stdout.buffer.write(data)
    sys.stdout.buffer.flush()


def _readline() -> bytes | None:
    import sys

    line = sys.stdin.buffer.readline()
    return line if line else None


def _read(length: int) -> bytes | None:
    import sys

    data = sys.stdin.buffer.read(length)
    return data if data else None


if __name__ == "__main__":
    main()
