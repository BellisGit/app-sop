from __future__ import annotations

import argparse
import json
from pathlib import Path

from arsenal_inventory import (
    build_inventory,
    render_inventory_markdown,
    write_inventory_artifacts,
)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Build JSON and Markdown inventories for a local reference repository."
    )
    parser.add_argument("repo_path", help="Path to the local repository to analyze.")
    parser.add_argument(
        "--json-out",
        help="Write JSON inventory to this path.",
    )
    parser.add_argument(
        "--md-out",
        help="Write Markdown inventory to this path.",
    )
    parser.add_argument(
        "--max-items",
        type=int,
        default=40,
        help="Maximum number of entries to keep per section.",
    )
    parser.add_argument(
        "--print-json",
        action="store_true",
        help="Print the JSON inventory to stdout.",
    )
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    if args.json_out or args.md_out:
        result = write_inventory_artifacts(
            args.repo_path,
            json_out=args.json_out,
            md_out=args.md_out,
            max_items=args.max_items,
        )
        inventory = result["inventory"]
    else:
        inventory = build_inventory(args.repo_path, max_items=args.max_items)

    if args.print_json:
        print(json.dumps(inventory, indent=2, ensure_ascii=False))
        return

    if not args.md_out:
        print(render_inventory_markdown(inventory))

    if args.json_out:
        print(f"Wrote JSON inventory: {Path(args.json_out).expanduser().resolve()}")
    if args.md_out:
        print(f"Wrote Markdown inventory: {Path(args.md_out).expanduser().resolve()}")


if __name__ == "__main__":
    main()
