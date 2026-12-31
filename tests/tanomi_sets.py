"""人が書いた日本語の頼みごとの題材を読む（手で回す道具）。題材は、リポジトリに入れない。

  python tests/tanomi_sets.py 題材のフォルダ       # jhuman-eval.jsonl.gz と mbpp.jsonl を読んで、組ごとの件数を出す

題材は JHumanEval（佐藤ら, 2024。MIT）と mbpp-ja（LLM-jp。CC BY 4.0）。分け方と数え方は logilang/trial/LOG.md の27巡目。
題材に付いているプログラムは動かさない。確かめの行（assert f(…) == …）のうち、引数も答えもその場に書いてあるものだけを、文字として読み取る。
"""

import ast
import gzip
import hashlib
import json
import re
import sys
from collections import Counter
from pathlib import Path


def group(text):
    return "fix" if hashlib.sha256(text.encode()).hexdigest()[0] in "01234567" else "final"


def params(tree, name):
    return next(([a.arg for a in n.args.args] for n in ast.walk(tree) if isinstance(n, ast.FunctionDef) and n.name == name), None)


def calls(tree, name):
    """確かめの行 → [(引数, 答え)]。name(…) == 値、name(…) is 値、name(…)、not name(…)。"""
    out = []
    for node in ast.walk(tree):
        if not isinstance(node, ast.Assert):
            continue
        test, answer = node.test, True
        if isinstance(test, ast.UnaryOp) and isinstance(test.op, ast.Not):
            test, answer = test.operand, False
        try:
            if isinstance(test, ast.Compare) and len(test.ops) == 1 and isinstance(test.ops[0], (ast.Eq, ast.Is)):
                answer, test = ast.literal_eval(test.comparators[0]), test.left
            if isinstance(test, ast.Call) and isinstance(test.func, ast.Name) and test.func.id == name and not test.keywords:
                out.append(([ast.literal_eval(a) for a in test.args], answer))
        except ValueError:
            continue
    return out


def load(folder):
    """[{set, id, group, text（日本語の文章。例つき）, name, params, calls, shown（例として見せてよい、はじめの数）}]"""
    out = []
    for r in map(json.loads, gzip.open(Path(folder) / "jhuman-eval.jsonl.gz", "rt", encoding="utf-8")):
        head = r["prompt"][r["prompt"].rindex(f"def {r['entry_point']}("):]                # 頼みごとの手順は、いちばん後ろにある
        names = [re.split(r"[:=]", x)[0].strip() for x in re.sub(r"\[[^][]*\]", "", head[head.index("(") + 1:head.index("):") if "):" in head else head.index(") ->")]).split(",")]
        said = re.search(r'"""(.*?)(?:"""|$)|\'\'\'(.*?)(?:\'\'\'|$)', head, re.S)
        out.append({"set": "jhumaneval", "id": r["task_id"].split("/")[1], "group": group(r["prompt"]), "text": (said[1] or said[2]) if said else "", "name": r["entry_point"],
                    "params": names, "calls": calls(ast.parse(r["test"]), "candidate"), "shown": 0})
    for r in map(json.loads, open(Path(folder) / "mbpp.jsonl", encoding="utf-8")):
        try:
            tree, tests = ast.parse(r["code"]), [ast.parse(t) for t in r["test_list"]]
        except SyntaxError:
            continue
        found = next(((n.name, c) for n in tree.body[::-1] if isinstance(n, ast.FunctionDef) and (c := [x for t in tests for x in calls(t, n.name)])), None)
        name, done = found or ("", [])
        out.append({"set": "mbpp-ja", "id": str(r["task_id"]), "group": group(r["text_jpn"]), "text": r["text_jpn"], "name": name,
                    "params": params(tree, name), "calls": done, "shown": 1})
    return out


def kind(values):
    """値の並びに共通の型。なければ None。組は、中身の型がそろっていれば配列とみる。"""
    if all(isinstance(v, bool) for v in values):
        return "bool"
    if all(isinstance(v, int) and not isinstance(v, bool) for v in values):
        return "int"
    if all(isinstance(v, str) for v in values):
        return "text"
    if all(isinstance(v, (list, tuple)) for v in values):
        inner = [x for v in values for x in v]
        found = kind(inner) if inner else "int"
        return found and f"[{found}]"
    return None


def flat(v):
    return [flat(x) for x in v] if isinstance(v, (list, tuple)) else v


def prepare(folder, sets=("jhumaneval", "mbpp-ja"), groups=("fix", "final")):
    """load に、引数の型（types）と結果の型（result）か、対象にしない理由（why）を足す。"""
    out = [j for j in load(folder) if j["set"] in sets and j["group"] in groups]
    for j in out:
        found = j["calls"]
        if len(found) < 2 or not j["params"] or len({len(a) for a, _ in found}) != 1 or not found[0][0]:
            j["why"] = "読み取れる確かめの行が2つない"
            continue
        j["types"], j["result"] = [kind([a[k] for a, _ in found]) for k in range(len(found[0][0]))], kind([o for _, o in found])
        if None in j["types"] or j["result"] is None:
            j["why"] = "型が対象の外"
        j["calls"] = [(flat(a), flat(o)) for a, o in found]
    return out


if __name__ == "__main__":
    for (a, b, c), n in sorted(Counter((j["set"], j["group"], j.get("why", "対象")) for j in prepare(sys.argv[1])).items()):
        print(a, b, c, n)
