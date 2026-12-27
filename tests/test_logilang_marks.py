"""確かさの印（証明済み・仮定・未確認）と、契約の点検の試験。

いちばん大事なのは、証明されていないものに「証明済み」が付かないこと。数の多い確かめは、手で動かす
tests/break_examples.py と tests/fuzz_marks.py にある。
"""

import csv
import re
import shutil
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import break_examples
import logilang_random
import pytest
from test_logilang import ARRAYS

from logilang import __main__ as cli
from logilang import check, contracts, dafny, evaluate, keywords
from logilang.errors import LogiError
from logilang.parser import parse
from logilang.to_dafny import translate

ROOT = Path(__file__).resolve().parent.parent
EXAMPLES = ROOT / "logilang" / "examples"
TABLE = keywords.load()
P, A, U = (keywords.load_marks()[k] for k in ("proven", "assumed", "unchecked"))


def test_marks_are_provisional_words_and_documented():
    with (ROOT / "dictionary" / "final.csv").open(newline="", encoding="utf-8") as f:
        active = {r["regenerated"] for r in csv.DictReader(f) if r["status"] == "active"}
    text = (ROOT / "logilang" / "README.md").read_text(encoding="utf-8")
    for word in (P, A, U):
        assert keywords.WORD.fullmatch(word) and word not in active
        assert re.search(rf"^\| `{word}` \| 仮の語 \|", text, flags=re.M)


def test_marks_cannot_be_names():
    with pytest.raises(LogiError, match="「名前」が必要"):
        parse(f"mutosa a({P}: numa) {{ }}")


# --- 確かさの印: 偽の検証結果で、決まりそのものを確かめる ---

THREE = """mutosa a(i: numa) leta (la: numa) nijo i > 0 kuawo la > 0 { la := i; }
mutosa e(i: numa) leta (la: numa) nijo i > 0 kuawo la > 0 { la := a(i); }
mutosa u(i: numa) leta (la: numa) kuawo la == i { la := i; }
"""


def judged(source, verdict):
    program = parse(source)
    spans = translate(program).spans
    return check.judge(program, spans, verdict(spans))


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
        parse(THREE.replace("kuawo la == i", f"kuawo la == i {A}"))


def test_marks_are_written_back_in_place():
    source = f"mutosa a(i: numa) leta (la: numa)\n  nijo i > 0\n  kuawo la == i {P}\n{{ la := i; jejo la == i {U}; jejo la > 0; }}\n"
    text = check.write_marks(source, parse(source).conditions, ["assumed", "unchecked", "proven", "proven"], keywords.load_marks())
    assert text == (f"mutosa a(i: numa) leta (la: numa)\n  nijo i > 0 {A}\n  kuawo la == i {U}\n"
                    f"{{ la := i; jejo la == i {P}; jejo la > 0 {P}; }}\n")


# --- 値の計算（点検で例を探すのと、印を確かめるのに使う）---

def value(text, env):
    program = parse(f"mutosa a() {{ jejo {text}; }}")
    try:
        return evaluate.Evaluator(program).value(program.conditions[0].expr, env)
    except evaluate.Undefined:
        return False


def test_conditions_about_arrays_are_computed():
    for truth, conditions in ARRAYS.items():
        for text in conditions:
            assert value(text, {"u_sa": (3, -1, 4, 4), "u_la": 2}) is truth, text


def test_random_conditions_are_computed():
    env = {"u_la": 2, "u_le": -3, "u_ka": True, "u_ke": False, "u_sa": (3, -1, 4)}
    p = logilang_random.Program(5)
    pairs = [(e[0], e[2](env)) for e in (p.boolean(env, 4) for _ in range(400))]
    assert sum("epule" in text or "alo" in text for text, _ in pairs) > 40
    for text, truth in pairs:
        assert value(text, env) is truth, text


def test_elements_are_stored_at_the_old_index():
    """右側も番号も、入れかえる前の値で計算する（Dafny への変換と同じ）。"""
    source = """mutosa a(sa: semuna<numa>) leta (u_sa: semuna<numa>, i: numa) {
      u_sa, i := sa, 0;
      i, u_sa[i], u_sa[i + 1] := 1, u_sa[1], u_sa[0];
    }"""
    assert evaluate.Runner(parse(source)).call("a", [(5, 6, 7)]) == [(6, 5, 7), 1]


def test_small_values_include_arrays():
    assert contracts.small("seq<int>", (1, 2, 1))[:5] == [(), (-1,), (0,), (1,), (-1, -1)]
    assert len(contracts.small("seq<bool>", (1, 2, 1))) == 1 + 2 + 4


# --- 本物の Dafny ---

real = pytest.mark.skipif(shutil.which("dafny") is None, reason="dafny が入っていない")


@pytest.fixture(scope="module")
def outcomes(tmp_path_factory):
    """例題と、印の例を、まとめて検証する。"""
    base = tmp_path_factory.mktemp("marks")

    def one(item):
        n, path = item
        program = parse(path.read_text(encoding="utf-8"))
        (base / str(n)).mkdir()
        return f"{path.parent.name}/{path.stem}", (program, check.check(program, translate(program), TABLE, base / str(n)))
    with ThreadPoolExecutor(2) as pool:
        return dict(pool.map(one, enumerate(EXAMPLES.glob("*/*.logi"))))


@real
def test_marks_of_the_traps(outcomes):
    a, p, u = "assumed", "proven", "unchecked"
    marks = {name[6:]: outcome for name, (_, outcome) in outcomes.items() if name.startswith("marks/")}
    assert {name: outcome.statuses for name, outcome in marks.items()} == {
        "1_lija": [u], "2_aputi": [u, u], "3_kolo": [u, u, p, u], "4_asumu": [a, a, a],
        "5_nijo_lone": [a, u, a, u], "6_letulo": [u, u, p, u, u]}
    assert len(marks["1_lija"].lies) == 1
    assert not any(outcome.clean for outcome in marks.values())


@real
def test_right_examples_are_wholly_proven(outcomes):
    for name, (_, outcome) in outcomes.items():
        if name.startswith("ok/"):
            assert outcome.clean and not outcome.unreached, name


@real
def test_no_proven_mark_on_anything_that_fails_when_run(outcomes):
    """実際に動かして破れた条件に、「証明済み」がついていない（Dafny を使わない確かめ）。"""
    broken = 0
    for name, (program, outcome) in outcomes.items():
        _, bad = break_examples.behaviour(program)
        broken += len(bad)
        for c, st in zip(outcome.conditions, outcome.statuses):
            assert not (st == "proven" and (c.kind, c.pos) in bad), (name, c)
    assert broken >= 6


@real
def test_nothing_runs_while_an_assumption_remains(capfd):
    assert cli.main(["run", str(EXAMPLES / "marks" / "4_asumu.logi")]) == 1
    out, err = capfd.readouterr()
    assert out == "" and "仮定した条件が残っている" in err


@real
def test_mark_command_rewrites_the_file(tmp_path):
    path = tmp_path / "a.logi"
    source = (EXAMPLES / "marks" / "1_lija.logi").read_text(encoding="utf-8")
    path.write_text(source, encoding="utf-8")
    assert cli.main(["mark", str(path), "--write"]) == 0
    assert path.read_text(encoding="utf-8") == source.replace(f"to_numa {P}\n", f"to_numa {U}\n")


@real
def test_contract_inspection(tmp_path):
    def kinds(path):
        return [(f.kind, f.item) for f in contracts.inspect(parse(path.read_text(encoding="utf-8")), TABLE, tmp_path)]
    assert kinds(EXAMPLES / "contracts" / "1_kala.logi") == [
        ("ゆるい", "lase"), ("空", "ose"), ("ゆるい", "ose"), ("なし", "koto"), ("矛盾", "nijo_lone")]
    assert kinds(EXAMPLES / "ok" / "1_lase.logi") == []


@real
def test_contract_inspection_of_arrays(tmp_path):
    source = (EXAMPLES / "ok" / "9_apano.logi").read_text(encoding="utf-8")
    lines = source.splitlines(keepends=True)
    [found] = contracts.inspect(parse(source), TABLE, tmp_path)
    assert found.kind == "不明" and "すべて試した範囲では、1つに決まった" in found.message
    [found] = contracts.inspect(parse("".join(x for x in lines if "kuawo epule" not in x)), TABLE, tmp_path)       # 順に並ぶことを言わない
    assert found.kind == "ゆるい" and "nue_semuna = [0, -1]" in found.message


@pytest.mark.skipif(shutil.which("dafny") is None, reason="dafny が入っていない")
def test_a_type_error_leaves_nothing_proven(tmp_path):
    """Dafny は、型の誤りが1つあると、何も証明しない。報告がないことを、証明できたことと取り違えない。"""
    dfy = tmp_path / "x.dfy"
    dfy.write_text("method A() { assert false; }\nmethod B() { assert 1 == true; }\n", encoding="utf-8")
    assert [d.line for d in dafny.verify(dfy).diagnostics] == [2, None]


def test_a_place_reached_by_running_is_reached():
    """証明器が、来るとも来ないとも言えなかった場所は、動かして確かめる。前提条件が矛盾していれば、動かしても来ない。"""
    source = """mutosa ano(pa: numa) leta (ka: numa) nijo pa > 0 kuawo ka >= 1 { ka := pa; }
mutosa eno(pa: numa) leta (ka: numa) nijo pa > 0 && pa < 0 kuawo ka >= 1 { ka := pa; }"""
    probed = check.with_probes(parse(source, keywords.load()))
    assert {p.line for p in check.visited(probed, ["ano", "eno"])} == {1}
