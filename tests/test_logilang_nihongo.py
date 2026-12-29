"""条件を日本語で読み返す（logilang/trial/nihongo.py）。

いちばん困るのは、意味の違う条件が同じ日本語になること（読んだ人が、違う条件を正しいと思ってしまう）。それがないかを、たくさんの条件で総当たりする。
"""

import itertools
import random
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "tests"))

from test_logilang_everyday import holds                              # noqa: E402

from logilang import keywords                                         # noqa: E402
from logilang.trial import nihongo                                    # noqa: E402
from logilang.trial.parser import TrialParser, parse                         # noqa: E402

TABLE = keywords.load()


def read(text):
    return TrialParser(text, TABLE).expr()


@pytest.mark.parametrize("source, japanese", [
    ("ila < 3", "ila は 3 より小さい"),
    ("0 <= ila && ila < |sa|", "ila は 0 以上、かつ、ila は sa の長さより小さい"),
    ("0 <= ila < |sa|", "ila は、0 以上で、sa の長さより小さい"),
    ("|sa| == 0", "sa は空"), ("|sa| > 0", "sa は空ではない"),
    ("alo i: 0..|sa| { sa[i] == ila }", "ila は、sa の中にある"),
    ("!alo i: 0..|sa| { sa[i] == ila }", "ila は、sa の中にない"),
    ("alo i: 0..ila { sa[i] == ila }", "ila は、sa のはじめから番号 ila の手前までの中にある"),
    ("epule i: 0..|sa| { alo u: 0..|su| { su[u] == sa[i] } }", "sa の中のどの値 x についても、x は、su の中にある"),
    ("epule i: 0..|sa|, u: i + 1..|sa| { sa[i] != sa[u] }", "sa は、すべて違う値"),
    ("epule i: 0..|sa|, u: i..|sa| { sa[i] <= sa[u] }", "sa は、小さい順に並んでいる（同じ値が続いてもよい）"),
    ("epule i: 0..|sa|, u: i + 1..|sa| { sa[i] < sa[u] }", "sa は、小さい順に並んでいて、同じ値はない"),
    ("epule i: 0..|sa| { su[i] == sa[|sa| - 1 - i] }", "0 以上 sa の長さ未満のどの番号 i についても、su[i] は sa[|sa| - 1 - i] と同じ"),
    ("kojuja(sa) == kojuja(su)", "sa と su は、順番を見なければ、中身が同じ"),
    ("leta_ila == (ila > 0)", "leta_ila が真なのは、「ila は 0 より大きい」のとき、そのときだけ"),
    ("wusaka(|sa|) * po == ki", "(sa の長さ) * po は ki と同じ"), ("wusaka(ila) / wusaka(ka) == po", "wusaka(ila) / wusaka(ka) は po と同じ"), ("ila / ka == po", "ila / ka は po と同じ"),
    ("numa(po) == ila", "numa(po) は ila と同じ"), ("(ila - ka) * -ila == ila - (ka - 1)", "(ila - ka) * -ila は ila - (ka - 1) と同じ"),
    ("ipu ila > 0 { ila } otepi { 0 } == ila", None),
])
def test_what_it_says(source, japanese):
    if japanese is None:
        assert nihongo.say(read(source))
    else:
        assert nihongo.say(read(source)) == japanese


ATOMS = ["ila < 1", "ila <= 1", "ila > 0", "ila >= 1", "ila == 0", "ila != 0", "ila == 1", "0 <= ila < |sa|", "0 < ila <= |sa|", "|sa| == 0", "|sa| > 0", "|sa| == 1", "|sa| - 1 > ila", "|sa| == |su|", "0 < |sa| < 2"]
CELLS = ["{q} {x}: {r} {{ {a}[{x}] {op} {v} }}"]


def conditions():
    out = list(ATOMS)
    for q, r, a, op, v in itertools.product(["epule", "alo"], ["0..|sa|", "1..|sa|", "0..|sa| - 1"], ["sa"], ["==", "!=", "<", ">="], ["ila", "0"]):
        out.append(f"{q} i: {r} {{ {a}[i] {op} {v} }}")
    for q, p, low, op in itertools.product(["epule", "alo"], ["0..|sa|", "1..|sa|"], ["i", "i + 1", "0"], ["==", "!=", "<", "<=", ">", ">="]):
        out.append(f"{q} i: {p}, u: {low}..|sa| {{ sa[i] {op} sa[u] }}")
    for a, b in itertools.product(["epule", "alo"], repeat=2):
        for op in ("==", "<=", "!="):
            out.append(f"{a} i: 0..|sa| {{ {b} u: 0..|su| {{ su[u] {op} sa[i] }} }}")
            out.append(f"{b} u: 0..|su| {{ {a} i: 0..|sa| {{ su[u] {op} sa[i] }} }}")
    out += [f"!({c})" for c in out[:]]
    r = random.Random(1)
    for op in ("&&", "||", "==>", "=="):
        for _ in range(160):
            a, b, c = (f"({r.choice(out)})" for _ in range(3))
            out_op = r.choice(["&&", "||", "==>"])
            out.append(f"({a} {out_op} {b}) {op} {c}" if r.random() < 0.5 else f"{a} {op} ({b} {out_op} {c})")
    return out


def test_different_conditions_never_read_the_same():
    """同じ日本語になった条件は、どの小さな値でも、真偽が同じ。"""
    rows = [{"ila": ila, "sa": list(sa), "su": list(su)} for ila in (-1, 0, 1, 2) for n in range(4) for sa in itertools.product((0, 1, 2), repeat=n) for su in ([], [0], [1, 2])]
    rows = random.Random(3).sample(rows, 60) + [{"ila": i, "sa": x, "su": y} for i in (0, 1) for x in ([], [0], [1], [0, 1], [1, 0], [1, 1]) for y in ([], [1], [0, 1])]
    seen = {}
    for text in conditions():
        e = read(text)
        meaning = []
        for row in rows:
            try:
                meaning.append(bool(holds(e, row)))
            except IndexError:
                meaning.append(None)
        said = nihongo.say(e)
        other = seen.setdefault(said, (text, meaning))
        assert other[1] == meaning, (said, text, other[0])
    assert len(seen) > 500


def test_the_tutorial_shows_the_real_words():
    """HAJIMETE.md に書いた読み返しが、いまも出る。"""
    source = "mutosa lase_pona(pona: semuna<numa>) leta (lase_leta: numa) nijo |pona| > 0 kuawo epule i: 0..|pona| { pona[i] <= lase_leta } kuawo alo i: 0..|pona| { pona[i] == lase_leta } { lase_leta := pona[0]; }"
    assert nihongo.contract(parse(source, TABLE), TABLE) in (ROOT / "logilang" / "trial" / "HAJIMETE.md").read_text(encoding="utf-8")


@pytest.mark.skipif(not __import__("shutil").which("dafny"), reason="Dafny がない")
def test_the_command_shows_what_was_proven():
    done = lambda name: subprocess.run([sys.executable, "-m", "logilang.trial", "nihongo", str(ROOT / "logilang" / "examples" / name)], capture_output=True, text=True, cwd=ROOT)      # noqa: E731
    good, bad = done("ok/9_apano.logi"), done("stop/7_ano_semuna.logi")
    assert good.returncode == 0 and "小さい順に並んでいる（同じ値が続いてもよい）。［証明済み］" in good.stdout
    assert bad.returncode == 1 and "証明できていない" in bad.stdout


def test_the_meanings_of_the_names_come_from_the_dictionary():
    program = parse((ROOT / "logilang" / "examples" / "ok" / "10_satuso.logi").read_text(encoding="utf-8"), TABLE)
    found = dict(nihongo.meanings(program))
    assert found["apano"] == "並べる" and found["posipa"] == "位置" and "nue" not in found
