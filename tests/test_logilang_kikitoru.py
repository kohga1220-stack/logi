"""決まった言い方の日本語を、条件として読む（logilang/trial/kikitoru.py）。

1. 読み返し（nihongo.py）の日本語を読み直して、もう一度読み返すと、同じ日本語になる。nihongo.py のテストで、違う意味の条件は違う日本語になると確かめてあるので、これで意味も保たれる。
2. 読み返しにない言い方は、書いた条件と、たくさんの値で同じ真偽になるかを確かめる。
3. 読めないものは、当て推量をせずに断る。
"""

import random
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "tests"))

import test_logilang_nihongo as back                                  # noqa: E402

from logilang import keywords                                         # noqa: E402
from logilang.errors import LogiError                                 # noqa: E402
from logilang.invariants import NOWHERE                               # noqa: E402
from logilang.trial import complete, dialogue, kikitoru, nihongo, speech                          # noqa: E402
from logilang.trial.parser import TrialParser, parse                  # noqa: E402

TABLE, MARKS = keywords.load(), keywords.load_marks()
PROGRAM = parse("lunaja lula(ka: numa): pemija { ka % 2 == 1 }\n"
                "mutosa a(sa: semuna<numa>, su: semuna<numa>, ila: numa) leta (leta_ila: pemija, po: semuna<numa>) { leta_ila := tulue; po := sa; }", TABLE)


def term(text):
    parser = TrialParser(text, TABLE)
    e = parser.sum()
    assert parser.tok.kind == "end", text
    return e


@pytest.mark.parametrize("part", range(4))
def test_reading_the_japanese_back_gives_the_same_japanese(part):
    conditions = back.conditions()[part::4]
    assert len(conditions) > 200
    for c in conditions:
        said = nihongo.say(back.read(c))
        assert nihongo.say(kikitoru.understand(said + "。", term, NOWHERE)) == said, c


SAYINGS = [
    ("sa の中の値は、すべて 0 より大きい。", "epule i: 0..|sa| { sa[i] > 0 }"),
    ("sa の中のすべての数は、su の中にある。", "epule i: 0..|sa| { alo u: 0..|su| { su[u] == sa[i] } }"),
    ("sa の要素は、すべて違う。", "epule i: 0..|sa|, u: i + 1..|sa| { sa[i] != sa[u] }"),
    ("sa の中の数は全部 ila 以下です。", "epule i: 0..|sa| { sa[i] <= ila }"),
    ("ila は sa の中に含まれる。", "alo i: 0..|sa| { sa[i] == ila }"),
    ("もし ila が 0 より大きいなら、leta_ila は真。", "ila > 0 ==> leta_ila"),
    ("leta_ila が真なのは、ila が sa の中にあるときだけ。", "leta_ila == (alo i: 0..|sa| { sa[i] == ila })"),
    ("sa は空、または、po の最初の値は 0。", "|sa| == 0 || po[0] == 0"),
    ("sa が空ではないとき、sa の最後の要素は ila と同じ。", "|sa| > 0 ==> sa[|sa| - 1] == ila"),
    ("ila は 3。", "ila == 3"), ("ila は 0 ではない。", "ila != 0"), ("ila は 0 か 1。", "ila == 0 || ila == 1"),
    ("ila は、sa の中のどの値よりも大きい。", "epule i: 0..|sa| { ila > sa[i] }"),
    ("sa の中のどの値も、su の中のどの値より小さい。", "epule i: 0..|sa| { epule u: 0..|su| { sa[i] < su[u] } }"),
    ("ila は sa の中にあり、su の中にない。", "(alo i: 0..|sa| { sa[i] == ila }) && !(alo i: 0..|su| { su[i] == ila })"),
    ("sa が空のときは、ila は 0 と等しい。", "|sa| == 0 ==> ila == 0"),
    ("sa は昇順に並んでいる。", "epule i: 0..|sa|, u: i + 1..|sa| { sa[i] <= sa[u] }"),
    ("ila は、sa の長さの 2 倍より大きい。", "ila > 2 * |sa|"), ("もしsaの長さが1より大きいなら、saの最初の値は0。", "|sa| > 1 ==> sa[0] == 0"),
    ("ila は、sa の最大の値。", "(alo i: 0..|sa| { sa[i] == ila }) && epule i: 0..|sa| { ila >= sa[i] }"),
    ("ila は sa の中で一番小さい。", "(alo i: 0..|sa| { sa[i] == ila }) && epule i: 0..|sa| { ila <= sa[i] }"),
    ("sa に重複はない。", "epule i: 0..|sa|, u: i + 1..|sa| { sa[i] != sa[u] }"), ("sa には同じ値がない。", "epule i: 0..|sa|, u: i + 1..|sa| { sa[i] != sa[u] }"),
    ("sa に ila が入っている。", "alo i: 0..|sa| { sa[i] == ila }"), ("もし sa に ila がないなら、leta_ila は真。", "(!alo i: 0..|sa| { sa[i] == ila }) ==> leta_ila"), ("sa に ila はない。", "!alo i: 0..|sa| { sa[i] == ila }"),
    ("ｉｌａ は ３ より小さい。", "ila < 3"),
    ("sa は空ではない、かつ、「もし ila が 0 なら、leta_ila は真」。", "|sa| > 0 && (ila == 0 ==> leta_ila)"),
    ("ila は偶数。", "ila == 0 || ila == 2"), ("ila は奇数。", "!(ila == 0 || ila == 2)"),
    ("sa の中のある値が 0 より小さい。", "alo i: 0..|sa| { sa[i] < 0 }"),
    ("po は、sa を逆順にしたもの。", "|po| == |sa| && epule i: 0..|sa| { po[i] == sa[|sa| - 1 - i] }"),
    ("sa の中の数がすべて 1 以下で 0 以上のとき、leta_ila は真。", "(epule i: 0..|sa| { 0 <= sa[i] <= 1 }) ==> leta_ila"),
    ("ila は 1 以上で、sa の長さ以下。", "1 <= ila <= |sa|"),
]


@pytest.mark.parametrize("japanese, condition", SAYINGS)
def test_other_ways_of_saying_it_mean_what_they_should(japanese, condition):
    ours, meant = kikitoru.understand(japanese, term, NOWHERE), back.read(condition)
    numbers, seen = random.Random(7), set()
    for _ in range(400):
        env = {x: [numbers.randrange(-1, 4) for _ in range(numbers.randrange(0, 4))] for x in ("sa", "su", "po")}
        env |= {"ila": numbers.randrange(-1, 4), "leta_ila": numbers.random() < 0.5}
        try:
            right = back.holds(meant, env)
        except IndexError:
            continue                                       # 空の表の、最初の値
        assert back.holds(ours, env) == right, env
        seen.add(right)
    assert seen == {True, False}


def test_questions():
    turned = kikitoru.to_logi("a:\nila は 0 より大きいか？\nila は 0 か 1 ですか？\nila は sa の中にあるか。\n", PROGRAM, TABLE, MARKS)
    assert turned.split("\n") == ["a:", "ila pio moli lase tanute ni ka?", "ila pio seme tote ni o ila pio seme tote pa ka?",
                                  "i ta sa[i] pio seme tote ila alo inute 0..|sa| ka?", ""]
    two = kikitoru.to_logi("ila は sa の最大の値ですか？", PROGRAM, TABLE, MARKS)                 # 中にあるか、と、どの値以上か
    assert two.count(" ka?") == 2 and two.startswith("i ta sa[i] pio seme tote ila")


def test_answers_in_japanese():
    answer = lambda kind, *said, because=(): dialogue.Answer(speech.Spoken("ila pio ni", NOWHERE, "a", None, (0, 0)), kind, list(said), list(because))      # noqa: E731
    lines = lambda a: dialogue.in_japanese(a, PROGRAM, TABLE)      # noqa: E731
    assert lines(answer("yes", ("ila pio moli lase tanute ni", "proven"), because=["|sa| pio moli lase tanute ni"])) == [
        "  → はい。ila は 0 より大きい。［証明済み］", "     なぜなら: sa は空ではない。［仮定］"]
    assert lines(answer("no", ("ila no pio moli lase tanute ni", "proven"))) == ["  → いいえ。ila は 0 以下。［証明済み］"]
    assert lines(answer("both", ("ila pio ni", "unchecked"), ("ila no pio ni", "unchecked"))) == [
        "  → 場合による。", "     ila は 0 と同じ。［動かして見つけた例］", "     ila は 0 と違う。［動かして見つけた例］"]
    assert lines(answer("unknown")) == ["  → 分からない。"]


def test_the_requests_written_in_japanese_are_all_read():
    """人が書いた頼みごと（25巡目の題材）を日本語にした103文。元の条件と同じ意味かは、tests/requests.py nihongo で確かめる（題材はリポジトリにない）。"""
    files = sorted((ROOT / "tests" / "requests" / "nihongo").glob("*.txt"))
    lines = [line for f in files for line in f.read_text(encoding="utf-8").splitlines()[1:]]
    assert (len(files), len(lines)) == (38, 103)
    for line in lines:
        kikitoru.to_logi(line, PROGRAM, TABLE, MARKS)


def test_adjectives_the_user_made():
    for japanese, condition in (("ila は lula", "lula(ila)"), ("ila は lula ではない", "!lula(ila)"), ("sa の中のどの値 x についても、「x は lula ではない、または、x は、su の中にある」", None)):
        e = kikitoru.understand(japanese, term, NOWHERE, {"lula"})
        assert nihongo.say(e).replace("「", "").replace("」", "") == japanese.replace("「", "").replace("」", "")
        assert condition is None or nihongo.say(back.read(condition)) == japanese
    assert kikitoru.to_logi("ila は lula。", PROGRAM, TABLE, MARKS) == "lula(ila) pio tulue pulonu."
    assert kikitoru.to_logi("sa の中の lula な数は、すべて po の中にある。", PROGRAM, TABLE, MARKS) == (
        "pote epule i inute 0..|sa|, ipu lula(sa[i]) pio tulue, u ta po[u] pio seme tote sa[i] alo inute 0..|po| pulonu.")


def test_assumptions_are_marked_as_assumed_and_other_lines_stay():
    text = "a:\n前もって要ること: sa は空ではない。\n約束: po は sa と同じ。\nila pio pe pulonu.\n// 日本語の注\n"
    assert kikitoru.to_logi(text, PROGRAM, TABLE, MARKS).split("\n") == [
        "a:", f"|sa| pio moli lase tanute ni {MARKS['assumed']}.", f"po pio seme tote sa {MARKS['proven']}.", "ila pio pe pulonu.", "// 日本語の注", ""]


@pytest.mark.parametrize("japanese", [
    "sa の中の値は 0 より大きい。",                      # 「すべて」か「ある」か、書いていない
    "sa の中の lula な値は、0 より大きい。",
    "ila は 3 + ila の 2 倍。",                            # 3 + (ila の 2 倍) か、(3 + ila) の 2 倍か、分からない
    "sa は空ではない、かつ、もし ila が 0 なら、leta_ila は真。",
    "ila は 0 より大きくない。", "sa の中の値は、すべて su の中にあるわけではない。",
    "sa をきれいに並べる。", "sa の合計は 10。", "ila は大きい。", "ila は、とても 0 より大きい。", "「ila は 0。", "ila は 0 と同じ、または、ila は 1 と同じ、のとき、sa は空、なら。",
])
def test_what_is_not_clear_is_refused(japanese):
    with pytest.raises(LogiError):
        kikitoru.to_logi(japanese, PROGRAM, TABLE, MARKS)


def program_with(program, prose):
    spoken = speech.split(prose, MARKS)
    for x in spoken:
        speech.link(x, prose, program, TABLE, speech.pronouns())
    return [nihongo.say(speech.plain(x.expr)) for x in spoken]


def test_what_is_inside_quotes_is_not_touched():
    text = "ila は 0。 // 日本語の注\nle の中に '、' がある。\nle の中の文字は、すべて 'x'。\nle は \"。もし 値\" と同じ。\n"
    assert kikitoru.to_logi(text, PROGRAM, TABLE, MARKS).split("\n") == [
        f"ila pio seme tote ni {MARKS['proven']}.", f"i ta le[i] pio seme tote '、' alo inute 0..|le| {MARKS['proven']}.",
        f"pote epule i inute 0..|le|, le[i] pio seme tote 'x' {MARKS['proven']}.", f"le pio seme tote \"。もし 値\" {MARKS['proven']}.", ""]


def test_every_example_of_a_way_to_say_it_is_read():
    for e in kikitoru.EXAMPLES:
        kikitoru.understand(e, term, NOWHERE)


def test_when_it_is_not_read_similar_ways_are_shown():
    with pytest.raises(LogiError) as e:
        kikitoru.to_logi("sa の数字が小さいほうから順に並んでいる。", PROGRAM, TABLE, MARKS)
    assert "sa は小さい順に並んでいる。" in e.value.message
    with pytest.raises(LogiError, match="「すべて」か「ある値が」か"):
        kikitoru.to_logi("sa の中の値は 0 より大きい。", PROGRAM, TABLE, MARKS)


def test_and_binds_tighter_than_or_and_brackets_change_it():
    say = lambda t: nihongo.say(kikitoru.understand(t, term, NOWHERE))      # noqa: E731
    a, b, c = "ila は 0 と同じ", "sa は空", "su は空"
    assert say(f"{a}、または、{b}、かつ、{c}") == say(f"{a}、または、「{b}、かつ、{c}」")
    assert say(f"「{a}、または、{b}」、かつ、{c}") != say(f"{a}、または、{b}、かつ、{c}")


def test_the_example_becomes_the_same_program_as_the_logi_sentences():
    """例の日本語3行は、Logi の文3つと同じ条件になる（証明は test_logilang_everyday.py が、Logi の文のほうで確かめる）。"""
    here = ROOT / "logilang" / "trial" / "examples" / "prose"
    program = parse((here / "sutape.logi").read_text(encoding="utf-8"), TABLE)
    logi = kikitoru.to_logi((here / "nihongo.txt").read_text(encoding="utf-8"), program, TABLE, MARKS)
    given = [program_with(program, text) for text in (logi, (here / "sutape.txt").read_text(encoding="utf-8"))]
    assert given[0] == given[1] and len(given[0]) == 3
    out = subprocess.run([sys.executable, "-m", "logilang.trial", "logi", str(here / "sutape.logi"), str(here / "nihongo.txt")], capture_output=True, text=True, cwd=ROOT)
    assert (out.returncode, out.stdout) == (0, logi)


@pytest.mark.skipif(not shutil.which("dafny"), reason="Dafny がない")
def test_a_law_said_in_japanese_is_proven_with_a_lemma_the_tool_finds():
    """中身が空の補題について、日本語の1文だけから、足りない補題を考えて証明する。間違った文は、証明しない。"""
    here = ROOT / "logilang" / "trial" / "examples" / "prose"
    source = (here / "ojosa_ojosa.logi").read_text(encoding="utf-8")

    def done(prose):
        return complete.complete(source, kikitoru.to_logi(prose, parse(source, TABLE), TABLE, MARKS), TABLE, MARKS)
    made, [said], outcome = done((here / "ojosa_ojosa.txt").read_text(encoding="utf-8"))
    assert outcome.clean and said.line == "kuawo ojosa(ojosa(sa)) == sa" and made.count("mutosa") == 2 and "ojosa_ojosapa(" in made
    made, [said], _ = done("ojosa_ojosa:\nojosa(sa) は sa と同じ。\n")
    assert not said.line and said.status != "proven" and "kuawo" not in made


@pytest.mark.skipif(not shutil.which("dafny"), reason="Dafny がない")
def test_a_law_that_holds_by_itself_is_kept_so_that_others_can_use_it():
    source = "mutosa ano(ila: numa)\n{\n}\nmutosa ne(ila: numa)\n{\n}\n"
    made, spoken, outcome = complete.complete(source, kikitoru.to_logi("ano:\nila + 1 は ila より大きい。\n", parse(source, TABLE), TABLE, MARKS), TABLE, MARKS)
    assert outcome.verdict.ok and spoken[0].line == "kuawo ila + 1 > ila" and made.count("kuawo") == 1


@pytest.mark.skipif(not shutil.which("dafny"), reason="Dafny がない")
def test_one_japanese_sentence_finds_the_mistake_and_proves_the_corrected_one():
    here = ROOT / "logilang" / "trial" / "examples" / "hajimete"
    prose = (here / "nihongo.txt").read_text(encoding="utf-8")

    def done(name):
        source = (here / name).read_text(encoding="utf-8")
        return complete.complete(source, kikitoru.to_logi(prose, parse(source, TABLE), TABLE, MARKS), TABLE, MARKS)
    _, spoken, _ = done("lase.logi")
    assert any("動かすと破れる" in x.why and "lase_leta = 0" in x.why for x in spoken)
    made, spoken, outcome = done("lase_nue.logi")
    assert outcome.clean and made.count("aloi") >= 2 and all(x.line or x.status == "proven" for x in spoken if x.claim != "assumed")
