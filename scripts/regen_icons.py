from pathlib import Path
import json

root = Path(__file__).resolve().parents[1]
svg_path = root / "frontend" / "assets" / "icons" / "material-symbols-v2.svg"
out_path = root / "frontend" / "assets" / "icons" / "material-symbols-inline.js"

svg = svg_path.read_text(encoding="utf-8").replace("\r\n", "\n")
needed = ["settings", "visibility", "visibility_off", "save", "encrypted"]
missing = [n for n in needed if f'id="icon-{n}"' not in svg]
if missing:
    raise SystemExit(f"Missing icons in SVG: {missing}")

# Proper JS string escaping via JSON
payload = json.dumps(svg, ensure_ascii=False)
out_path.write_text(f"window.LOCAL_ICON_SPRITE = {payload};\n", encoding="utf-8")

# Verify round-trip parse of the symbols we care about
from xml.etree import ElementTree as ET

root_el = ET.fromstring(svg)
ids = {el.attrib.get("id") for el in root_el.iter() if el.attrib.get("id")}
for n in needed:
    assert f"icon-{n}" in ids, n

print("regenerated", out_path)
print("size", out_path.stat().st_size)
print("icons ok:", ", ".join(needed))
