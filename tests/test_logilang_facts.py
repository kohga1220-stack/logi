"""関数の性質（補題の代わり）の案。"""

from pathlib import Path

from logilang import facts, keywords
from logilang.trial import complete
from logilang.trial.parser import parse
from logilang.unparse import unparse
from test_logilang import real

ROOT = Path(__file__).resolve().parent.parent
TABLE, WORDS = keywords.load(), keywords.load_marks()


def found(source):
    return {n: [unparse(e, TABLE) for e in es] for n, es in facts.suggest(parse(source, TABLE), TABLE).items()}


@real
def test_only_proven_facts_are_offered():
    """60 で初めて負になる関数。試した値では 0 以上でも、証明できないので案にしない。"""
    sneaky = "lunaja ano(i: numa): numa nijo i >= 0 { ipu i == 0 { 0 } otepi { ipu i == 60 { 0 - 1 } otepi { ano(i - 1) + 1 } } }"
    assert found(sneaky) == {}
    honest = "lunaja ano(i: numa): numa nijo i >= 0 { ipu i == 0 { 0 } otepi { ano(i - 1) + 1 } }"
    assert "ano(i) >= 0" in found(honest)["ano"]


@real
def test_a_formula_is_guessed_and_used():
    """1 から nu までの合計の公式。帰納法が要るので、関数の性質がないと証明できない。要る性質だけが残る。"""
    source, prose = [(ROOT / "tests" / "prose" / f"totala_i.{x}").read_text(encoding="utf-8") for x in ("logi", "txt")]
    made, spoken, outcome = complete.complete(source, prose, TABLE, WORDS)
    assert outcome.verdict.ok and "kuawo ano == totala(nu)" in made
    assert "numa nijo i >= 0\n  kuawo 2 * totala(i) == i * i + i\n{" in made
    assert made.count("kuawo") == 2
    wrong = source.replace("(nu + 1)", "(nu + 2)")
    _, [_, bad], _ = complete.complete(wrong, prose, TABLE, WORDS)
    assert bad.why.startswith("間違い") and not bad.line
