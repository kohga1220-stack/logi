"""問いに Logi で答える試作（logilang/trial/dialogue.py）の試験。証明していない答えに「証明済み」が付かないことを、いちばんに見る。

数の多い確かめは `python tests/fuzz_speech.py ask`。
"""

import shutil
from fractions import Fraction

import pytest

from logilang import keywords
from logilang.trial import dialogue, parser, sentence
from logilang.trial.__main__ import talk
from test_logilang_speech import SEARCH, TABLE, WORDS

real = pytest.mark.skipif(shutil.which("dafny") is None, reason="dafny が入っていない")
P, A, U = (WORDS[k] for k in ("proven", "assumed", "unchecked"))
ASKED = f"""satuso:
apano(pona_semuna) pio tulue {A}.
|pona_semuna| pio moli lase tanute ni {A}.
posipa pio moli lase tanute |pona_semuna| ka?
ipu posipa pio moli lase tanute ni, pona_semuna[0] pio moli sumole tanute talosa_numa ka?
posipa pio seme tote ni ka?
iliu puwoja pio pasute ka?
"""


def ask(source, text):
    return dialogue.ask(parser.parse(source, TABLE), TABLE, text, WORDS)


@real
def test_four_kinds_of_answers():
    no, yes, both, unknown = ask(SEARCH, ASKED)
    assert [x.kind for x in (no, yes, both, unknown)] == ["no", "yes", "both", "unknown"]
    assert no.said == [("posipa no pio moli lase tanute |pona_semuna|", "proven")]
    assert yes.said == [("ipu posipa pio moli lase tanute ni, pona_semuna[0] pio moli sumole tanute talosa_numa", "proven")]
    assert [text.split(", posipa")[1:] != [] for text, _ in both.said] == [True, True]
    assert unknown.said == [] and "条件として読めない" in unknown.why
    # 「長さが0より大きい」は、どちらの答えにも要らない。整列は、手順の前提条件なので外せない
    assert no.because == yes.because == ["apano(pona_semuna) pio tulue"]
    assert no.spare == yes.spare == ["|pona_semuna| pio moli lase tanute ni"]
    shown = dialogue.show(yes, WORDS)
    assert shown.split("\n")[1].startswith("  jesu, ipu posipa") and f"  pikosu apano(pona_semuna) pio tulue {A}." in shown
    assert dialogue.show(unknown, WORDS).split("\n")[1] == f"  mi no mo {U}."


@real
def test_an_answer_never_hides_a_missing_assumption_or_a_wrong_program():
    asked = "satuso:\nipu posipa pio moli lase tanute ni, pona_semuna[0] pio moli sumole tanute talosa_numa ka?\n"
    [found] = ask(SEARCH, asked)                                             # 前提（整列）を言っていない
    assert P not in dialogue.show(found, WORDS) and "前提を言っていない" in found.why
    [found] = ask(SEARCH.replace("enapa := mitula;", "enapa := mitula + 1;"), asked.replace(":\n", f":\napano(pona_semuna) pio tulue {A}.\n", 1))
    assert all(status != "proven" for _, status in found.said)               # 証明できていない手順からは、何も証明済みと言わない


@real
def test_an_answer_that_rests_on_an_assumption_in_the_program_says_so():
    source = f"mutosa a(i: numa) leta (leta_numa: numa) kuawo leta_numa > 0 {{ jejo i > 0 {A}; leta_numa := i; }}"
    [found] = ask(source, "a:\nleta_numa pio moli lase tanute ni ka?\n")
    assert found.kind == "yes" and found.said == [("leta_numa pio moli lase tanute ni", "assumed")]


def test_questions_without_a_procedure_are_not_guessed():
    [found] = dialogue.ask(parser.parse(SEARCH, TABLE), TABLE, "satusa:\nposipa pio seme tote ni ka?\n", WORDS)
    assert found.kind == "unknown" and "「satusa」という手順がない" in found.why
    assert dialogue.ask(parser.parse(SEARCH, TABLE), TABLE, "satuso:\nposipa pio seme tote ni.\n", WORDS) == []


@pytest.mark.parametrize("value, text", [
    (3, "te"), (12, "12"), (-2, "-2"), (Fraction(-3, 2), "-(3.0 / 2.0)"), (Fraction(2), "2.0"), ("a", "'a'"), (("k", "a"), '"ka"'), ((), "[]"), (((1,), ()), "[[1], []]")])
def test_values_are_written_back(value, text):
    assert sentence.write_term(dialogue.literal(value)) == text


@real
def test_command(tmp_path, capsys):
    program, asked = tmp_path / "a.logi", tmp_path / "a.txt"
    program.write_text("mutosa a(i: numa) leta (nue: numa) kuawo nue == i + 1 { nue := i + 1; }", encoding="utf-8")
    asked.write_text("a:\nnue pio moli lase tanute i ka?\n", encoding="utf-8")
    assert talk("ask", [str(program), str(asked)]) == 0
    assert capsys.readouterr().out == f"nue pio moli lase tanute i ka?\n  jesu, nue pio moli lase tanute i {P}.\n"
    assert keywords.load_marks() == WORDS
