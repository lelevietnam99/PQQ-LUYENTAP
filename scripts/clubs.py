"""Update the public club picker only. Never export individual profiles."""
import json
from pathlib import Path
from urllib.request import urlopen

URL = "https://script.google.com/macros/s/AKfycbwEvQOyxUT1h1O4LcYwvwvSPJyipXVuSqB9RVAjScSz3iu6hiQLRHacfy0GJ7v2fYE90A/exec?action=clubs"
with urlopen(URL, timeout=45) as response:
    data = json.load(response)
if data.get("ok") is not True or not data.get("clubs"):
    raise ValueError("No clubs returned")
clubs = []
ids = set()
for item in data["clubs"]:
    cid = int(item["id"])
    name = item["name"].strip()
    if not 0 < cid < 1000 or not name or cid in ids:
        raise ValueError("Invalid club")
    ids.add(cid)
    clubs.append(dict(id=cid, name=name, region=str(item.get("region") or "")))
Path("clubs.json").write_text(json.dumps(clubs, ensure_ascii=False, indent=2)+"\n", encoding="utf-8")
