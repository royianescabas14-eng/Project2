#!/usr/bin/env python3
"""Download the T8 weapon icons and build data/weapons.js.

Run from the project root:
    python scripts/fetch_assets.py
"""
from __future__ import annotations

import json
import os
import re
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "weapons_t8.json"
ICON_DIR = ROOT / "assets" / "weapons"
DATA_DIR = ROOT / "data"
RENDER = "https://render.albiononline.com/v1/item/{identifier}@0.png?quality=0&size=160&locale=en"


def safe_name(identifier: str) -> str:
    return re.sub(r"[^A-Za-z0-9_.-]", "_", identifier)


def download(item: dict) -> dict:
    identifier = item["identifier"]
    icon_name = safe_name(identifier) + ".png"
    icon_path = ICON_DIR / icon_name
    if not icon_path.exists() or icon_path.stat().st_size < 500:
        url = RENDER.format(identifier=identifier)
        request = urllib.request.Request(url, headers={"User-Agent": "AlbionZergBoard/1.0"})
        with urllib.request.urlopen(request, timeout=60) as response:
            icon_path.write_bytes(response.read())
    item = dict(item)
    item["icon"] = "assets/weapons/" + icon_name
    name = item.get("name", "")
    item["shortName"] = name[len("Elder's "):] if name.startswith("Elder's ") else name
    return item


def main() -> None:
    if not SOURCE.exists():
        raise SystemExit(f"Missing {SOURCE}. Fetch https://api.openalbion.com/api/v3/weapons?tier=8 first.")
    items = json.loads(SOURCE.read_text(encoding="utf-8"))
    ICON_DIR.mkdir(parents=True, exist_ok=True)
    DATA_DIR.mkdir(parents=True, exist_ok=True)

    done: list[dict] = []
    with ThreadPoolExecutor(max_workers=8) as pool:
        futures = {pool.submit(download, item): item for item in items}
        for future in as_completed(futures):
            item = future.result()
            done.append(item)
            print(f"icon {len(done):3d}/{len(items)}  {item['identifier']}")

    done.sort(key=lambda x: (
        (x.get("category") or {}).get("id", 99),
        (x.get("subcategory") or {}).get("id", 999),
        x.get("name", ""),
    ))
    out = DATA_DIR / "weapons.js"
    out.write_text(
        "/* Generated from the OpenAlbion weapon dataset (ao-bin-dumps). */\n"
        "window.ALBION_WEAPONS = "
        + json.dumps(done, ensure_ascii=False, indent=2)
        + ";\n",
        encoding="utf-8",
    )
    print(f"\nWrote {out} with {len(done)} weapon lines.")


if __name__ == "__main__":
    main()
