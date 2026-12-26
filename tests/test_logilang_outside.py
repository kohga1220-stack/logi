"""外の題材の変換（dafny_import.py）と、それを見て足した候補の試験。題材はここで書いたもので、外の題材の写しではない。"""

import shutil

import dafny_import
import outside
import pytest

from logilang import invariants, keywords
from logilang.evaluate import Budget, Runner
from logilang.parser import parse
from logilang.to_dafny import translate
from logilang.trial import complete, sentence
from logilang.unparse import unparse

TABLE, WORDS = keywords.load(), keywords.load_marks()
real = pytest.mark.skipif(shutil.which("dafny") is None, reason="dafny が入っていない")

FILL = """
method Fill(a: array<int>, v: int)
  modifies a
  ensures forall k :: 0 <= k < a.Length ==> a[k] == v
{
  var i := 0;
  while i < a.Length
    invariant 0 <= i <= a.Length
    invariant forall k :: 0 <= k < i ==> a[k] == v
  { a[i] := v; i := i + 1; }
}
"""


def test_an_array_that_changes_becomes_a_result_of_the_same_length():
    source, _ = dafny_import.convert(FILL)
    [m] = parse(source).items
    assert [p.type for p in m.params] == ["seq<int>", "int"] and [p.type for p in m.results] == ["seq<int>"]
    ensures = [unparse(c.expr) for c in m.clauses if c.kind == "ensures"]
    assert any(x.startswith("|") and "==" in x for x in ensures) and any(x.startswith("epule") for x in ensures)
    assert "aloi" not in source                                                  # 手がかりは消える
    assert "aloi" in dafny_import.convert(FILL, hints=True)[0]


def test_what_cannot_be_converted_is_refused_with_a_reason():
    with pytest.raises(dafny_import.Unsupported):
        dafny_import.convert("class C { var x: int; method M() ensures x == x { x := 1; while x < 3 { x := x + 1; } } }")


@real
@pytest.mark.parametrize("way", ["human", "given", "prose"])
def test_the_ways_of_measuring(way):
    ok, why, _ = outside.measure({"ground_truth": FILL}, way)
    assert ok, why


@real
def test_a_wrong_program_is_never_said_to_pass():
    assert not outside.measure({"ground_truth": FILL.replace("a[i] := v;", "a[i] := v + 1;")}, "given")[0]


def proven(source):
    made, _, outcome = complete.complete(source, "", TABLE, WORDS)
    assert outcome.verdict.ok, made
    return made


@real
@pytest.mark.parametrize("source, line", [
    # 自分を呼び出す関数の番号が、終わりへ進む
    ("lunaja sumu(sa: semuna<numa>, i: numa): numa nijo 0 <= i <= |sa|\n{ ipu i == |sa| { 0 } otepi { sa[i] + sumu(sa, i + 1) } }\n"
     "mutosa ano(sa: semuna<numa>) leta (nu: numa) kuawo nu == sumu(sa, 0)\n{\n  nu := 0;\n  nekulo i := |sa|;\n"
     "  wailu i > 0\n  {\n    i := i - 1;\n    nu := nu + sa[i];\n  }\n}\n", "tekupo |sa| - i"),
    # 番号と、そこの値を、いっしょに持つ
    ("mutosa ano(sa: semuna<numa>) leta (i: numa) nijo |sa| > 0 kuawo 0 <= i < |sa| kuawo epule ju: 0..|sa| { sa[ju] <= sa[i] }\n{\n"
     "  i := 0;\n  nekulo nu := sa[0];\n  nekulo koto := 1;\n  wailu koto < |sa|\n  {\n    ipu sa[koto] > nu {\n      nu := sa[koto];\n"
     "      i := koto;\n    }\n    koto := koto + 1;\n  }\n}\n", "aloi sa[i] == nu"),
    # 番号だけで決まる値を書いていく。並んでいることは、そこから出る
    ("mutosa ano(sa: semuna<numa>) leta (nue: semuna<numa>) kuawo epule i: 0..|nue|, ju: i..|nue| { nue[i] <= nue[ju] }\n{\n"
     "  nue := sa;\n  nekulo koto := 0;\n  wailu koto < |nue|\n  {\n    nue[koto] := koto;\n    koto := koto + 1;\n  }\n}\n", "== pusi }"),
])
def test_forms_found_from_outside_programs(source, line):
    assert line in proven(source)


@real
def test_a_called_procedure_is_completed_first():
    """呼ぶ側が先に書いてあっても、呼ばれる側から手がかりを足す。"""
    count = "mutosa {}(nu: numa) leta (la: numa) nijo nu >= 0 kuawo la == {}\n{{\n  la := 0;\n  wailu la != {}\n  {{\n    {}la := la + 1;\n  }}\n}}\n"
    source = count.format("ano", "nu", "nu", "nekulo ka := 0;\n    ka := pate(la);\n    ") + count.format("pate", "nu", "nu", "")
    assert proven(source).count("aloi") >= 2


def test_order_between_neighbours_becomes_order_between_any_two():
    program = parse("mutosa ano(sa: semuna<numa>) leta (nu: numa) kuawo epule i: 1..|sa| { sa[i - 1] <= sa[i] } { nu := 0; }")
    [m] = program.items
    assert unparse(invariants.in_order(m.clauses[0].expr, translate(program).types["ano"])) == "epule i: 0..|sa|, u: i + 1..|sa| { sa[i] <= sa[u] }"


def test_a_condition_is_restated_when_a_sentence_has_no_parentheses():
    [m] = parse("mutosa ano(sa: semuna<numa>, nu: numa) leta (la: numa)\n"
                "  kuawo epule i: 0..|sa| { ipu sa[i] < 0 { la > sa[i] } otepi { la >= nu } }\n{ la := 0; }").items
    said = sentence.write_all(m.clauses[0].expr)
    assert len(said) == 2 and all(x.startswith("pote epule") for x in said)


def test_a_procedure_that_calls_itself_forever_does_not_break_the_tool():
    program = parse("mutosa ano(nu: numa) leta (la: numa) kuawo la == nu { la := ano(nu); }")
    with pytest.raises(Budget):
        Runner(program).call("ano", (1,))


@real
def test_the_search_stops_when_time_is_up(monkeypatch):
    """時間を使い切ったら、手がかりを探すのをやめる。証明できない文は足さないので、嘘にはならない。"""
    monkeypatch.setattr(complete, "LONGEST", -1)
    source, prose = outside.stripped(dafny_import.convert(FILL)[0])
    _, spoken, _ = complete.complete(source, prose, TABLE, WORDS)
    assert invariants.until is None and all(not x.line and x.status != "proven" for x in spoken if "epule" in x.text)
