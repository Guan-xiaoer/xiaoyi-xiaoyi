#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
把药理学 / 病理生理学新题库合并进 App 现有题库（public/data/questions.json）。

策略：追加，不删除任何旧题。
- 以 id 去重：新库 id 为 yl-xxxxxx / bls-xxxxxx，与旧库 q-physio-xxxx 不冲突，实测 0 交叠。
- 字段顺序固定为 App 的 Question 结构：id/subject/chapter/type/difficulty/stem/options/answer/explain
- 写入 UTF-8 无 BOM，缩进 0（保持与旧文件一致的紧凑 JSON）。

用法：python scripts/merge-question-bank.py
"""

import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OLD = os.path.join(ROOT, "backup", "questions-10667-20261208.json")
NEW = r"C:\Users\42267\Doubao\chats\2026-12-08\new-chat\questions_两科合并.json"
OUT = os.path.join(ROOT, "public", "data", "questions.json")

FIELDS = ["id", "subject", "chapter", "type", "difficulty", "stem", "options", "answer", "explain"]


def normalize(q):
    return {k: q[k] for k in FIELDS}


def main():
    with open(OLD, encoding="utf-8") as f:
        old = json.load(f)
    with open(NEW, encoding="utf-8") as f:
        add = json.load(f)

    have = {q["id"] for q in old}
    missing = [q for q in add if q["id"] not in have]

    merged = [normalize(q) for q in old] + [normalize(q) for q in missing]

    # 自检：id 唯一
    ids = [q["id"] for q in merged]
    assert len(ids) == len(set(ids)), "合并后出现重复 id"

    # 自检：答案下标不越界
    for q in merged:
        assert isinstance(q["answer"], list) and q["answer"], q["id"]
        assert max(q["answer"]) < len(q["options"]), q["id"]
        assert q["type"] in ("choice", "judge"), q["id"]

    with open(OUT, "w", encoding="utf-8", newline="\n") as f:
        json.dump(merged, f, ensure_ascii=False)

    print(f"旧库 {len(old)} 题 -> 新库新增 {len(missing)} 题 -> 合并 {len(merged)} 题")
    print(f"写入 {OUT}（{os.path.getsize(OUT)} 字节）")


if __name__ == "__main__":
    sys.exit(main())