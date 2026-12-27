"""試作（logilang/trial）の試験。条件を Logi の文で書く形。"""

import csv
import re
import shutil
from concurrent.futures import ThreadPoolExecutor
from itertools import product
from pathlib import Path

import logilang_random
import pytest

from logilang import check, evaluate, keywords
from logilang import syntax as s
from logilang.__main__ import main
from logilang.errors import LogiError
from logilang.parser import parse
from logilang.to_dafny import translate
from logilang.trial import ambiguity, compare, parser, sentence

ROOT = Path(__file__).resolve().parent.parent
HERE = ROOT / "logilang" / "trial" / "examples"
TABLE = keywords.load()


def read(text):
    """条件1つ（式か文）を読む。"""
    return parser.parse(f"mutosa a(i: numa, u: numa, ka: pemija) {{ jejo{text} }}").conditions[0].expr


# --- 文で書く条件 ---

def test_sentence_words_are_dictionary_words():
    with (ROOT / "dictionary" / "final.csv").open(newline="", encoding="utf-8") as f:
        active = {r["regenerated"] for r in csv.DictReader(f) if r["status"] == "active"}
    assert sentence.RESERVED | {"ipu", "tulue", "lone"} <= active


@pytest.mark.parametrize("text, expression", [
    ("i pio moli lase tanute ni", "i > 0"),
    ("i no pio moli sumole tanute u + 1", "!(i < u + 1)"),
    ("ka pio tulue", "ka"), ("ka pio lone", "!ka"), ("ka no pio lone", "ka"),
    ("i pio seme tote to mipulu ni kupulu to pulu pe", "i == 2025"),
    ("ka pio tulue o i pio seme tote pa e u pio seme tote to", "ka || (i == 1 && u == 2)"),
    ("ipu ka pio tulue, i pio seme tote pa o u pio seme tote to", "ka ==> (i == 1 || u == 2)"),
    ("ipu ka pio tulue, ipu i pio seme tote pa, u pio seme tote to", "ka ==> i == 1 ==> u == 2"),
    ("pote epule koto inute 0..i, koto no pio seme tote u e ka pio tulue", "epule koto: 0..i { koto != u && ka }"),
    ("koto ta koto pio seme tote u o ka pio tulue alo inute 0..i", "alo koto: 0..i { koto == u || ka }"),
    ("ka pio tulue e koto ta koto pio seme tote u alo inute 0..i", "ka && alo koto: 0..i { koto == u }"),
])
def test_sentences_mean_what_the_expressions_mean(text, expression):
    a, b = read(f": {text}."), read(f" {expression};")
    e = evaluate.Evaluator(s.Program())
    for i in (-1, 0, 1, 2, 2025):
        for u in (-1, 0, 1, 2):
            for ka in (True, False):
                env = {"i": i, "u": u, "ka": ka}
                assert e.value(a, env) == e.value(b, env)


def test_random_conditions_survive_the_round_trip():
    """式 → 文 → 式 で意味が変わらない。文にできない条件は、理由を言って断る。"""
    said = refused = 0
    for seed in range(40):
        lines, head, conditions = logilang_random.assertions(seed, 30)
        env = {}
        for line in head:
            name, value = re.fullmatch(r"  nekulo (\w+) := (.*);", line).groups()
            env[name] = evaluate.Evaluator(s.Program()).value(read(f" {value};"), {})
        for text, truth in conditions:
            source = "\n".join([*lines, "mutosa a() {", *head, f"  jejo {text};", "}"])
            program = parser.parse(source)
            [c] = program.conditions
            assert evaluate.Evaluator(program).value(c.expr, env) == truth        # 計算器そのものの確かめ
            try:
                spoken = sentence.write(c.expr)
            except sentence.NotSayable:
                refused += 1
                continue
            program = parser.parse(source.replace(f"  jejo {text};", f"  jejo: {spoken}."))
            [c] = program.conditions
            assert evaluate.Evaluator(program).value(c.expr, env) == truth, (text, spoken)
            said += 1
    assert said > 100 and refused > 100


@pytest.mark.parametrize("text", [
    "alo u: 0..4 { sa[u] < 9 && epule i: 0..4 { sa[u] <= sa[i] } }",
    "alo u: 0..4 { epule i: 0..3, e_ila: i..4 { sa[u] < sa[i] || u == e_ila } }",
    "alo u: 0..4, i: u..4 { sa[u] > 1 && sa[i] < 3 && epule nu: 0..4 { sa[nu] > u || sa[nu] == ka } }"])
def test_every_inside_some(text):
    """「ある」の中身の終わりに置いた「すべての」。式 → 文 → 式 で意味が変わらない（文は1通りに読める）。"""
    source = "mutosa a(sa: semuna<numa>, ka: numa) { jejo %s; }"
    first = parser.parse(source % text).conditions[0].expr
    second = parser.parse((source % text).replace(f"jejo {text};", f"jejo: {sentence.write(first)}.")).conditions[0].expr
    values = [evaluate.Evaluator(s.Program()).value(e, {"sa": sa, "ka": 1}) for sa in product((0, 1, 2, 9), repeat=4) for e in (first, second)]
    assert values[::2] == values[1::2] and len(set(values)) == 2


@pytest.mark.parametrize("text, words", [
    (": i pio.", "読めません"), (": i pio moli lase tanute ni", "「.」がありません"), (": .", "読めません"),
    (": i pio seme tote pa pa.", "数詞"), (": ipu ka pio tulue, i pio seme tote pa, ka pio tulue.", "読めません"),
])
def test_unreadable_sentences_are_refused(text, words):
    with pytest.raises(LogiError, match=words):
        read(text)


@pytest.mark.parametrize("name", ["e", "pio", "to", "pulu"])
def test_words_of_the_sentences_cannot_be_names(name):
    with pytest.raises(LogiError, match="名前にできません"):
        parser.parse(f"mutosa a({name}: numa) {{ }}")


def test_every_example_condition_can_be_said_and_reads_one_way():
    counts = list(ambiguity.contract_counts())
    assert counts and all(after == 1 for *_, after in counts)
    assert any(before > 1 for _, before, _ in counts)        # 決めないと、二通りに読める文が実際にある
    for path in compare.samples():
        assert not compare.to_sentences(path.read_text(encoding="utf-8"))[1]


def test_spoken_rules_leave_one_reading():
    assert all(after == 1 for *_, after in ambiguity.spoken_counts())


def test_generated_sample_is_up_to_date():
    for name in ["4_ila"]:
        source = (compare.EXAMPLES / "ok" / f"{name}.logi").read_text(encoding="utf-8")
        assert (HERE / "sentences" / f"{name}.logi").read_text(encoding="utf-8") == compare.to_sentences(source)[0]


def test_a_sentence_can_carry_a_mark():
    pulonu = keywords.load_marks()["proven"]
    [c] = parser.parse(f"mutosa a(i: numa) {{ jejo: i pio seme tote i {pulonu}. }}").conditions
    assert (c.claim, c.text) == ("proven", "i pio seme tote i")


# --- 本物の Dafny ---

real = pytest.mark.skipif(shutil.which("dafny") is None, reason="dafny が入っていない")


@real
def test_sentence_form_gives_the_same_verdicts(tmp_path):
    def clean(path):
        program = parser.parse(compare.to_sentences(path.read_text(encoding="utf-8"))[0])
        (tmp_path / path.stem).mkdir()
        return check.check(program, translate(program, TABLE), TABLE, tmp_path / path.stem).clean
    paths = compare.samples()
    with ThreadPoolExecutor(2) as pool:
        for path, ok in zip(paths, pool.map(clean, paths)):
            assert ok is (path.parent.name == "ok"), path


@real
def test_a_program_with_sentences_runs(capfd):
    assert main(["run", str(HERE / "sentences" / "2_totala.logi")], parse=parser.parse) == 0
    assert capfd.readouterr().out == "5050\n"


def test_a_truth_value_equal_to_a_condition_is_said_in_two_sentences():
    """「真偽の値が、条件の結果と同じ」は、2文に分ける。2文を合わせた意味が、もとの条件と同じ。"""
    for text in ["ka == epule i: 0..|sa| { sa[i] > lo }", "(sa[0] < lo && lo < 3) == ka", "ka == (lo == 1 || lo > 2)", "ka == !(lo <= 1)",
                 "epule i: 0..|sa| { ko[i] == (sa[i] >= lo) }"]:
        whole = parse(f"mutosa a() {{ jejo {text}; }}").conditions[0].expr
        said = [read(f": {x}.") for x in sentence.write_all(whole)]
        assert len(said) == 2
        for ka, lo, sa, ko in product([True, False], range(4), [(1, 3), (2, 0)], product([True, False], repeat=2)):
            env = {"ka": ka, "lo": lo, "sa": sa, "ko": ko}
            assert evaluate.Evaluator(s.Program()).holds([whole], env) == evaluate.Evaluator(s.Program()).holds(said, env), (text, env)
