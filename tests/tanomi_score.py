"""自由に書いた日本語の頼みごとを、どれだけ正しいプログラムにできるかを測る（手で回す道具）。

  python tests/tanomi_score.py 題材のフォルダ fix            # 直す組。1件ずつ結果を出す
  python tests/tanomi_score.py 題材のフォルダ final 結果.csv  # 開かない組。1度だけ。番号と結果だけを書く（文章は書かない）

規則は logilang/trial/LOG.md の27巡目。道具に見せるのは、文章と、その中の例（mbpp-ja は、確かめの行のはじめの1つ）だけ。
"""

import csv
import re
import sys
from collections import Counter
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(ROOT), str(ROOT / "tests")]

import tanomi_sets                                  # noqa: E402

from logilang.trial import tanomi as t              # noqa: E402

TYPES = {"int": "int", "bool": "bool", "text": t.TEXT}


def spelled(kind):
    return f"seq<{spelled(kind[1:-1])}>" if kind[0] == "[" else TYPES[kind]


def one(job):
    """(合った・間違えた・読めない, くわしく)"""
    shown, prose = t.examples(job["text"], job["name"])
    params = [(n, spelled(x)) for n, x in zip(job["params"], job["types"])]
    calls = job["calls"]
    if job["shown"]:
        shown, calls = calls[:job["shown"]], calls[job["shown"]:]
    shown = [(a, o) for a, o in shown if len(a) == len(params)]
    got = t.understand(prose, params, shown, result=spelled(job["result"]), guess=True)
    if got.expr is None:
        return "読めない", got.why
    wrong = [(a, o, x) for a, o in calls if (x := t.answer(got.expr, params, tuple(map(t.fixed, a)))) != t.fixed(o)]
    if got.from_words:
        return ("語から推測して間違えた" if wrong else "語から推測して合った"), str(got.expr)
    if got.skipped:
        return ("推測して間違えた" if wrong else "推測して合った"), f"飛ばした「{got.skipped}」 {got.expr}"
    return ("間違えた", f"{wrong[0]} {got.expr}") if wrong else ("合った", str(got.expr) + (f" 使わなかった文 {len(got.unread)}" if got.unread else ""))


def main(folder, which, out=None):
    jobs = tanomi_sets.prepare(folder, groups=(which,))
    able = [j for j in jobs if "why" not in j]
    with ProcessPoolExecutor(4) as pool:
        results = list(pool.map(one, able, chunksize=4))
    for name in ("jhumaneval", "mbpp-ja"):
        print(name, len([j for j in able if j["set"] == name]), dict(Counter(r for j, (r, _) in zip(able, results) if j["set"] == name)), "対象の外", len([j for j in jobs if "why" in j and j["set"] == name]))
    if out:
        with open(out, "a", newline="", encoding="utf-8") as f:
            csv.writer(f, lineterminator="\n").writerows([j["set"], j["id"], which, r, why if r == "読めない" else ""] for j, (r, why) in zip(able, results))
    if which == "fix":
        for j, (r, why) in sorted(zip(able, results), key=lambda x: x[1][0]):
            print(r, j["set"][0], j["id"], re.sub(r"\s+", " ", j["text"])[:70], "|", why[:230])


if __name__ == "__main__":
    main(*sys.argv[1:])
