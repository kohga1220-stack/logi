"""キーワードの対応表（keywords.csv）を読む。

語を変えるときは、keywords.csv の word 列だけを直す。構文解析器と変換器は役割（role）だけを見るので、直さなくてよい。
"""

import csv
import re
from pathlib import Path

TABLE = Path(__file__).resolve().parent / "keywords.csv"
ROLES = {
    "method", "function", "returns", "requires", "ensures", "invariant", "decreases", "if", "else", "while",
    "var", "return", "assert", "print", "int", "bool", "true", "false", "main",
}
# docs/grammar.md §2: 音節は (C)V だけ。名前は、Logi の語を _ でつないでよい
WORD = re.compile(r"(?:[ptkmnslwj]?[aeiou])+")
NAME = re.compile(r"(?:[ptkmnslwj]?[aeiou])+(?:_(?:[ptkmnslwj]?[aeiou])+)*")


def load_rows(path=TABLE):
    with Path(path).open(newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def load(path=TABLE):
    """役割 → 語 の対応を返す。表に抜け・重なり・音韻の規則に反する語があれば ValueError。"""
    rows = load_rows(path)
    table = {r["role"]: r["word"] for r in rows}
    if len(table) != len(rows) or set(table) != ROLES:
        raise ValueError(f"キーワード表の役割が合いません: {sorted(set(table) ^ ROLES)}")
    if len(set(table.values())) != len(table):
        raise ValueError("キーワード表で、同じ語が2つの役割に使われています")
    bad = [w for w in table.values() if not WORD.fullmatch(w)]
    if bad:
        raise ValueError(f"音韻の規則（(C)V）に反する語があります: {', '.join(bad)}")
    return table
