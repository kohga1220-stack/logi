"""自分で作る型（sola）、補題、「どの値でも」（_）、証明と補題を道具が探すこと。"""

import random
import shutil
from pathlib import Path

import pytest

from logilang import contracts, discover, keywords, kinds, proofs, to_dafny
from logilang import syntax as s
from logilang.errors import LogiError
from logilang.evaluate import Runner
from logilang.parser import parse
from logilang.trial import complete
from logilang.unparse import unparse

TABLE = keywords.load()
real = pytest.mark.skipif(shutil.which("dafny") is None, reason="dafny が入っていない")
LIST = """
sola saluna<ta> = eme | konimo(pusi: ta, nete: saluna<ta>);
lunaja ano<ta>(a: saluna<ta>, i: saluna<ta>): saluna<ta> { ipu a.eme? { i } otepi { konimo(a.pusi, ano(a.nete, i)) } }
lunaja ojosa<ta>(a: saluna<ta>): saluna<ta> { ipu a.eme? { eme } otepi { ano(ojosa(a.nete), konimo(a.pusi, eme)) } }
"""
TWICE = """mutosa ojosa_ojosa<ta>(a: saluna<ta>)
  kuawo ojosa(ojosa(a)) == a
{
}
"""
WRONG = """mutosa ojosa_ano<ta>(a: saluna<ta>, i: saluna<ta>)
  kuawo ojosa(ano(a, i)) == ano(ojosa(a), ojosa(i))
{
}
"""


def dafny(source):
    return " ".join(to_dafny.translate(parse(source, TABLE), TABLE).text.split())


def refused(source, words):
    with pytest.raises(LogiError, match=words):
        to_dafny.translate(parse(source, TABLE), TABLE)


# --- 型 ---

def test_datatype_becomes_a_dafny_datatype():
    text = dafny(LIST)
    assert "datatype saluna<ta> = eme | konimo(pusi: ta, nete: saluna<ta>)" in text
    assert "if a.eme? then" in text


@pytest.mark.parametrize("source, words", [
    ("sola saluna = eme | eme;", "eme"),
    ("sola saluna = eme; mutosa puwoja() { nekulo a := konimo(1); }", "konimo"),
    (LIST + "mutosa kuna(a: saluna<numa>) leta (e: numa) { e := a.lite; }", "lite"),
    (LIST + "mutosa kuna(a: saluna<numa>) leta (e: pemija) { e := a.lite?; }", "lite"),
    (LIST + "mutosa kuna() leta (e: saluna<numa>) { e := konimo(tulue, eme); }", "numa"),
    (LIST + "mutosa kuna() leta (e: saluna<numa>) { e := konimo(1); }", "個"),
    ("sola pite = ito(ila: pemija); mutosa puwoja() { mowo ito(tulue); }", "見せられません"),
])
def test_bad_types_are_refused(source, words):
    refused(source, words)


def test_datatype_values_in_the_evaluator():
    program = parse(LIST + """mutosa kuna(a: saluna<numa>) leta (e: saluna<numa>, i: numa) {
      e := ojosa(a); i := 0; ipu a.konimo? { i := a.pusi; } }""", TABLE)
    contracts.learn(program)
    empty = kinds.Value("eme", ())
    two = kinds.Value("konimo", (1, kinds.Value("konimo", (2, empty))))
    back = kinds.Value("konimo", (2, kinds.Value("konimo", (1, empty))))
    assert list(Runner(program).call("kuna", [two])) == [back, 1]
    assert list(Runner(program).call("kuna", [empty])) == [empty, 0]


def test_random_values_have_the_right_shape():
    parse_and_learn(LIST)
    r = random.Random(3)
    values = [contracts.larger("@saluna<int>", r) for _ in range(50)]
    assert {v.form for v in values} == {"eme", "konimo"}
    assert all(v.form == "eme" or isinstance(kinds.part(v, "pusi"), int) for v in values)
    assert kinds.recursive("@saluna<int>") == [("konimo", "nete")]


def parse_and_learn(source):
    program = parse(source, TABLE)
    contracts.learn(program)
    return program


@pytest.mark.parametrize("text", ["konimo(1, eme)", "a.nete.konimo?", "a.pusi + 1", "(ipu a.eme? { a } otepi { a.nete }).eme?"])
def test_unparse_round_trip(text):
    program = parse(LIST + f"mutosa kuna(a: saluna<numa>) {{ jejo {text}; }}", TABLE)
    e = program.conditions[0].expr if program.conditions else program.items[-1].body[0].expr
    again = parse(LIST + f"mutosa kuna(a: saluna<numa>) {{ jejo {unparse(e, TABLE)}; }}", TABLE)
    assert unparse(again.items[-1].body[0].expr, TABLE) == unparse(e, TABLE)


# --- 補題 ---

def test_lemma_is_a_method_that_only_proves():
    program = parse(LIST + TWICE + "mutosa kuna() { mowo 1; } mutosa lite(a: numa) kuawo a == a { kuna(); }", TABLE)
    assert to_dafny.lemmas(program, "puwoja") == {"ojosa_ojosa"}                       # 見せる手順と、それを呼ぶ手順は、動かすもの
    assert "lemma ojosa_ojosa<ta>(a: saluna<ta>)" in dafny(LIST + TWICE)


def test_anywhere_becomes_forall():
    text = dafny(LIST + WRONG + "mutosa kuna<ta>(a: saluna<ta>) kuawo a == a { ojosa_ano(_: saluna<ta>, a); }")
    assert "forall a'0: saluna<ta> ensures (ojosa(ano(a'0, a)) == ano(ojosa(a'0), ojosa(a))) { ojosa_ano(a'0, a); }" in text


def test_anywhere_keeps_the_precondition():
    text = dafny("mutosa kuna(a: numa) nijo a > 0 kuawo a >= 1 { } mutosa puwoja() { kuna(_); }")
    assert "forall a'0: int | ((a'0 > 0)) ensures (a'0 >= 1) { kuna(a'0); }" in text


@pytest.mark.parametrize("source, words", [
    (LIST + TWICE + "mutosa puwoja() { ojosa_ojosa(_); }", "型が決まりません"),
    ("mutosa kuna(a: numa) { mowo a; } mutosa puwoja() { kuna(_); }", "補題"),
    ("mutosa kuna(a: numa) kuawo a == a { } mutosa puwoja() { kuna(_, _); }", "個"),
    ("mutosa kuna(a: numa) kuawo a == a { } mutosa puwoja() { kuna(_: pemija); }", "型"),
])
def test_bad_anywhere_is_refused(source, words):
    refused(source, words)


def test_underscore_is_not_a_value():
    with pytest.raises(LogiError):
        parse("mutosa puwoja() { nekulo a := _; }", TABLE)


def test_anywhere_does_nothing_when_run():
    program = parse("mutosa kuna(a: numa) kuawo a == a { } mutosa lite() leta (e: numa) { kuna(_); e := 1; }", TABLE)
    assert list(Runner(program).call("lite", [])) == [1]


# --- 証明を探す ---

@real
def test_anywhere_does_not_prove_a_wrong_sentence():
    wrong = "mutosa ojosa_a<ta>(a: saluna<ta>)\n  kuawo ojosa(a) == a\n{\n}\n"
    source = LIST + wrong + TWICE.replace("{\n}", "{\n  ojosa_a(_: saluna<ta>);\n}")
    assert not complete.checked(source, TABLE).verdict.ok


@real
def test_a_missing_lemma_is_found():
    """「逆の逆は、元のリスト」。Dafny だけでは証明できず、もう1つの補題がいる。"""
    source = LIST + TWICE
    assert not complete.checked(source, TABLE).verdict.ok
    made, _, outcome = complete.complete(source, "", TABLE, keywords.load_marks())
    assert outcome.verdict.ok
    program = parse(made, TABLE)
    assert [i.name for i in program.items][-1] == "ojosa_ojosa" and len(program.items) >= 4
    assert unparse(program.items[-1].clauses[0].expr) == unparse(parse(source, TABLE).items[-1].clauses[0].expr)
    assert all(line in made.split("\n") for line in source.split("\n") if line.strip() not in "{}")


@real
def test_a_wrong_sentence_stays_unproven():
    made, _, outcome = complete.complete(LIST + WRONG, "", TABLE, keywords.load_marks())
    assert not outcome.verdict.ok and made == LIST + WRONG


def test_wrong_sentences_are_given_up_before_searching(monkeypatch):
    monkeypatch.setattr(discover.dafny, "verify", lambda *a, **k: pytest.fail("証明器を呼んだ"))
    program = parse(LIST + WRONG, TABLE)
    assert discover.suggest(program, program.items[-1], TABLE) is None
    assert proofs.suggest(program, program.items[-1], {}, TABLE) is None


def explorer(source):
    program = parse(source, TABLE)
    return discover.Explorer(program, program.items[-1], TABLE)


def test_ideas_are_true_for_small_values():
    e = explorer(LIST + TWICE)
    ideas = [unparse(e.goal(f), TABLE) for f in e.terms()]
    assert len(ideas) == len(set(ideas))
    joined = [i for i in ideas if i.startswith("ojosa(ano(")]
    assert joined                                                                      # つないでから逆にすると…
    assert not any(i in ideas for i in ("ano(ojosa(a), a) == a",))


def test_known_facts_make_ideas_spare():
    e = explorer(LIST + TWICE)
    x = lambda n: s.Name(n, discover.NOWHERE)                                         # noqa: E731
    call = lambda n, *a: s.Call(n, list(a), discover.NOWHERE)                         # noqa: E731
    twice = discover.Fact(x("ka"), call("ojosa", call("ojosa", x("ka"))), [("ka", "@saluna<ta>")], 4)
    four = discover.Fact(x("ka"), call("ojosa", call("ojosa", call("ojosa", call("ojosa", x("ka"))))), [("ka", "@saluna<ta>")], 6)
    assert not e.spare(four)
    e.known = [twice]
    assert e.spare(four)


def test_turning_facts_are_recognised():
    x = lambda n: s.Name(n, discover.NOWHERE)                                         # noqa: E731
    call = lambda n, *a: s.Call(n, list(a), discover.NOWHERE)                         # noqa: E731
    both = [("ka", "int"), ("ki", "int")]
    assert discover.turning(discover.Fact(call("tu", x("ka"), x("ki")), call("tu", x("ki"), x("ka")), both, 6))
    assert not discover.turning(discover.Fact(call("tu", x("ka"), x("ka")), call("tu", x("ki"), x("ka")), both, 6))


def test_example_uses_the_new_forms():
    text = (Path(__file__).resolve().parent.parent / "logilang/examples/ok/14_saluna.logi").read_text(encoding="utf-8")
    program = parse(text, TABLE)
    assert to_dafny.lemmas(program, "puwoja") == {"ojosa_ano", "ojosa_ojosa"}
