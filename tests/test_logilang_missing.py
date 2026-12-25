"""言い足りない契約の案（logilang/missing.py）の試験。数の多い確かめは tests/hint_contracts.py。"""

import shutil
from dataclasses import replace
from pathlib import Path

import pytest

from logilang import contracts, keywords, missing
from logilang.evaluate import Evaluator
from logilang.parser import parse
from logilang.trial import complete
from logilang.unparse import unparse

ROOT = Path(__file__).resolve().parent.parent
GAPS, LOOPS = ROOT / "tests" / "gaps", ROOT / "tests" / "loops"
TABLE, WORDS = keywords.load(), keywords.load_marks()
real = pytest.mark.skipif(shutil.which("dafny") is None, reason="dafny が入っていない")


def without(path, gone=None):
    """gone で始まる結果の条件を消した (プログラム, 手順, 残りの条件)。"""
    program = parse(path.read_text(encoding="utf-8"))
    m = next(i for i in program.items if i.name == "ano")
    less = replace(m, clauses=[c for c in m.clauses if c.kind != "ensures" or gone is None or not unparse(c.expr, TABLE).startswith(gone)])
    assert gone is None or len(less.clauses) == len(m.clauses) - 1
    return replace(program, items=[less if i is m else i for i in program.items]), less, [c.expr for c in less.clauses if c.kind == "ensures"]


@pytest.mark.parametrize("file, gone, expected", [
    (GAPS / "pulu.logi", "le >= 0", ["le >= 0"]),
    (GAPS / "nulu.logi", "epule", ["epule i: 0..|sa| { sa[i] == i }"]),
    (GAPS / "koto_pa.logi", "|nue|", ["nue == sa + ka"]),
    (GAPS / "sinu.logi", "nu < 0", ["nu < 0 ==> le == -1"]),
    (LOOPS / "lase_to.logi", "alo i: 0..|sa| { sa[i] == laka }", ["alo i: 0..|sa| { sa[i] == laka }"]),
    (LOOPS / "sakasi.logi", "posipa <", ["posipa < |sa| ==> sa[posipa] == ka"]),
])
def test_a_forgotten_condition_is_suggested(file, gone, expected):
    example, chosen, left = missing.suggest(*without(file, gone))
    assert example and not left and [t for t, _ in chosen] == expected


def test_the_example_is_a_real_gap():
    """例の「別の結果」は、残りの条件を本当に満たし、プログラムの結果とは違う。"""
    program, method, rest = without(GAPS / "neta.logi", "|nue|")
    example, _, _ = missing.suggest(program, method, rest)
    assert example.real != example.other
    for values in (example.real, example.other):
        assert Evaluator(program).holds(rest + [c.expr for c in method.clauses if c.kind == "requires"], {**example.args, **values})


@pytest.mark.parametrize("file", ["pulu", "kamipi", "ano_tu", "lase_nete", "plusu"])
def test_a_full_contract_gets_no_suggestion(file):
    assert missing.suggest(*without(GAPS / f"{file}.logi")) == (None, [], None)


def test_a_suggestion_that_does_not_settle_it_is_not_shown():
    """足しても決まらない案は、点検の報告に出さない。"""
    program, method, _ = without(LOOPS / "powa_to.logi", "leta_numa ==")
    finding = contracts.Finding("ゆるい", "ano", method.pos, "ゆるい")
    contracts.advise(program, method, finding, TABLE)
    assert finding.message == "ゆるい" and not finding.fix


def test_repeated_parts_are_dropped():
    source = "mutosa ano(a: numa, u: numa) leta (e: numa) nijo 0 <= a && a < u nijo 0 <= a && a <= u { }"
    [method] = parse(source).items
    assert [t for t, _ in missing.separate([c.expr for c in method.clauses])] == ["0 <= a", "a < u"]


@real
def test_the_text_is_told_what_it_leaves_out():
    """文章が言わなかったことを、例と、証明できた Logi の文で返す。"""
    source = (GAPS / "sinu.logi").read_text(encoding="utf-8")
    source = "\n".join(line for line in source.split("\n") if "kuawo" not in line)
    prose = "ano:\nipu nu pio moli lase tanute ni, le pio seme tote pa pulonu.\nipu nu pio seme tote ni, le pio seme tote ni pulonu.\n"
    made, _, outcome = complete.complete(source, prose, TABLE, WORDS)
    assert outcome.verdict.ok
    [(found, said, proven)] = complete.unsaid(made, prose, TABLE, WORDS)
    assert found.kind == "ゆるい" and proven
    assert said == ["ipu nu pio moli sumole tanute ni, le pio seme tote -1"]


@real
def test_a_wrong_edge_inside_a_table_is_shown():
    """「80 以上」を「80 より上」と書いた間違いは、表の中身に 80 を入れて初めて分かる。"""
    source = """mutosa kelasu(pona: semuna<numa>) leta (nue: semuna<numa>)
{
  nue := [];
  wailu |nue| < |pona| {
    ipu pona[|nue|] > 80 { nue := nue + [3]; } otepi { nue := nue + [1]; }
  }
}
"""
    prose = ("kelasu:\n|nue| pio seme tote |pona| pulonu.\n"
             "pote epule i inute 0..|pona|, ipu pona[i] no pio moli sumole tanute 80, nue[i] pio seme tote 3 pulonu.\n")
    _, spoken, _ = complete.complete(source, prose, TABLE, WORDS)
    assert spoken[1].why.startswith("間違い") and "80" in spoken[1].why
    _, spoken, outcome = complete.complete(source.replace("> 80", ">= 80"), prose, TABLE, WORDS)
    assert outcome.verdict.ok and all(x.line for x in spoken)
