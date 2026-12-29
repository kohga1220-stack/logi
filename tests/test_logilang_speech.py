"""文に印を付ける試作（logilang/trial/speech.py）の試験。

いちばん大事なのは、証明と結びつかない文に「証明済み」が付かないこと。数の多い確かめは tests/fuzz_speech.py にある。
"""

import csv
import re
import shutil
from pathlib import Path

import break_examples
import fuzz_speech
import pytest

from logilang import evaluate, keywords
from logilang.errors import LogiError
from logilang.trial import parser, sentence, speech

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
    """読み上げた文を読み直すと、もとの条件と同じ意味になる。文にできない条件は、例題にはない。"""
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
            pairs = [([a], [b]) for a, b in zip(mine, again)] if len(again) == len(mine) else [(mine, again)]     # 1つの条件を2文に分けたとき
            for a, b in pairs:
                said += 1
                for values in fuzz_speech.product(*[break_examples.values(p.type)[:6] for p in m.params + m.results]):
                    env = dict(zip([p.name for p in m.params + m.results], values))
                    assert e.holds(a, env) == e.holds(b, env), (path, env)
    assert said >= 25 and missing == 0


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
    assert "動かすと破れる: pona_semuna = [0]" in found[4][1]             # 見つかったとは限らない。具体的な例つき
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
    [_, (status, why)] = marks(ORDER + FIRST, SEARCH.replace("posipa := 0;", "posipa := 1;"))
    assert status == "unchecked" and "先にプログラムを直す" in why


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


@real
def test_a_missing_condition_is_offered_as_a_line():
    """正しいのに契約から言えない文には、足せば通る1行を示す。先に要る条件は、最初に足すと言う。"""
    source = SEARCH.replace("  kuawo 0 <= posipa <= |pona_semuna|\n", "")
    assert source != SEARCH
    [_, (status, why)] = marks(ORDER + f"ni no pio moli lase tanute posipa e posipa no pio moli lase tanute |pona_semuna| {P}.\n", source)
    assert status == "unchecked"
    assert "結果の条件の最初に次の1行を足すと、検証を通る: kuawo 0 <= posipa && posipa <= |pona_semuna|" in why


@real
def test_true_but_unprovable_is_not_called_wrong_or_easy():
    source = ("lunaja totala(i: numa): numa nijo i >= 0 { ipu i == 0 { 0 } otepi { totala(i - 1) + i } }\n"
              "mutosa a(i: numa) leta (leta_numa: numa) nijo i >= 0 { leta_numa := 2 * totala(i); }")
    [_, (status, why)] = marks(f"a:\ni no pio moli sumole tanute ni {A}.\nleta_numa pio seme tote i * (i + 1) {P}.\n", source)
    assert status == "unchecked" and "契約に足しても証明は通らない" in why


@real
def test_a_whole_contract_is_built_from_prose():
    """契約が空でも、文章の行を合わせると通る。間違った文は、まざらない。"""
    source = re.sub(r"  kuawo .*\n", "", SEARCH)
    first, second, *_ = [c.expr for c in parser.parse(SEARCH, TABLE).conditions if c.kind == "ensures"]
    text = ORDER + f"{sentence.write(second)} {P}.\n{sentence.write(first)} {P}.\nposipa pio moli lase tanute |pona_semuna| {P}.\n"
    whys = [why for _, why in marks(text, source)][1:]
    assert ["検証を通る" in w for w in whys] == [True, True, False], whys
    assert whys[2].startswith("間違い。動かすと破れる")


@real
def test_an_unread_assumption_is_never_dropped_in_silence():
    """仮定が読めないとき、その仮定なしの反例を、ただの「間違い」とは言わない。つながらない語も名指しする。"""
    source = "mutosa a(i: numa) leta (leta_numa: numa) { leta_numa := i; }"
    [(_, unread), (_, why)] = marks(f"a:\ni pio seme tote ni eo i pio seme tote 1 {A}.\nleta_numa no pio moli sumole tanute ni {P}.\n", source)
    assert "「eo」の前後が、つながりません" in unread
    assert why.startswith("2行目の仮定が読めないので、その仮定なしで調べた。間違い。動かすと破れる")


@real
def test_a_program_that_never_stops_is_named():
    """番号を進め忘れたくり返し。「破れる例は見つからない」ではなく、止まらない引数を言う。"""
    source = """mutosa koto(sa: semuna<numa>) leta (nue: numa) {
  nue := 0;
  wailu nue < |sa| { nue := nue + 0; }
}"""
    [(status, why)] = marks(f"koto:\nnue pio seme tote |sa| {P}.\n", source)
    assert status == "unchecked" and why == "「koto」そのものが、長く動かしても終わらない（sa = [0] のとき）。止まらないのかもしれない。先にプログラムを見直す"
