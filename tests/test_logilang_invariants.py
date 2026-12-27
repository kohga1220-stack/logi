"""くり返しの不変条件の案（logilang/invariants.py）の試験。数の多い確かめは tests/drop_invariants.py。"""

import shutil
from pathlib import Path

import pytest

from logilang import __main__ as cli
from logilang import invariants, keywords
from logilang import syntax as s
from logilang.evaluate import Evaluator
from logilang.parser import parse
from logilang.to_dafny import translate
from logilang.trial import complete, parser, speech
from logilang.unparse import unparse

ROOT = Path(__file__).resolve().parent.parent
EXAMPLES = ROOT / "logilang" / "examples" / "ok"
LOOPS = Path(__file__).resolve().parent / "loops"
TABLE, WORDS = keywords.load(), keywords.load_marks()
real = pytest.mark.skipif(shutil.which("dafny") is None, reason="dafny が入っていない")


def pieces(source, name="ano"):
    program = parse(source)
    method = next(m for m in program.items if m.name == name)
    return program, method, translate(program).types[name], next(x for x in method.body if isinstance(x, s.While))


def test_candidates_come_from_the_goal_and_survive_running():
    """候補には、手で書くはずの不変条件が入っていて、動かすと破れるものは残らない。"""
    program, method, types, loop = pieces((LOOPS / "sakasi.logi").read_text(encoding="utf-8"))
    [states] = invariants.watch(program, method, [loop]).values()
    assert "koto" not in states[0] and set(states[0]) == {"sa", "ka", "posipa"}
    found = invariants.candidates(program, method, loop, ["sa", "ka", "posipa"], types)
    kept = [e for e, _ in invariants.sift(program, found, states, ["posipa"], types)]
    texts = [unparse(e) for e in kept]
    assert "posipa <= |sa|" in texts and any(x in texts for x in ("epule i: 0..posipa { sa[i] != ka }", "epule u: 0..posipa { sa[u] != ka }"))
    assert "posipa == 0" in [unparse(e) for e in found] and "posipa == 0" not in texts
    assert all(Evaluator(program).holds([e], env) for e in kept for env in states)


@real
def test_loops_prints_lines_that_really_verify(capsys, tmp_path):
    source = (LOOPS / "powa.logi").read_text(encoding="utf-8")
    path = tmp_path / "a.logi"
    path.write_text(source, encoding="utf-8")
    assert cli.main(["loops", str(path)]) == 1
    lines = [line.split("wailu に: ")[1] for line in capsys.readouterr().out.splitlines() if "wailu に: " in line]
    assert lines == ["aloi koto <= nu", "aloi leta_numa == powa(la, koto)"]
    path.write_text(source.replace("wailu koto < nu {", "wailu koto < nu\n" + "\n".join(lines) + "\n{"), encoding="utf-8")
    assert cli.main(["verify", str(path)]) == 0


@real
def test_a_wrong_function_or_program_gets_no_idea():
    wrong = "lunaja po(i: numa): numa kuawo po(i) == i + 1 { i }\n"
    body = " leta (leta_numa: numa) kuawo leta_numa == {} {{ leta_numa := 0; wailu leta_numa < 5 {{ leta_numa := leta_numa + 1; }} }}"
    for source in [wrong + "mutosa ano()" + body.format("po(3)"), "mutosa ano()" + body.format("6")]:
        program, method, types, _ = pieces(source)
        assert invariants.suggest(program, method, types, TABLE) is None


@real
def test_a_body_and_prose_are_enough():
    """結果の条件も不変条件も書かず、手順の中身と文章だけから、証明まで通す。"""
    lines = (LOOPS / "nipai.logi").read_text(encoding="utf-8").split("\n")
    program = parser.parse("\n".join(line for line in lines if "kuawo" not in line), TABLE)
    said = speech.judge(program, TABLE, "ano:\n|nue| pio seme tote |sa| pulonu.\n"
                        "pote epule i inute 0..|sa|, nue[i] pio seme tote 2 * sa[i] pulonu.\n", WORDS)
    assert all("検証を通る: kuawo" in x.why for x in said)
    assert [unparse(i.expr) for i in said[1].loops] == ["|nue| <= |sa|", "epule i: 0..|nue| { nue[i] == 2 * sa[i] }"]


def test_lines_go_before_the_brace():
    source = "mutosa a(i: numa) {\n  wailu i < 3 { }\n}\nmutosa u()\n  nijo tulue\n{\n}"
    program = parse(source)
    [loop] = [x for x in program.items[0].body]
    lines = [(program.items[0].start, ["kuawo 1 < 2"], False), (loop.start, ["aloi 0 < 1"], False), (loop.start, ["aloi 0 < 2"], False),
             (loop.start, ["jejo 3 < 4;"], True), (loop.end, ["jejo 4 < 5;"], True), (program.items[1].start, ["kuawo 2 < 3"], False)]
    made = complete.insert(source, lines)
    assert made == ("mutosa a(i: numa)\n  kuawo 1 < 2\n{\n  wailu i < 3\n    aloi 0 < 1\n    aloi 0 < 2\n  {\n    jejo 3 < 4;\n    }\n  jejo 4 < 5;\n}\n"
                    "mutosa u()\n  nijo tulue\n  kuawo 2 < 3\n{\n}")
    assert [c.text for c in parse(made).conditions] == ["1 < 2", "0 < 1", "0 < 2", "3 < 4", "4 < 5", "tulue", "2 < 3"]


@real
def test_a_whole_program_is_made_from_prose():
    """仮定は nijo に、正しい文は kuawo に、要る不変条件は aloi になる。間違った文は入らない。"""
    source = (LOOPS / "powa.logi").read_text(encoding="utf-8")
    bare = "\n".join(line for line in source.split("\n") if not line.startswith(("  nijo", "  kuawo")))
    prose = "ano:\nnu no pio moli sumole tanute ni asumu.\nleta_numa pio seme tote powa(la, nu) pulonu.\nleta_numa pio moli lase tanute ni pulonu.\n"
    made, spoken, outcome = complete.complete(bare, prose, TABLE, WORDS)
    assert outcome.verdict.ok
    assert [f"{c.text}" for c in parse(made).conditions if c.kind != "requires" or "nu" in c.text][-4:] \
        == ["nu >= 0", "leta_numa == powa(la, nu)", "koto <= nu", "leta_numa == powa(la, koto)"]
    assert spoken[2].why.startswith("間違い") and not spoken[2].line


@real
def test_the_made_example_runs(capfd):
    """道具が書き出したままの例。元のプログラムに行を足しただけで、検証を通って動く。"""
    folder = Path(complete.__file__).parent / "examples" / "prose"
    made, bare = [(folder / f"{n}.logi").read_text(encoding="utf-8").split("\n")[1:] for n in ("pona_ano_leta", "pona_ano")]
    added = [line for line in made if line.strip().startswith(("nijo", "kuawo", "aloi", "jejo"))]
    assert len(added) == 18 and "".join("".join(line for line in made if line not in added).split()) == "".join("".join(bare).split())
    assert cli.main(["run", str(folder / "pona_ano_leta.logi")]) == 0
    assert capfd.readouterr().out == "236 75 2 tulue\n"


@real
def test_hints_about_slices_are_found():
    lines = (LOOPS / "totala_pona.logi").read_text(encoding="utf-8").split("\n")
    program, method, types, _ = pieces("\n".join(line for line in lines if "jejo" not in line))
    assert {invariants.line(i, TABLE) for i in invariants.suggest(program, method, types, TABLE)} == {
        "aloi koto <= |sa|", "jejo sa[..koto + 1][..koto] == sa[..koto];", "jejo sa[..koto] == sa;", "aloi leta_numa == totala(sa[..koto])"}


@real
def test_a_decreasing_value_is_found():
    lines = (EXAMPLES / "7_seme_tipito.logi").read_text(encoding="utf-8").split("\n")
    program, method, types, _ = pieces("\n".join("" if n > 9 and "tekupo" in line or "aloi" in line else line for n, line in enumerate(lines)), "seme_tipito_leta")
    found = [invariants.line(i, TABLE) for i in invariants.suggest(program, method, types, TABLE)]
    assert found[-1] == "tekupo lemeno_numa + leta_numa" and sum("tekupo" in x for x in found) == 1


@real
def test_half_written_invariants_are_kept_and_completed():
    """もう書いてある不変条件の、番号の範囲を使う案も試せる（範囲を言う条件が、案より前に来る）。"""
    lines = (EXAMPLES / "11_lase_pona.logi").read_text(encoding="utf-8").split("\n")
    kept = [line for line in lines if "aloi epule" not in line]
    assert len(kept) == len(lines) - 1
    program, method, types, _ = pieces("\n".join(kept), "lase_pona")
    assert [invariants.line(i, TABLE) for i in invariants.suggest(program, method, types, TABLE)] == [
        "aloi epule u: 0..koto { pona_semuna[u] <= lase_numa }"]


@real
def test_a_text_about_procedures_that_call_each_other():
    """呼ばれる手順の契約を先に作り、呼ぶ手順を後から証明する。足りない文があれば、どの手順の話かを言う。"""
    folder = ROOT / "logilang" / "trial" / "examples" / "prose"
    source, prose = [(folder / f"pona_tawa.{x}").read_text(encoding="utf-8") for x in ("logi", "txt")]
    made, spoken, outcome = complete.complete(source, prose, TABLE, WORDS)
    assert outcome.verdict.ok and all(x.claim == "assumed" or x.line for x in spoken)
    assert "kuawo epule i: 0..|pona|, u: 0..|pona| { pona[i] - pona[u] <= tawa_leta }" in made
    less = "\n".join(line for line in prose.split("\n") if not ("pote epule i" in line and "lase_leta" in line))
    _, spoken, outcome = complete.complete(source, less, TABLE, WORDS)
    assert outcome.verdict.ok
    [x] = [x for x in spoken if x.claim != "assumed" and not x.line]
    assert "呼んだ手順「lase_pona」について、文が足りないのかもしれない" in x.why


def from_prose(stem, text="koto_pona"):
    folder = ROOT / "tests" / "prose"
    return complete.complete((folder / f"{stem}.logi").read_text(encoding="utf-8"), (folder / f"{text}.txt").read_text(encoding="utf-8"), TABLE, WORDS)


@real
def test_a_value_decided_after_the_loop():
    """結果がくり返しのあとの代入で決まるとき、その代入を逆にたどった言い方で、不変条件を探す。"""
    made, spoken, outcome = from_prose("koto_pona")
    assert outcome.verdict.ok and all(x.line for x in spoken)
    assert "aloi koto_leta == posipa ==> epule i: 0..posipa { pona[i] >= totale }" in made


@real
def test_one_wrong_sentence_does_not_drop_the_others():
    _, spoken, outcome = from_prose("koto_pona_moli")
    assert outcome.verdict.ok and "間違い。動かすと破れる: pona = [0]、totale = 0" in spoken[0].why
    assert [bool(x.line) for x in spoken] == [False, True, True]


def test_assignments_after_the_loop_are_traced_back():
    source = """mutosa ano(sa: semuna<numa>) leta (e: numa, u: numa) kuawo e >= 0 {
      nekulo koto := 0; u := 0;
      wailu koto < |sa| { koto := koto + 1; }
      ipu koto > 3 { u := koto; } otepi { u := 1; }
      e, u := u + 1, koto; }"""
    program = parse(source)
    [method] = program.items
    loop = next(x for x in method.body if isinstance(x, s.While))
    said = [unparse(g) for g in invariants.before_tail(program, method, loop, method.clauses[0].expr)]
    assert said == ["e >= 0", "koto > 3 ==> koto + 1 >= 0", "!(koto > 3) ==> 1 + 1 >= 0"]


@real
@pytest.mark.parametrize("stem, line", [
    ("tinu", "aloi epule ju: 0..i_ta { ole[ju] < ka }"),                                     # くり返しの条件が、通りすぎた場所で言うこと
    ("inu", "aloi alo_ka ==> alo u: 0..pusi { ka[u] == sa[koto] }"),                         # 内側のくり返しが、いま見ているもの
    ("lase_sumole", "aloi pona[0] >= sumole_leta"),                                          # 「すべての」を、初めの1つだけに
    ("lase_teta", "aloi epule i: i_ta..koto { nue[i] >= nue[posipa] }"),                     # 選択ソート。内側は、外側の番号から先だけ
    ("wa", "tekupo |sa| - pa_i + (|ka| - to_i)"),                                            # 減る値は、残りの和
])
def test_programs_written_only_as_a_body_and_a_text(stem, line):
    made, spoken, outcome = from_prose(stem, stem)
    assert outcome.verdict.ok and all(x.claim == "assumed" or x.line for x in spoken)
    assert line in made


@real
def test_the_first_tutorial_is_true():
    """HAJIMETE.md に書いた出力が、いまも出る。"""
    folder = ROOT / "logilang" / "trial"
    said = (folder / "HAJIMETE.md").read_text(encoding="utf-8")
    text = (folder / "examples" / "hajimete" / "lase.txt").read_text(encoding="utf-8")
    source, fixed = [(folder / "examples" / "hajimete" / f"{x}.logi").read_text(encoding="utf-8") for x in ("lase", "lase_nue")]
    assert source in said and text in said and fixed == source.replace("lase_leta := 0;", "lase_leta := pona[0];")
    _, spoken, _ = complete.complete(source, text, TABLE, WORDS)
    assert spoken[2].why in said
    made, _, outcome = complete.complete(fixed, text, TABLE, WORDS)
    assert outcome.verdict.ok and made.split("  {\n")[0] in said


def test_simple_forms():
    e = parse("mutosa ano(a: numa) nijo a + 1 - 1 <= a nijo a - 1 + 1 == a + 1 { }").items[0].clauses
    assert [unparse(invariants.tidy(c.expr)) for c in e] == ["a <= a", "a == a + 1"]


@real
def test_a_body_is_made_safe_even_when_no_sentence_holds():
    """文が全部間違っていても、番号が配列に収まることと、止まることは証明する。中身が壊れているなら、その場所と例を言う。"""
    folder = ROOT / "tests" / "prose"
    source = (folder / "wa.logi").read_text(encoding="utf-8")
    made, spoken, outcome = complete.complete(source, "wa_ano:\n|nue| pio seme tote |sa| + |ka| + 1 pulonu.\n", TABLE, WORDS)
    assert "間違い" in spoken[0].why and outcome.verdict.ok and "aloi pa_i <= |sa|" in made
    source = (folder / "mela.logi").read_text(encoding="utf-8").replace("koto < |pona|", "koto <= |pona|")
    made, _, outcome = complete.complete(source, "mela:\n|pona| pio moli lase tanute ni asumu.\n", TABLE, WORDS)
    assert not outcome.verdict.ok
    [(pos, text)] = complete.reasons(made, outcome, TABLE)
    assert "ano := ano + pona[koto]" in made.split("\n")[pos.line - 1] and "長さ 1 の配列の 1 番を使う" in text


def test_bound_names_do_not_make_two_candidates():
    """範囲の変数の名前だけが違う候補は、1つとして数える。中の変数が入れかわったものは、別の条件。"""
    def key(text):
        [m] = parse(f"mutosa a(sa: semuna<numa>) leta (ka: semuna<numa>)\n  kuawo {text}\n{{ ka := sa; }}").items
        return invariants.unnamed(m.clauses[0].expr)
    same = key("epule i: 0..|sa| { alo u: 0..|ka| { ka[u] == sa[i] } }")
    assert same == key("epule pusi: 0..|sa| { alo i: 0..|ka| { ka[i] == sa[pusi] } }")
    assert same != key("epule i: 0..|sa| { alo u: 0..|ka| { ka[i] == sa[u] } }")


FOUND = {
    "見つかったら抜ける、二重の探し物": """mutosa ano(sa: semuna<numa>, ka: numa) leta (pa: numa, to: numa)
  nijo alo i: 0..|sa|, u: i + 1..|sa| { sa[i] + sa[u] == ka }
  kuawo 0 <= pa && pa < to && to < |sa| && sa[pa] + sa[to] == ka
{
  pa := 0;
  wailu pa < |sa| {
    to := pa + 1;
    wailu to < |sa| {
      ipu sa[pa] + sa[to] == ka { letulo; }
      to := to + 1;
    }
    pa := pa + 1;
  }
}""",
    "関数で言った素数": """lunaja wale(i: numa, u: numa): pemija nijo i >= 1 { u % i == 0 }
mutosa ano(nu: numa) leta (ka: pemija) nijo nu >= 2 kuawo ka == epule i: 2..nu { !wale(i, nu) } {
  nekulo koto := 2;
  wailu koto < nu {
    ipu nu % koto == 0 { ka := lone; letulo; }
    koto := koto + 1;
  }
  ka := tulue;
}""",
    "3乗の和": """mutosa ano(nu: numa) leta (ka: numa) nijo nu >= 0 kuawo 4 * ka == nu * nu * (nu + 1) * (nu + 1) {
  ka := 0;
  nekulo i := 1;
  wailu i <= nu { ka := ka + i * i * i; i := i + 1; }
}""",
    "切った列をつなぐ": """mutosa ano(sa: semuna<numa>) leta (nue: semuna<numa>) kuawo kojuja(nue) == kojuja(sa) tekupo |sa| {
  ipu |sa| == 0 {
    nue := [];
  } otepi {
    nue := ano(sa[1..]);
    nue := nue + [sa[0]];
  }
}""",
    "条件と本体で同じ名前の番号": """mutosa ano(sa: semuna<numa>) leta (ka: numa) nijo |sa| > 0 kuawo epule i: 0..|sa| { sa[i] <= ka } kuawo alo i: 0..|sa| { sa[i] == ka } {
  ka := sa[0];
  nekulo i := 1;
  wailu i < |sa| { ipu sa[i] > ka { ka := sa[i]; } i := i + 1; }
}""",
    "前提条件が値を決めている引数": """lunaja apano(sa: semuna<wusaka>, u: numa): wusaka nijo 0 <= u <= |sa| { ipu u == 0 { 0.0 } otepi { apano(sa, u - 1) + sa[u - 1] } }
mutosa ano(sa: semuna<wusaka>, ole: wusaka) leta (ka: numa)
  nijo ole == apano(sa, |sa|) && ole >= 0.0
  kuawo 0 <= ka <= |sa| && apano(sa, ka) <= ole / 2.0
{
  ka := 0;
  nekulo to := 0.0;
  wailu ka < |sa| && to + sa[ka] <= ole / 2.0 { to := to + sa[ka]; ka := ka + 1; }
}""",
}


@real
@pytest.mark.parametrize("what", FOUND)
def test_ideas_added_after_the_outside_programs(what):
    """外の題材で足りなかった形。題材そのものではなく、同じ形を短く書き直したもの。"""
    program = parse(FOUND[what])
    method = program.items[-1]
    assert invariants.suggest(program, method, translate(program).types["ano"], TABLE)


@real
def test_asking_one_by_one_keeps_only_what_the_proof_used():
    program, method, types, loop = pieces((LOOPS / "sakasi.logi").read_text(encoding="utf-8"))
    texts = ["posipa <= |sa|", "0 <= posipa", "posipa + 1 <= |sa| + 1", "epule i: 0..posipa { sa[i] != ka }", "posipa < |sa|"]
    given = [parse(f"mutosa ano(sa: semuna<numa>, ka: numa, posipa: numa) {{ jejo {t}; }}").conditions[0].expr for t in texts]
    ideas = [invariants.Idea(loop, e, invariants.Pos(0, n)) for n, e in enumerate(given, 1)]
    ok, left = invariants.apiece(program, method, ideas, TABLE)
    kept = [unparse(i.expr) for i in left]
    assert ok and texts[3] in kept and texts[4] not in kept and len(kept) < 4, kept


def test_a_candidate_with_an_unseen_name_does_not_crash():
    """始めの何回かには値のない名前を使う候補は、落ちずに、捨てるか後回しにする。"""
    program = parse("mutosa ano(nu: numa) leta (ka: numa) { ka := nu; }")
    hidden = parse("mutosa ano(nu: numa) leta (ka: numa) kuawo nu == 1 || eno == 2 { ka := nu; }").items[0].clauses[0].expr
    states = [{"nu": 1, "ka": 1}] * 5
    assert isinstance(invariants.sift(program, [hidden], states, ["nu"], {"nu": "int", "ka": "int"}), list)
