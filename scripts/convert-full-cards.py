# -*- coding: utf-8 -*-
"""把 207 张完整卡面 JPG 转成 APP 用的 720x960 WebP。"""
from __future__ import annotations

import csv
import json
from pathlib import Path

from PIL import Image, ImageOps

ROOT = Path(r"D:\Doubao\chats\2026-12-03\new-chat-1")
SRC = ROOT / "cards-update-src" / "cards"
DEST = ROOT / "src" / "assets" / "cards-full"
CARDS = ROOT / "src" / "data" / "cards.json"
CSV_PATH = ROOT / "cards-update-src" / "cards-index.csv"

TARGET_W, TARGET_H = 720, 960
QUALITY = 86


def main():
    cards = json.loads(CARDS.read_text(encoding="utf-8"))
    expected = {c["cardId"]: c for c in cards}
    files = sorted(SRC.glob("*.jpg"))
    ids = {f.stem for f in files}
    assert len(cards) == 207, len(cards)
    assert len(files) == 207, len(files)
    assert ids == set(expected), (ids ^ set(expected))

    # CSV 与卡片库做名称、学科、稀有度交叉校验
    with CSV_PATH.open("r", encoding="utf-8-sig", newline="") as fh:
        rows = list(csv.DictReader(fh))
    assert len(rows) == 207, len(rows)
    for row in rows:
        card = expected[row["卡号"]]
        assert row["标题"] == card["name"], (row["卡号"], row["标题"], card["name"])
        assert row["学科"] == card["subject"], (row["卡号"], row["学科"], card["subject"])
        assert row["稀有度"] == card["rarity"], (row["卡号"], row["稀有度"], card["rarity"])

    DEST.mkdir(parents=True, exist_ok=True)
    for old in DEST.glob("*.webp"):
        old.unlink()

    total = 0
    for f in files:
        with Image.open(f) as im:
            w, h = im.size
            assert abs(w / h - 3 / 4) < 0.002, (f.name, im.size)
            rgb = im.convert("RGB")
            out = ImageOps.fit(rgb, (TARGET_W, TARGET_H), method=Image.Resampling.LANCZOS)
            path = DEST / f"{f.stem}.webp"
            out.save(path, "WEBP", quality=QUALITY, method=6)
            total += path.stat().st_size

    made = sorted(DEST.glob("*.webp"))
    assert len(made) == 207, len(made)
    assert {p.stem for p in made} == set(expected)
    print(f"OK cards={len(made)} bytes={total} avg={total / len(made):.0f}")


if __name__ == "__main__":
    main()
