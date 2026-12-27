"""証明できなかった理由の言い分け（logilang/diagnose.py）の試験。Dafny は使わない。数の多い確かめは tests/explain_failures.py。"""

from pathlib import Path

import logilang_random
import pytest

from logilang import contracts, diagnose, keywords
from logilang import syntax as s
from logilang.parser import parse
from logilang.to_dafny import translate

EXAMPLES = Path(__file__).resolve().parent.parent / "logilang" / "examples"
TABLE = keywords.load()


def look(source, name, seconds=1.5):
    program = parse(source)
    method = next(m for m in program.items if m.name == name)
    found = diagnose.look(program, method, translate(program).types[name], seconds)
    return found, diagnose.explain(found, program, TABLE)[1]


@pytest.mark.parametrize("path, name, kind, line, words", [
    ("1_kuawo", "lase", "間違い", 3, "pa_numa = -1、to_numa = 0 のとき、結果の条件（kuawo）が成り立たない。このとき lase_numa = -1"),
    ("2_aloi", "koto", "間違い", 8, "不変条件（aloi）が成り立たない"),
    ("3_nijo", "puwoja", "間違い", 10, "関数「tipito」の前提条件を守らずに呼ぶ"),
    ("4_tekupo", "puwoja", "止まらない", 2, "止まらないのかもしれない"),
    ("5_ekate_ila", "ekate_ila", "間違い", 3, "ila = 100 のとき"),                    # 境目の数（100）を、プログラムから拾う
    ("6_sumole_sukua", "sukua", "間違い", 5, "tota_numa = 1 のとき"),
    ("7_ano_semuna", "ano_semuna_leta", "間違い", 17, "不変条件"),
    ("8_apano", "apano", "間違い", 14, "長さ 1 の配列の -1 番を使う"),
    ("9_satuso", "satuso", "止まらない", 6, "長く動かしても終わらない"),
    ("10_apano_kojuja", "apano", "間違い", 17, "ole_semuna = [0, -1] のとき"),
])
def test_wrong_examples_are_explained_by_an_example(path, name, kind, line, words):
    found, text = look((EXAMPLES / "stop" / f"{path}.logi").read_text(encoding="utf-8"), name)
    assert (found.kind, found.pos.line) == (kind, line)
    assert words in text


def test_right_examples_have_no_counterexample():
    """証明できる例題では、証明器の見方で動かしても、何も破れない。"""
    for path in (EXAMPLES / "ok").glob("*.logi"):
        program = parse(path.read_text(encoding="utf-8"))
        types = translate(program).types
        for m in program.items:
            if isinstance(m, s.Method) and m.params:
                found = diagnose.look(program, m, types[m.name], 0.6)
                assert found.kind == "手がかり不足", (path, found)


def test_a_weak_invariant_is_shown_as_a_state():
    source = (EXAMPLES / "ok" / "11_lase_pona.logi").read_text(encoding="utf-8")
    weak = "".join(x for x in source.splitlines(keepends=True) if "aloi alo" not in x)
    found, text = look(weak, "lase_pona")
    assert found.kind == "条件が弱い" and "ふつうに動かすと破れない" in text and "9行目のくり返しの途中で、不変条件の許す状態" in text
    # 示した状態は、本当に、残した不変条件を守り、結果の条件を破る
    program = parse(weak)
    [loop] = [x for x in program.items[0].body if isinstance(x, s.While)]
    e = diagnose.Runner(program)
    assert e.holds([c.expr for c in loop.clauses if c.kind == "invariant"], {**found.env, **found.trace[0][2]})
    assert not e.holds([c.expr for c in program.items[0].clauses if c.kind == "ensures"], found.env)


def test_a_weak_contract_of_a_callee_is_shown():
    source = """mutosa ano(i: numa) leta (leta_numa: numa) kuawo leta_numa > i { leta_numa := i + 1; }
      mutosa a(i: numa) leta (u: numa) kuawo u == i + 1 { u := ano(i); }"""
    found, text = look(source, "a")
    assert found.kind == "条件が弱い" and "手順「ano」の契約が許す結果: leta_numa = " in text


def test_dafny_knows_simple_counters():
    """1つずつ増えるだけの変数の範囲は、不変条件に書かなくても Dafny が気づく。証明器の見方でも、そう扱う。"""
    source = "mutosa a() leta (i: numa) kuawo 0 <= i <= 3 { i := 0; wailu i < 3 tekupo 3 - i { i := i + 1; } }"
    assert look(source, "a")[0].kind == "手がかり不足"
    source = "mutosa a(u: numa) leta (i: numa) nijo u >= 0 kuawo 0 <= i <= u { i := 0; wailu i < u tekupo u - i { i := i + 1; } }"
    assert look(source, "a")[0].kind == "条件が弱い"            # 境目が変数だと、Dafny も気づかない（aloi i <= u が要る）


def test_a_missing_result_is_a_mistake():
    found, text = look("mutosa a(u: pemija) leta (i: numa) kuawo i > 0 { ipu u { i := 1; } }", "a")
    assert found.kind == "間違い" and "値を入れていない結果" in text
    found, text = look("mutosa a(u: pemija) leta (i: pemija) kuawo i ==> u { ipu u { i := tulue; } }", "a")
    assert found.kind == "間違い" and "値を入れていない結果" in text


def test_running_here_prints_what_random_programs_should_print():
    """「動かすと破れる」と言うための動かし方が、別に計算した答え（Dafny で動かした答えと比べてあるもの）と同じか。"""
    show = lambda v: contracts.show_value(v, TABLE)          # noqa: E731
    for seed in range(40):
        source, expected = logilang_random.program(seed)
        runner = diagnose.Runner(parse(source), 10**7)
        runner.call("puwoja", [])
        assert "".join(" ".join(map(show, line)) + "\n" for line in runner.output) \
            == expected.replace("true", TABLE["true"]).replace("false", TABLE["false"])


def test_arguments_decided_by_the_precondition_are_computed():
    """total == sum(a) のような引数は、でたらめに選ぶと、まず当たらない。計算して入れれば、間違いも見つかる。"""
    source = """lunaja apano(sa: semuna<numa>): numa { ipu |sa| == 0 { 0 } otepi { 7 * apano(sa[1..]) + sa[0] * sa[0] + 100 } }
mutosa ano(sa: semuna<numa>, ole: numa) leta (ka: numa) nijo ole == apano(sa) kuawo ka <= 600 { ka := ole; }"""
    found, _ = look(source, "ano")
    assert found.kind == "間違い" and found.args[1] > 600
