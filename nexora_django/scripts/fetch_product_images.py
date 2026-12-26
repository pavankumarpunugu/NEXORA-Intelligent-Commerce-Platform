"""Download and optimize licensed product photographs for NEXORA SKUs.

Requires internet access, Pillow, requests, and either PEXELS_API_KEY or UNSPLASH_ACCESS_KEY
set in environment variables (never hardcoded).
"""
import csv
from io import BytesIO
import os
from pathlib import Path
import sys

BASE_DIR = Path(__file__).resolve().parent.parent
MANIFEST_PATH = BASE_DIR / "docs" / "IMAGE_MANIFEST.csv"
OUT_ROOT = BASE_DIR / "static" / "assets" / "products"


def fetch_from_pexels(query: str, api_key: str):
    import requests

    resp = requests.get(
        "https://api.pexels.com/v1/search",
        headers={"Authorization": api_key},
        params={"query": query, "per_page": 1, "orientation": "landscape"},
        timeout=15,
    )
    resp.raise_for_status()
    photos = resp.json().get("photos", [])
    if not photos:
        return None
    p = photos[0]
    return {
        "url": p["src"]["large"],
        "source": "Pexels",
        "attribution": p.get("photographer", "Unknown"),
        "license": "Pexels License",
    }


def main():
    api_key = os.environ.get("PEXELS_API_KEY", "").strip()
    if not api_key:
        print("ERROR: Set PEXELS_API_KEY in environment before running fetch_product_images.py.")
        sys.exit(1)

    import requests
    from PIL import Image

    rows = list(csv.DictReader(MANIFEST_PATH.open("r", encoding="utf-8")))
    updated = []
    for row in rows:
        sku = row["sku"]
        folder = row["folder"]
        target = OUT_ROOT / folder / row["filename"]
        target.parent.mkdir(parents=True, exist_ok=True)
        query = f"{row['brand']} {row['product_name']}"
        try:
            meta = fetch_from_pexels(query, api_key)
            if not meta:
                row["status"] = "not_found"
                updated.append(row)
                continue
            img_resp = requests.get(meta["url"], timeout=20)
            img_resp.raise_for_status()
            img = Image.open(BytesIO(img_resp.content)).convert("RGB")
            img.thumbnail((1200, 900))
            img.save(target, format="JPEG", quality=85, optimize=True)
            row["source"] = meta["source"]
            row["attribution"] = meta["attribution"]
            row["license"] = meta["license"]
            row["status"] = "verified"
            print(f"[OK] {sku} -> {target}")
        except Exception as exc:
            row["status"] = f"error: {exc}"
            print(f"[FAIL] {sku}: {exc}")
        updated.append(row)

    with MANIFEST_PATH.open("w", newline="", encoding="utf-8") as fh:
        writer = csv.DictWriter(fh, fieldnames=list(updated[0].keys()))
        writer.writeheader()
        writer.writerows(updated)


if __name__ == "__main__":
    main()
