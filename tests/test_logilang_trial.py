"""試作（logilang/trial）の試験。条件を文で書く形、確かさの印、契約の点検。"""

import csv
import re
import shutil
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import logilang_random
import pytest

from logilang import dafny, keywords
from logilang import syntax as s
from logilang.errors import LogiError
from logilang.trial import __main__ as cli
from logilang.trial import ambiguity, break_examples, check, compare, contracts, evaluate, parser, sentence

ROOT = Path(__file__).resolve().parent.parent
HERE = ROOT / "logilang" / "trial" / "examples"
TABLE = keywords.load()
P, A, U = (parser.load_marks()[k] for k in ("proven", "assumed", "unchecked"))


def read(text):
    """条件1つ（式か文）を読む。"""
    return parser.parse(f"mutosa a(i: numa, u: numa, ka: pemija) {{ jejo{text} }}")[1][0].expr


# --- 文で書く条件 ---

def test_sentence_words_are_dictionary_words():
    with (ROOT / "dictionary" / "final.csv").open(newline="", encoding="utf-8") as f:
        active = {r["regenerated"] for r in csv.DictReader(f) if r["status"] == "active"}
    assert sentence.RESERVED | {"ipu", "tulue", "lone"} <= active
    assert not {P, A, U} & active


@pytest.mark.parametrize("text, expression", [
    ("i pio moli lase tanute ni", "i > 0"),
    ("i no pio moli sumole tanute u + 1", "!(i < u + 1)"),
    ("ka pio tulue", "ka"), ("ka pio lone", "!ka"), ("ka no pio lone", "ka"),
    ("i pio seme tote to mipulu ni kupulu to pulu pe", "i == 2025"),
    ("ka pio tulue o i pio seme tote pa e u pio seme tote to", "ka || (i == 1 && u == 2)"),
    ("ipu ka pio tulue, i pio seme tote pa o u pio seme tote to", "ka ==> (i == 1 || u == 2)"),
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
            env[name] = {"tulue": True, "lone": False}.get(value) if value in ("tulue", "lone") else int(value)
        for text, truth in conditions:
            source = "\n".join([*lines, "mutosa a() {", *head, f"  jejo {text};", "}"])
            program, [c] = parser.parse(source)
            assert evaluate.Evaluator(program).value(c.expr, env) == truth        # 計算器そのものの確かめ
            try:
                spoken = sentence.write(c.expr)
            except sentence.NotSayable:
                refused += 1
                continue
            program, [c] = parser.parse(source.replace(f"  jejo {text};", f"  jejo: {spoken}."))
            assert evaluate.Evaluator(program).value(c.expr, env) == truth, (text, spoken)
            said += 1
    assert said > 100 and refused > 100


@pytest.mark.parametrize("text, words", [
    (": i pio.", "読めません"), (": i pio moli lase tanute ni", "「.」がありません"), (": .", "読めません"),
    (": i pio seme tote pa pa.", "数詞"), (": ipu ka pio tulue, ipu ka pio tulue, ka pio tulue.", "読めません"),
])
def test_unreadable_sentences_are_refused(text, words):
    with pytest.raises(LogiError, match=words):
        read(text)


@pytest.mark.parametrize("name", ["e", "pio", "to", "pulu", P, A])
def test_words_of_the_sentences_cannot_be_names(name):
    with pytest.raises(LogiError, match="名前にできません"):
        parser.parse(f"mutosa a({name}: numa) {{ }}")


def test_every_example_condition_can_be_said_and_reads_one_way():
    counts = list(ambiguity.contract_counts())
    assert counts and all(after == 1 for *_, after in counts)
    assert any(before > 1 for _, before, _ in counts)        # 決めないと、二通りに読める文が実際にある
    for path in compare.EXAMPLES.glob("*/*.logi"):
        assert not compare.to_sentences(path.read_text(encoding="utf-8"))[1]


def test_spoken_rules_leave_one_reading():
    assert all(after == 1 for *_, after in ambiguity.spoken_counts())


def test_generated_sample_is_up_to_date():
    for name in ["4_ila"]:
        source = (compare.EXAMPLES / "ok" / f"{name}.logi").read_text(encoding="utf-8")
        assert (HERE / "sentences" / f"{name}.logi").read_text(encoding="utf-8") == compare.to_sentences(source)[0]


# --- 確かさの印: 偽の検証結果で、決まりそのものを確かめる ---

THREE = """mutosa a(i: numa) leta (la: numa) nijo i > 0 kuawo la > 0 { la := i; }
mutosa e(i: numa) leta (la: numa) nijo i > 0 kuawo la > 0 { la := a(i); }
mutosa u(i: numa) leta (la: numa) kuawo la == i { la := i; }
"""


def judged(source, verdict):
    program, conditions = parser.parse(source)
    t = check.Translator(program, TABLE)
    t.translate()
    return check.judge(program, conditions, t.spans, verdict(t.spans))


def test_only_a_clean_verdict_proves():
    def at(name):
        return lambda spans: dafny.Verdict(False, "", [dafny.Diagnostic(spans[name][0], 0, "x", [])])
    a, p, u = "assumed", "proven", "unchecked"
    assert judged(THREE, lambda _: dafny.Verdict(True, "", [])) == [a, p, a, p, p]
    assert judged(THREE, at("a")) == [a, u, a, u, p]               # 呼んだ側にも広がる
    assert judged(THREE, at("e")) == [a, p, a, u, p]               # 呼ばれた側には広がらない
    for broken in [dafny.Verdict(False, "", []),                   # 理由の分からない失敗は、全部を未確認にする
                   dafny.Verdict(False, "", [dafny.Diagnostic(None, 0, "x", [])]),
                   dafny.Verdict(False, "", [dafny.Diagnostic(9999, 0, "x", [])])]:
        assert judged(THREE, lambda _: broken) == [a, u, a, u, u]


def test_mark_of_the_writer_never_decides():
    lying = THREE.replace("kuawo la > 0", f"kuawo la > 0 {P}")
    assert "proven" not in judged(lying, lambda _: dafny.Verdict(False, "", []))


def test_a_postcondition_cannot_be_assumed():
    with pytest.raises(LogiError, match="仮定にはできません"):
        parser.parse(THREE.replace("kuawo la == i", f"kuawo la == i {A}"))


def test_marks_are_written_back_in_place():
    source = f"mutosa a(i: numa) leta (la: numa)\n  nijo i > 0\n  kuawo: la pio seme tote i {P}.\n{{ la := i; jejo la == i {U}; jejo la > 0; }}\n"
    _, conditions = parser.parse(source)
    text = check.write_marks(source, conditions, ["assumed", "unchecked", "proven", "proven"], parser.load_marks())
    assert text == (f"mutosa a(i: numa) leta (la: numa)\n  nijo i > 0 {A}\n  kuawo: la pio seme tote i {U}.\n"
                    f"{{ la := i; jejo la == i {P}; jejo la > 0 {P}; }}\n")


# --- 本物の Dafny ---

real = pytest.mark.skipif(shutil.which("dafny") is None, reason="dafny が入っていない")


@pytest.fixture(scope="module")
def outcomes(tmp_path_factory):
    """例題の文の形と、印の例を、まとめて検証する。"""
    base = tmp_path_factory.mktemp("trial")
    sources = {f"{p.parent.name}/{p.stem}": compare.to_sentences(p.read_text(encoding="utf-8"))[0]
               for p in compare.EXAMPLES.glob("*/*.logi")}
    sources |= {f"marks/{p.stem}": p.read_text(encoding="utf-8") for p in (HERE / "marks").glob("*.logi")}

    def one(item):
        n, (name, source) = item
        (base / str(n)).mkdir()
        return name, check.check(source, TABLE, base / str(n))
    with ThreadPoolExecutor(3) as pool:
        return dict(pool.map(one, enumerate(sources.items())))


@real
def test_sentence_form_gives_the_same_verdicts(outcomes):
    for path in compare.EXAMPLES.glob("*/*.logi"):
        assert outcomes[f"{path.parent.name}/{path.stem}"].verdict.ok is (path.parent.name == "ok"), path


@real
def test_marks_of_the_traps(outcomes):
    a, p, u = "assumed", "proven", "unchecked"
    assert outcomes["marks/1_lija"].statuses == [u]
    assert len(outcomes["marks/1_lija"].lies) == 1
    assert outcomes["marks/2_aputi"].statuses == [u, u]
    assert outcomes["marks/3_kolo"].statuses == [u, u, p, u]
    assert outcomes["marks/4_asumu"].statuses == [a, a, a]
    assert outcomes["marks/5_nijo_lone"].statuses == [a, u, a, u]
    assert outcomes["marks/6_letulo"].statuses == [u, u, p, u, u]
    assert not any(outcomes[f"marks/{f.stem}"].runnable for f in (HERE / "marks").glob("*.logi"))


@real
def test_no_proven_mark_on_anything_that_fails_when_run(outcomes):
    """実際に動かして破れた条件に、「証明済み」がついていない（Dafny を使わない確かめ）。"""
    broken = 0
    for name, outcome in outcomes.items():
        _, bad = break_examples.behaviour(outcome.program)
        broken += len(bad)
        for c, st in zip(outcome.conditions, outcome.statuses):
            assert not (st == "proven" and (c.kind, c.pos) in bad), (name, c)
    assert broken >= 6


@real
def test_run_refuses_assumptions_and_runs_proofs(capfd):
    assert cli.main(["run", str(HERE / "marks" / "4_asumu.logi")]) == 1
    assert cli.main(["run", str(HERE / "sentences" / "2_totala.logi")]) == 0
    assert capfd.readouterr().out == "5050\n"


@real
def test_contract_inspection(tmp_path):
    def kinds(source):
        return [(f.kind, f.item) for f in contracts.inspect(parser.parse(source)[0], TABLE, tmp_path)]
    assert kinds((HERE / "contracts" / "1_kala.logi").read_text(encoding="utf-8")) == [
        ("ゆるい", "lase"), ("空", "ose"), ("ゆるい", "ose"), ("なし", "koto"), ("矛盾", "nijo_lone")]
    assert kinds((compare.EXAMPLES / "ok" / "1_lase.logi").read_text(encoding="utf-8")) == []


