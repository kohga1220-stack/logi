"""文字・分数・配列の配列・どの型でもよいところ・くり返しから抜ける esako。"""

import shutil
from fractions import Fraction

import pytest

from logilang import contracts, invariants, keywords
from logilang.__main__ import main
from logilang.errors import LogiError
from logilang.evaluate import Runner
from logilang.parser import parse
from logilang.to_dafny import translate
from logilang.trial import sentence, speech
from logilang.unparse import unparse

TABLE = keywords.load()
real = pytest.mark.skipif(shutil.which("dafny") is None, reason="dafny が入っていない")
VALUES = r"""
lunaja koto<ta>(sa: semuna<ta>, e: ta): numa { ipu |sa| == 0 { 0 } otepi { koto(sa[1..], e) + ipu sa[0] == e { 1 } otepi { 0 } } }
mutosa puwoja() {
  mowo numa('a'), numa(3.75), numa(-3.75), salaka(98), salaka(99.5), wusaka(3) / 2.0, wusaka('b');
  mowo -7.5 + 2.25, 0.1 + 0.2 == 0.3, 1.5 * 1.5 < 2.25, 'a' < 'b';
  mowo "ka" + "si", |"kasi"|, "kasi"[1], "kasi"[1..3], "ka" == ['k', 'a'], "";
  mowo koto("kakka", 'k'), koto([1, 2, 1], 1), koto([tulue], lone), koto(["a", "e", "a"], "a");
  nekulo sa := [[1, 2], [3, 4]];
  sa[0][1] := 9;
  sa[0][0], sa[1][0] := sa[1][0], sa[0][0];
  sa[1][0], sa[1][1] := sa[1][1], sa[1][0];
  mowo sa, |sa[0]|;
  nekulo i := 0;
  nekulo ano := 0;
  wailu tulue tekupo 9 - i aloi 0 <= i && i < 4 {
    i := i + 1;
    nekulo u := 0;
    wailu u < 5 { ipu u == 3 { esako; } ano := ano + 1; u := u + 1; }
    ipu i == 4 { esako; }
  }
  mowo i, ano;
  mowo '\'', "\"\\\t", 'é';
}
"""


def expression(text):
    return parse(f"mutosa a() {{ jejo {text}; }}", TABLE).conditions[0].expr


@real
def test_dafny_and_the_evaluator_agree(tmp_path, capfd):
    """証明して動かした結果と、反例探しに使う計算の結果が同じ。"""
    path = tmp_path / "a.logi"
    path.write_text(VALUES, encoding="utf-8")
    assert main(["run", str(path)]) == 0
    shown = capfd.readouterr().out.splitlines()
    runner = Runner(parse(VALUES, TABLE))
    runner.call("puwoja", [])

    def text(v):
        if isinstance(v, bool):
            return TABLE[str(v).lower()]
        if isinstance(v, Fraction):
            return f"{float(v)}"
        if isinstance(v, tuple) and all(isinstance(x, str) for x in v):
            return "".join(v)
        return "[" + ", ".join(map(text, v)) + "]" if isinstance(v, tuple) else str(v)
    assert shown == [" ".join(map(text, row)) for row in runner.output]


@pytest.mark.parametrize("source, words", [
    ("mutosa a() { esako; }", "くり返し"),
    ("mutosa a() { wailu tulue { esako; mowo 1; } }", "決して動きません"),
    ("mutosa a() { mowo 1 + 1.5; }", "numa"),
    ("mutosa a() { mowo 1.5 % 2.0; }", "numa"),
    ("mutosa a() { mowo 'a' + 'a'; }", "numa"),
    ("mutosa a() { mowo 'a' < 1; }", "salaka"),
    ("mutosa a() { mowo \"a\" < \"e\"; }", "numa"),
    ("mutosa a() { mowo numa(tulue); }", "変えられるのは"),
    ("mutosa a() { mowo [[1], [tulue]]; }", "配列の要素"),
    ("mutosa a() { mowo [[tulue]]; }", "見せられません"),
    ("mutosa a() { mowo 'ab'; }", "使えない文字"),
    ("mutosa a() { mowo \"\\u\"; }", "使えない文字"),
    ("mutosa a<ta>(e: ta, i: ta) { mowo e < i; }", "numa"),
    ("mutosa a<ta>(e: ta) { mowo e == 1; }", "ta"),
    ("mutosa a<ta>(e: ta, i: ta) { } mutosa o() { a(1, tulue); }", "引数 i"),
    ("mutosa a(e: ta) { }", "使えません"),
    ("mutosa a() leta (i: numa) { i := 0; } mutosa e() { nekulo u := [[1]]; u[0][0] := a(); }", "変数に入れてから"),
])
def test_mistakes(source, words):
    with pytest.raises(LogiError) as e:
        translate(parse(source, TABLE), TABLE)
    assert words in e.value.message


def test_text_cannot_leave_its_quotes():
    out = translate(parse(r'''mutosa a() { mowo "\"; assume false; //", '\'', "é\\"; }''', TABLE), TABLE).text
    assert r'"\"; assume false; //"' in out and r"'\''" in out and r'"\U{00E9}\\"' in out


def test_round_trip():
    for text in ["'a' <= la <= '\\''", "la == \"ka \\\"si\\\" \\\\ \\n\"", "numa(la) + 1 == 3", "wusaka(la) / 2.50 < 0.1", "la[0][1] == le", "salaka(numa('a') + 1) == 'b'"]:
        assert unparse(expression(text), TABLE) == text


def test_new_values_can_be_said():
    for text, said in [("la >= 'a'", "la no pio moli sumole tanute 'a'"), ("la == \"a. e\"", "la pio seme tote \"a. e\""), ("la < 3.14", "la pio moli sumole tanute 3.14")]:
        assert sentence.write(expression(text)) == said
        source = f"a:\n{said} pulonu.\n"
        [x] = speech.split(source, keywords.load_marks())
        program = parse("mutosa a(la: %s) { }" % {"'": "salaka", '"': "semuna<salaka>"}.get(text[-1], "wusaka"), TABLE)
        speech.link(x, source, program, TABLE, set())
        assert x.expr is not None and unparse(x.expr, TABLE) in (text, f"!({text.replace('>=', '<')})")


def test_written_letters_are_tried():
    contracts.learn(parse("lunaja a(e: salaka): pemija { e == '?' || 'm' <= e }", TABLE))
    assert {"?", "m", "l"} <= set(contracts.letters)


SEARCH = """
mutosa satuso(sa: semuna<salaka>, ke: salaka) leta (nue: pemija)
  kuawo nue == (alo i: 0..|sa| { sa[i] == ke })
{
  nue := lone;
  nekulo i := 0;
  wailu i < |sa| {
    ipu sa[i] == ke { nue := tulue; esako; }
    i := i + 1;
  }
}
mutosa nusa<ta>(sa: semuna<ta>) leta (nue: semuna<ta>)
  kuawo |nue| == |sa| && epule i: 0..|sa| { nue[i] == sa[|sa| - 1 - i] }
{
  nue := [];
  nekulo i := 0;
  wailu i < |sa| { nue := nue + [sa[|sa| - 1 - i]]; i := i + 1; }
}
"""


@real
@pytest.mark.parametrize("name", ["satuso", "nusa"])
def test_invariants_are_found(name):
    """条件の epule i と、くり返しで数える i が同じ名前でも、見つかる。"""
    program = parse(SEARCH, TABLE)
    method = next(m for m in program.items if m.name == name)
    assert invariants.suggest(program, method, translate(program, TABLE).types[name], TABLE)


def test_a_number_can_become_a_fraction_inside_every():
    """「すべての i について」の中でも、範囲の変数を使った「型を変える」が書ける（前は、変数の型が分からず断っていた）。"""
    program = parse("""mutosa a(sa: semuna<numa>, su: semuna<wusaka>)
  nijo |sa| == |su| && epule i: 0..|sa| { su[i] == wusaka(sa[i]) }
{ }""", TABLE)
    assert "(su[i] == (sa[i] as real))" in translate(program, TABLE).text
