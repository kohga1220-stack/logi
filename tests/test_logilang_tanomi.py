"""自由な日本語の頼みごとと例から、プログラムを作るところ（tanomi・suisoku・keisan・iikaesu・tanomu）。

logilang_requests.jsonl は、道具を作った側（Duet）が書いた普段の頼み方の文。「いま」は、文を見て直したあとの結果で、初めて見る文での力ではない（それは LOG.md の27巡目）。
"""

import csv
import json
import shutil
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pytest

from logilang.evaluate import Evaluator
from logilang.trial import iikaesu, tanomi, tanomu
from logilang.trial import keisan as k
from logilang.trial.parser import parse

ROOT = Path(__file__).resolve().parent.parent
REQUESTS = [json.loads(line) for line in (ROOT / "tests" / "logilang_requests.jsonl").read_text(encoding="utf-8").splitlines()]
HOW = {"読める": 0, "飛ばす": 1, "語から": 2, "読めない": 3}


def understood(r):
    shown = [(tuple(a), o) for a, o in r["例"]]
    params = [(n, tanomi.type_of([a[i] for a, _ in shown])) for i, n in enumerate(r["名前"])]
    return params, shown, tanomi.understand(r["頼み"], params, shown, guess=True)


def how(asked):
    return "読めない" if asked.expr is None else "語から" if asked.from_words else "飛ばす" if asked.skipped else "読める"


def test_requests_do_not_get_worse():
    worse = [(r["頼み"], r["いま"], now) for r in REQUESTS if HOW[now := how(understood(r)[2])] > HOW[r["いま"]]]
    assert not worse


def test_two_calculations_agree():
    """Python の計算と、書き出した Logi の計算が、例を変えた入力でも同じになる。"""
    seen = 0
    for r in REQUESTS[::3]:
        params, shown, asked = understood(r)
        if asked.expr is None:
            continue
        names = tanomu.logi_names(params)
        program = parse(k.program(tanomu.NAME, [(names[n], t) for n, t in params], tanomu.renamed(asked.expr, names)), k.TABLE)
        body = next(i for i in program.items if i.name == tanomu.NAME).body
        cases = tanomi.inputs(params, [(tuple(map(tanomi.fixed, a)), o) for a, o in shown])[:12]
        assert tanomu.same_on(program, body, names, params, asked.expr, cases) is None, r["頼み"]
        for args, out in shown:
            assert Evaluator(program, 1_000_000).value(body, {names[n]: tanomi.fixed(v) for (n, _), v in zip(params, args)}) == tanomi.fixed(out)
        assert iikaesu.back(asked.expr).endswith("。")
        seen += 1
    assert seen > 40


TEXTS = {
    "平均点(点, 合格点)\n点のうち、合格点以上のものの平均を返す。\n例: [90, 50, 70], 60 → 80": ("点の中の値 x のうち、xは合格点以上であるもの", "前もって要ること"),
    "xがリストにあるかどうか\n例: リスト = [1, 2], x = 2 → 真\n例: [1], 3 → 偽": ("リストの中に、yはxと同じである値 y がある", "リスト = numa_nu_pa"),
    "文字列から母音だけを抜き出す\n例: 「banana」 → 「aaa」": ("aeiouAEIOU", "合格"),
    "n以下の素数を並べる\n例: 10 → [2, 3, 5, 7]\n例: 1 → []": ("1からnまでの整数", "合格"),
    "リストの先頭と最後を入れ替える\n例: [1, 2, 3] → [3, 2, 1]": ("推測", "合格"),
    "一番多く出てくる文字を返す\n例: 「aab」 → 「a」": ("の最大の値と同じ", "合格"),
}


@pytest.mark.skipif(shutil.which("dafny") is None, reason="Dafny がない")
def test_made_programs_are_verified():
    with ThreadPoolExecutor(3) as pool:
        for (text, wanted), made in zip(TEXTS.items(), pool.map(tanomu.make, TEXTS)):
            assert made.ok, (text, made.notes)
            assert all(w in "\n".join(made.notes) for w in wanted), made.notes


def notes(text):
    made = tanomu.make(text, verify=False)
    return made, "\n".join(made.notes)


def test_two_readings_are_asked_not_guessed():
    made, said = notes("リストの2番目に大きい数を返す\n例: [3, 1, 2] → 2")
    assert not made.source and "2通りに読めて" in said and said.count("  例: ") == 2
    one = next(line for line in said.split("\n") if line.startswith("  例: ")).strip()
    assert notes(f"リストの2番目に大きい数を返す\n例: [3, 1, 2] → 2\n{one}")[0].source          # 見せた例を足せば、決まる


def test_refusals_say_why():
    for text, why in (("例: [1] → 1", "文がない"), ("合計を返す", "例が1つは要る"), ("宇宙船を飛ばす\n例: 3 → 4", "読めなかった文: 宇宙船を飛ばす"), ("合計を返す\n例: [1, 2] → 4", "例と合わない"),
                      ("1.5倍する\n例: 1.5 → 2", "まだ使えない値"), ("f(a, b)\n合計を返す\n例: [1] → 1", "そろっていない")):
        made, said = notes(text)
        assert not made.source and why in said, (text, said)


def test_guesses_are_marked():
    made, said = notes("リストの奇数をすべて足す\n例: [1, 2, 3] → 4")
    assert made.guess and "推測" in said


def test_measured_numbers():
    """LOG.md と README.md に書いた数が、記録と合っているか。"""
    with (ROOT / "tests" / "tanomi_results.csv").open(encoding="utf-8", newline="") as f:
        data = list(csv.DictReader(f))
    count = Counter((r["group"], r["set"], r["result"]) for r in data)
    size = Counter((r["group"], r["set"]) for r in data)
    log = (ROOT / "logilang" / "trial" / "LOG.md").read_text(encoding="utf-8")
    readme = (ROOT / "logilang" / "trial" / "README.md").read_text(encoding="utf-8")
    for name in ("jhumaneval", "mbpp-ja"):
        for group in ("fix", "final"):
            guess = [sum(count[group, name, f"{x}推測して{y}"] for x in ("", "語から")) for y in ("合った", "間違えた")]
            if group == "final":
                assert " | ".join(map(str, [size[group, name], count[group, name, "合った"], count[group, name, "間違えた"], *guess, count[group, name, "読めない"]])) in readme
            row = f"{size[group, name]} | {count[group, name, '合った']} | {count[group, name, '間違えた']} | {guess[0]} | {guess[1]} | {count[group, name, '読めない']} |"
            assert row in log, row
