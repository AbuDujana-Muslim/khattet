#!/usr/bin/env python3
"""Writes static/map-assets/index.json: every font/sprite file the service worker pre-caches."""
import json, pathlib
root = pathlib.Path(__file__).resolve().parent.parent / "static"
files = sorted("/" + p.relative_to(root).as_posix() for p in (root / "map-assets").rglob("*") if p.is_file() and p.name != "index.json" and p.suffix in {".pbf", ".json", ".png"})
files += sorted("/" + p.relative_to(root).as_posix() for p in (root / "styles").glob("*.json"))
(root / "map-assets" / "index.json").write_text(json.dumps(files, ensure_ascii=False, indent=0), encoding="utf-8")
print(len(files), "files")
