"""文に印を付ける試作（logilang/trial/speech.py）の試験。

いちばん大事なのは、証明と結びつかない文に「証明済み」が付かないこと。数の多い確かめは tests/fuzz_speech.py にある。
"""

import csv
import shutil
from pathlib import Path

import break_examples
import fuzz_speech
import pytest

from logilang import evaluate, keywords
from logilang.errors import LogiError
from logilang.trial import parser, speech

ROOT = Path(__file__).resolve().parent.parent
OK = ROOT / "logilang" / "examples" / "ok"
TABLE, WORDS = keywords.load(), keywords.load_marks()
P, A, U = (WORDS[k] for k in ("proven", "assumed", "unchecked"))
SEARCH = (OK / "10_satuso.logi").read_text(encoding="utf-8")


def linked(text, program, forbidden=frozenset()):
    found = speech.split(text, WORDS)
    for x in found:
        speech.link(x, text, program, TABLE, forbidden)
    return found


def test_ordinary_sentences_are_never_linked():
    """例文集の文は、手順の段落に置いて「証明済み」と書いても、プログラムの条件とは読まれない。"""
    with (ROOT / "corpus" / "examples.csv").open(newline="", encoding="utf-8") as f:
        said = [r["logi"][:-1] for r in csv.DictReader(f) if r["logi"].endswith(".") and r["logi"].count(".") == 1]
    text = "satuso:\n" + "".join(f"{x} {P}.\n" for x in said if ":" not in x and "/" not in x)
    found = linked(text, parser.parse(SEARCH, TABLE))
    assert len(found) > 120
    assert all(x.expr is None and x.why and x.status == "unchecked" and x.claim == "proven" for x in found)


def test_pronouns_are_not_program_values():
    """li pio lone は「彼は間違っている」。li という名前の値があっても、プログラムの話とは読まない。"""
    program = parser.parse("mutosa a(li: pemija) leta (u: pemija) kuawo u == li { u := li; }", TABLE)
    text = f"a:\nli pio lone {P}.\nu pio tulue {P}.\n"
    assert [x.expr is None for x in linked(text, program, speech.pronouns())] == [True, False]


def test_positions_and_headings():
    text = f"mi ito apa.\n// posipa pio lone.\nsatuso:\n  posipa pio seme tote ni {U}. |pona_semuna[0..1]| pio seme tote pa.\n"
    a, b, c = linked(text, parser.parse(SEARCH, TABLE))
    assert (a.method, b.method, c.method) == (None, "satuso", "satuso")
    assert (b.pos.line, b.pos.col, b.expr.operands[0].pos.col) == (4, 3, 3)
    assert (a.expr is None, b.expr is None, c.expr is None) == (True, False, False)


@pytest.mark.parametrize("text, words", [
    (f"mi {P} ito apa.", "文の終わりに1つだけ"), (f"mi ito apa {U} {P}.", "文の終わりに1つだけ"),
    ("mi ito apa", "終わりの記号"), (f"tu ito apa ka {P}?", "「.」で終わる文だけ"),
])
def test_marks_go_only_at_the_end(text, words):
    with pytest.raises(LogiError, match=words):
        speech.split(text, WORDS)


def test_marks_are_rewritten_and_plain_sentences_are_left_alone():
    text = f"mi ito apa.\nmi ito apa {P}.\nsatuso:\n  posipa pio seme tote ni.\n"
    found = linked(text, parser.parse(SEARCH, TABLE))
    assert speech.write_marks(text, found, WORDS) == f"mi ito apa.\nmi ito apa {U}.\nsatuso:\n  posipa pio seme tote ni {U}.\n"


def test_spoken_contracts_mean_the_same():
    """読み上げた文を読み直すと、もとの条件と同じ意味になる。文にできないのは、例題では1つだけ。"""
    said = missing = 0
    for path in sorted(OK.glob("*.logi")):
        program = parser.parse(path.read_text(encoding="utf-8"), TABLE)
        e = evaluate.Evaluator(program, 10**7)
        text = speech.say(program, fuzz_speech._Everything(program), WORDS)
        missing += text.count("文にできない")
        conditions = {c.pos: c for c in program.conditions}
        for m in program.items:
            mine = [conditions[c.pos].expr for c in m.clauses if c.kind in ("requires", "ensures")] if hasattr(m, "results") else []
            again = [x.expr for x in linked(text, program) if x.method == m.name]
            if len(again) != len(mine):
                continue                                  # 文にできない条件のある手順
            for a, b in zip(mine, again):
                said += 1
                for values in fuzz_speech.product(*[break_examples.SMALL[p.type][:6] for p in m.params + m.results]):
                    env = dict(zip([p.name for p in m.params + m.results], values))
                    assert e.holds([a], env) == e.holds([b], env), (path, env)
    assert said >= 25 and missing == 1


# --- 本物の Dafny ---

real = pytest.mark.skipif(shutil.which("dafny") is None, reason="dafny が入っていない")


def marks(text, source=SEARCH):
    return [(x.status, x.why) for x in speech.judge(parser.parse(source, TABLE), TABLE, text, WORDS)]


ORDER = f"satuso:\napano(pona_semuna) pio tulue {A}.\n"
FIRST = f"ipu posipa pio moli lase tanute ni, pona_semuna[0] pio moli sumole tanute talosa_numa {P}.\n"


@real
def test_a_sentence_is_proven_only_by_the_contract():
    text = (ROOT / "logilang" / "trial" / "examples" / "speech" / "satuso.txt").read_text(encoding="utf-8")
    found = marks(text)
    assert [st for st, _ in found] == ["unchecked", "assumed", "proven", "proven", "unchecked", "unchecked"]
    assert "契約は守られているのに" in found[4][1]             # 見つかったとは限らない。具体的な例つき
    assert "条件として読めない" in found[5][1]


@real
def test_unsaid_and_contradictory_assumptions():
    [(status, why)] = marks("satuso:\n" + FIRST)
    assert status == "unchecked" and "前提を言っていない: apano(pona_semuna) pio tulue" in why
    *_, (status, why) = marks(ORDER + f"posipa pio moli sumole tanute ni {A}.\n" + FIRST)
    assert status == "unchecked" and "矛盾" in why


@real
def test_a_broken_program_proves_no_sentence():
    broken = SEARCH.replace("enapa := mitula;", "enapa := mitula + 1;")
    assert broken != SEARCH
    assert [st for st, _ in marks(ORDER + FIRST, broken)] == ["assumed", "unchecked"]


@real
def test_assumptions_inside_the_program_show_in_the_sentence():
    source = f"mutosa a(i: numa) leta (leta_numa: numa) kuawo leta_numa > 0 {{ jejo i > 0 {A}; leta_numa := i; }}"
    assert [st for st, _ in marks(f"a:\nleta_numa pio moli lase tanute ni {P}.\n", source)] == ["assumed"]


@real
def test_truisms_are_pointed_out():
    [found] = speech.judge(parser.parse("mutosa a() leta (leta_numa: numa) kuawo leta_numa == 1 { leta_numa := 1; }", TABLE), TABLE,
                           f"a:\nleta_numa pio seme tote leta_numa {P}.\n", WORDS)
    assert found.status == "proven" and "何も言っていない" in found.notes[0]


@real
def test_a_wrong_function_proves_nothing_about_itself():
    """関数の結果の条件が間違っていると、それを使う文も通ってしまう。関数のほうの誤りを見て、認めない。"""
    source = ("lunaja koto(i: numa): numa kuawo koto(i) == i + 1 { i }\n"
              "mutosa a() leta (leta_numa: numa) kuawo leta_numa == 1 { leta_numa := 1; }")
    assert [st for st, _ in marks(f"a:\nkoto(leta_numa) pio seme tote 2 {P}.\n", source)] == ["unchecked"]
