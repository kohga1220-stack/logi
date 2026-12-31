"""logilang（Logi で書く → Dafny で検証 → Python で動かす）の試験。

本物の Dafny を使う試験は、dafny がない環境では飛ばす（入れ方は logilang/README.md）。
"""

import csv
import re
import shutil
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pytest

import logilang_random
from logilang import __main__ as cli
from logilang import dafny, keywords
from logilang.errors import LogiError
from logilang.parser import parse
from logilang.to_dafny import translate

ROOT = Path(__file__).resolve().parent.parent
OK = ROOT / "logilang" / "examples" / "ok"
STOP = ROOT / "logilang" / "examples" / "stop"
MAIN = "mutosa puwoja() {{ {} }}"


def to_dafny(source):
    return translate(parse(source))


def flat(source):
    return " ".join(to_dafny(source).text.split())


# --- キーワード表 ---

def test_keyword_table_matches_dictionary():
    """「辞書」と書いた語は、品詞と意味が辞書と同じ。「仮の語」は、辞書に登録済みのように書かない。"""
    with (ROOT / "dictionary" / "final.csv").open(newline="", encoding="utf-8") as f:
        words = {r["regenerated"]: r for r in csv.DictReader(f) if r["status"] == "active"}
    for row in keywords.load_rows():
        assert row["origin"] in ("辞書", "仮の語")
        if row["origin"] == "辞書":
            entry = words[row["word"]]
            assert entry["pos"] == row["pos"], row
            assert set(row["meaning_ja"].split("/")) <= set(entry["meaning_ja"].split("/")), row


def test_readme_lists_every_keyword():
    text = (ROOT / "logilang" / "README.md").read_text(encoding="utf-8")
    for row in keywords.load_rows():
        assert re.search(rf"^\| .*`{row['word']}` \| {row['origin']} \|", text, flags=re.M), row["word"]


def test_changing_a_word_needs_only_the_table():
    table = {**keywords.load(), "while": "lepito"}
    source = MAIN.format("lepito lone { }")
    assert "while false" in translate(parse(source, table), table).text


def test_broken_table_is_rejected(tmp_path):
    text = keywords.TABLE.read_text(encoding="utf-8")
    for old, new in [("ipu,", "wailu,"), ("ipu,", "if,"), ("\nif,ipu,", "\nwhen,ipu,")]:
        bad = tmp_path / "k.csv"
        bad.write_text(text.replace(old, new, 1), encoding="utf-8")
        with pytest.raises(ValueError):
            keywords.load(bad)


# --- 変換 ---

def test_precedence_is_made_explicit():
    assert "print (1 + (2 * 3))" in flat(MAIN.format("mowo 1 + 2 * 3;"))
    assert "print ((1 - 2) - 3)" in flat(MAIN.format("mowo 1 - 2 - 3;"))
    out = flat("lunaja a(i: numa, u: pemija): pemija { !u && 0 <= i < 9 ==> u ==> i % 2 == 0 }")
    assert "((((!u) && (0 <= i < 9))) ==> " not in out      # 余分な括弧を増やさない
    assert "(((!u) && (0 <= i < 9)) ==> (u ==> ((i % 2) == 0)))" in out


def test_booleans_are_printed_as_logi_words():
    assert '(if (1 < 2) then "tulue" else "lone")' in flat(MAIN.format("mowo 1 < 2;"))


def test_arrays_are_values():
    """配列は中身を書きかえない「値」。a[i] := v は、a を、i 番目だけ違う新しい配列に入れかえる。"""
    out = flat(MAIN.format("nekulo a, i := [1, 2], 0; a[i] := 5; a[0], i, a[1] := a[1], 7, a[0];"))
    assert "a := a[i := 5];" in out
    assert "a, i := a[0 := a[1]][1 := a[0]], 7;" in out             # 右側の a は、入れかえる前の配列
    assert "var a: seq<bool> := [];" in flat(MAIN.format("nekulo a: semuna<pemija> := [];"))
    assert "print a[1..], " not in out and "a[..1] + a[1..]" in flat(MAIN.format("nekulo a := [1]; a := a[..1] + a[1..];"))


def test_ranges_are_always_bounded():
    out = flat("lunaja a(e: semuna<numa>): pemija { epule i: 0..|e|, u: i..5 { alo o: i..u { e[o] == e[i] } } }")
    assert "(forall i: int, u: int {:nowarn} :: (0 <= i < |e| && i <= u < 5) ==> " in out
    assert "(exists o: int {:nowarn} :: (i <= o < u) && " in out


def test_decreases_clauses_become_one_tuple():
    out = flat("mutosa a(i: numa, u: numa) nijo i > 0 tekupo i, u kuawo tulue tekupo 0 { }")
    assert "requires (i > 0) decreases i, u, 0 ensures true" in out


@pytest.mark.parametrize("source, line, col, words", [
    ("mutosa puwoja() {\n  mowo i;\n}", 2, 8, "宣言がありません"),
    ("mutosa puwoja() {\n  mowo 1 + tulue;\n}", 2, 12, "pemija"),
    ("mutosa puwoja() {\n  mowo 1\n}", 3, 1, "「;」が必要"),
    ("mutosa puwoja() {\n  mowo 1;", 2, 10, "「}」が足りません"),
    ("mutosa puwoja() { nekulo i := 0; nekulo i := 1; }", 1, 41, "もう使われています"),
    ("mutosa puwoja() { nekulo i; }", 1, 27, "最初の値"),
    ("mutosa puwoja() { nekulo i: pemija := 0; }", 1, 26, "pemija"),
    ("mutosa puwoja() { ipu tulue { nekulo i := 0; } mowo i; }", 1, 53, "宣言がありません"),
    ("mutosa a(i: numa) { i := 0; }", 1, 21, "引数「i」"),
    ("mutosa a() leta (i: numa) nijo i > 0 { i := 0; }", 1, 32, "宣言がありません"),
    ("mutosa a() leta (i: numa) { i := 0; } mutosa e() { mowo a(); }", 1, 57, "式の中では呼べません"),
    ("mutosa a() leta (i: numa) { i := 0; } mutosa e() { a(); }", 1, 52, "受け取る名前"),
    ("mutosa puwoja(i: numa) { }", 1, 8, "入口"),
    ("mutosa puwoja() nijo lone { }", 1, 8, "入口"),
    ("mutosa sum() { }", 1, 8, "音の規則"),
    ("mutosa a() { mowo tulue && lone || tulue; }", 1, 33, "括弧"),
    ("mutosa a() { mowo 1 < 3 > 2; }", 1, 25, "続けて書ける"),
    ("mutosa a() { mowo \"a; }", 1, 19, "使えない文字"),
    ("mowo 1;", 1, 1, "いちばん外側"),
    ("mutosa a() { mowo 1[0]; }", 1, 19, "[ の左は配列（semuna）ですが、numa"),
    ("mutosa a() { mowo [1, tulue]; }", 1, 23, "配列の要素"),
    ("mutosa a() { mowo [kojuja([1])]; }", 1, 20, "入れられません"),
    ("mutosa a(e: semuna<semuna<lone>>) { }", 1, 27, "型は"),
    ("mutosa a() { nekulo e := []; }", 1, 21, "型を書きます"),
    ("mutosa a() { mowo |[]|; }", 1, 20, "要素の型が分かりません"),
    ("mutosa a() { jejo [] == []; }", 1, 19, "要素の型が分かりません"),
    ("mutosa a() { nekulo e: semuna<numa> := [tulue]; }", 1, 21, "semuna<pemija>"),
    ("mutosa a() { nekulo e := kojuja([1]); }", 1, 21, "変数に入れられません"),
    ("mutosa a() { mowo kojuja([1]); }", 1, 19, "見せられません"),
    ("mutosa a() { jejo kojuja([1]) == [1]; }", 1, 34, "配列の内容"),
    ("mutosa a() { jejo [1] < [2]; }", 1, 19, "比べる値は numa"),
    ("mutosa a() { nekulo e := [1]; e[tulue] := 1; }", 1, 33, "要素の番号は numa"),
    ("mutosa a() { nekulo e := [1]; e[0] := tulue; }", 1, 31, "「e」に入れる値"),
    ("mutosa a() { nekulo e := [1]; e, e[0] := [2], 3; }", 1, 39, "2つの値を一度に"),
    ("mutosa a() { nekulo e := [1]; e[0], e := 3, [2]; }", 1, 39, "2つの値を一度に"),
    ("mutosa a(e: semuna<numa>) { e[0] := 1; }", 1, 29, "引数「e」"),
    ("mutosa a() leta (i: numa) { i := 0; } mutosa e() { nekulo u := [1]; u[0] := a(); }", 1, 69, "いったん変数に"),
    ("mutosa a() { jejo epule i: 0..3 { i := 1 }; }", 1, 37, "「}」が必要"),
    ("mutosa a() { jejo epule i { tulue }; }", 1, 27, "「:」が必要"),
    ("mutosa a(i: numa) { jejo epule i: 0..3 { tulue }; }", 1, 32, "もう使われています"),
    ("mutosa a() { jejo epule i: 0..3 { tulue }; mowo i; }", 1, 49, "宣言がありません"),
    ("mutosa a() { jejo epule i: 0..i { tulue }; }", 1, 31, "宣言がありません"),
    ("mutosa a() { letulo; jejo lone; }", 1, 22, "決して動きません"),      # Dafny は、ここの偽を「証明」してしまう
])
def test_mistakes_are_reported_at_the_logi_position(source, line, col, words):
    with pytest.raises(LogiError) as e:
        to_dafny(source)
    assert (e.value.pos.line, e.value.pos.col) == (line, col)
    assert words in e.value.message


@pytest.mark.parametrize("statement", ["assume lone;", "expect lone;", "{:axiom}", "mowo 1; } method X() {"])
def test_dafny_cannot_be_smuggled_in(statement):
    """証明を飛ばす Dafny の書き方（assume など）は、Logi のソースからは出せない。"""
    with pytest.raises(LogiError):
        to_dafny(MAIN.format(statement))


# --- 検証に通らなければ実行しない（偽の Dafny で、合格の条件そのものを確かめる）---

FAKE = """#!{python}
import pathlib, sys
if sys.argv[1] == "translate":
    out = pathlib.Path(sys.argv[-1]).with_name("program-py")
    out.mkdir()
    (out / "__main__.py").write_text("import pathlib; pathlib.Path({ran!r}).touch()")
    sys.exit(0)
if sys.argv[-1].endswith("probes.dfy"):     # 「ここには来ない」は、どこも証明できない
    for n, line in enumerate(pathlib.Path(sys.argv[-1]).read_text(encoding="utf-8").splitlines(), 1):
        if "assert false" in line:
            print({report!r}.replace('"line":1', f'"line":{{n}}'))
    sys.exit(4)
print({stdout!r})
sys.exit({code})
"""
GOOD = '{"type":"status","value":"Dafny program verifier finished with 1 verified, 0 errors"}'

REPORT = ('{"type":"diagnostic","value":{"location":{"range":{"start":{"line":1,"character":0}}},'
          '"defaultFormatMessage":"assertion might not hold"}}')


@pytest.mark.skipif(sys.platform == "win32", reason="実行できるスクリプトを偽の Dafny にする")
@pytest.mark.parametrize("stdout, code, runs", [
    (GOOD, 0, True),
    (GOOD, 4, False),                                                    # 終了コードが失敗
    (GOOD.replace("0 errors", "1 error"), 0, False),
    (GOOD.replace("0 errors", "0 errors, 1 time out"), 0, False),        # 時間切れは合格ではない
    (REPORT + "\n" + GOOD, 0, False),                                     # 誤りの報告が1つでもあれば合格ではない
    ("", 0, False),                                                      # 何も言わないのは合格ではない
    ("壊れた出力", 0, False),
])
@pytest.mark.parametrize("conditions", [True, False])                      # 条件が1つもなければ、印は止める役に立たない
def test_python_runs_only_after_a_clean_verdict(tmp_path, monkeypatch, capfd, stdout, code, runs, conditions):
    ran = tmp_path / "ran"
    fake = tmp_path / "dafny"
    fake.write_text(FAKE.format(python=sys.executable, ran=str(ran), stdout=stdout, code=code, report=REPORT), encoding="utf-8")
    fake.chmod(0o755)
    monkeypatch.setenv("LOGI_DAFNY", str(fake))
    lines = (OK / "1_lase.logi").read_text(encoding="utf-8").splitlines(keepends=True)
    source = tmp_path / "program.logi"
    source.write_text("".join(x for x in lines if conditions or not x.lstrip().startswith(("kuawo", "jejo"))), encoding="utf-8")
    status = cli.main(["run", str(source)])
    assert ran.exists() is runs
    assert (status == 0) is runs
    assert ("不合格" in capfd.readouterr().err) is not runs


def test_missing_dafny_is_not_a_pass(monkeypatch, capsys):
    monkeypatch.setenv("LOGI_DAFNY", "no-such-dafny")
    assert cli.main(["run", str(OK / "1_lase.logi")]) == 3
    assert "合格" not in capsys.readouterr().err


# --- 本物の Dafny ---

real = pytest.mark.skipif(shutil.which("dafny") is None, reason="dafny が入っていない")
EXPECTED = {"1_lase": "8\n", "2_totala": "5050\n", "3_tipito": "3 2\nlone\n", "4_ila": "lone tulue tulue\n", "5_lana": "0 10 7\n",
            "6_sukua": "9 10\n", "7_seme_tipito": "12\n", "8_ano_semuna": "832040\n",
            "9_apano": "[-2, 3, 3, 5, 9]\n", "10_satuso": "2 tulue\n5\n", "11_lase_pona": "88\n",
            "12_lepepa": "[3, 2, 1] [2, 1] [7, 2, 1]\n", "13_koto": "2 [tulue, lone, tulue, lone]\n",
            "14_saluna": "saluna.konimo(3, saluna.konimo(2, saluna.konimo(1, saluna.eme)))\n"}
STOPS_AT = {"1_kuawo": (3, "結果の条件"), "2_aloi": (8, "不変条件"), "3_nijo": (10, "前提条件"), "4_tekupo": (4, "減る値"),
            "5_ekate_ila": (3, "結果の条件"), "6_sumole_sukua": (5, "結果の条件"), "7_ano_semuna": (17, "不変条件"),
            "8_apano": (14, "配列の外"), "9_satuso": (14, "止まること"), "10_apano_kojuja": (17, "不変条件")}


def run_cli(path, keep):
    """別のプロセスで動かす（並べて実行できるように）。"""
    import subprocess
    return subprocess.run([sys.executable, "-m", "logilang", "run", str(path), "--keep", str(keep)],
                          cwd=ROOT, capture_output=True, text=True, encoding="utf-8")


@pytest.fixture(scope="module")
def results(tmp_path_factory):
    base = tmp_path_factory.mktemp("logilang")
    extra = base / "extra.logi"
    extra.write_text(EXTRA, encoding="utf-8")
    files = {p.stem: p for p in [*OK.glob("*.logi"), *STOP.glob("*.logi"), extra]}
    for name, text in {**{f"random{s}": logilang_random.program(s)[0] for s in SEEDS},
                       "true": conditions_program(True), "false": conditions_program(False),
                       "arrays": arrays_program()}.items():
        files[name] = base / f"{name}.logi"
        files[name].write_text(text, encoding="utf-8")
    with ThreadPoolExecutor(3) as pool:
        done = pool.map(lambda kv: run_cli(kv[1], base / kv[0]), files.items())
        return {name: (d, base / name) for name, d in zip(files, done)}


SEEDS = (1, 2)


def conditions_program(truth):
    """値の決まった変数についての条件を、1つずつ別の手順で jejo に渡す。truth=False なら、すべて偽の条件。"""
    functions, head, conditions = logilang_random.assertions(7)
    lines = [*functions]
    for n, (text, value) in enumerate(conditions):
        condition = text if value == truth else f"!({text})"
        lines += [f"mutosa {logilang_random.name(n)}() {{", *head, f"  jejo {condition};", "}"]
    return "\n".join([*lines, "mutosa puwoja() { }"]) + "\n"


# u_sa = [3, -1, 4, 4]、u_la = 2 のときに成り立つ条件（2行目）と、成り立たない条件（3行目）。真偽は手で決めた
ARRAYS = {
    True: ["u_sa[0] == 3 && u_sa[|u_sa| - 1] == 4", "|u_sa| == 4 && |u_sa[1..]| == 3 && |u_sa + [1]| == 5", "u_sa[1..3] == [-1, 4]",
           "u_sa[..2] == [3, -1]", "u_sa[u_la..] == [4, 4]", "u_sa[1 := 7] == [3, 7, 4, 4]", "u_sa[1 := 7][1] == 7 && u_sa[1] == -1",
           "[1] + [2, 3] == [1, 2, 3]", "[1, 2] != [2, 1]", "kojuja([1, 2]) == kojuja([2, 1])", "kojuja([1, 1, 2]) != kojuja([1, 2, 2])",
           "epule i: 0..|u_sa| { u_sa[i] >= -1 }", "epule i: 3..3 { lone }", "epule i: 5..2 { lone }", "alo i: 0..|u_sa| { u_sa[i] == -1 }",
           "epule i: 1..|u_sa|, u: i..|u_sa| { u_sa[i] <= u_sa[u] }", "alo i: 0..4, u: i + 1..4 { u_sa[i] == u_sa[u] }",
           "epule i: 0..|u_sa| { alo u: 0..|u_sa| { u_sa[u] >= u_sa[i] && u != 0 } }", "[tulue, lone][0] && ![tulue, lone][1]"],
    False: ["u_sa[0] == -1", "|u_sa| == 3", "u_sa[1..3] == [3, -1]", "u_sa[1 := 7] == u_sa", "[1, 2] == [2, 1]",
            "kojuja([1, 1, 2]) == kojuja([1, 2, 2])", "epule i: 0..|u_sa| { u_sa[i] > -1 }", "alo i: 3..3 { tulue }", "alo i: 0..|u_sa| { u_sa[i] == 5 }",
            "epule i: 0..|u_sa|, u: i..|u_sa| { u_sa[i] <= u_sa[u] }", "alo i: 0..3, u: i + 1..3 { u_sa[i] == u_sa[u] }",
            "u_sa[4] == u_sa[4]", "u_sa[-1] == u_sa[-1]", "u_sa[3..5] == u_sa[3..5]", "u_sa[2..1] == []", "u_sa[4 := 1] == u_sa[4 := 1]",
            "epule i: 0..5 { u_sa[i] == u_sa[i] }"],            # 外に出る番号は、同じものどうしを比べても通らない
}


def arrays_program():
    lines = []
    for n, text in enumerate(ARRAYS[True] + ARRAYS[False]):
        lines += [f"mutosa {logilang_random.name(n)}() {{", "  nekulo u_sa, u_la := [3, -1, 4, 4], 2;",
                  "  jejo u_sa[0] + u_sa[1] + u_sa[2] + u_sa[3] == 10;",       # 「ある」の証明には、候補の要素が前に出てきている必要がある
                  f"  jejo {text};", "}"]
    return "\n".join([*lines, "mutosa puwoja() { }"]) + "\n"


# 例にない書き方: if の式、真偽値の引数、負の数の割り算、途中の letulo、値の入れ替え、入れ子の if、複数の減る値、Dafny の語と同じ形の名前 to
EXTRA = """
lunaja lase(i: numa, u: numa): numa { ipu i >= u { i } otepi ipu i == u { i } otepi { u } }
mutosa ito(u: pemija) leta (i: numa) kuawo u ==> i == 1 kuawo !u ==> i == 2 {
  i := 1;
  ipu u { letulo; }
  i := 2;
}
mutosa koto(i: numa, u: numa) nijo i >= 0 && u >= 0 tekupo i, u {
  ipu u > 0 { koto(i, u - 1); } otepi ipu i > 0 { koto(i - 1, 3); } otepi { mowo 0; }
}
mutosa puwoja() {
  nekulo to := lase(-4, 7);
  nekulo i := ito(lone);
  to, i := i, to;
  to, i := i, to;
  jejo i == 2 && -7 / 2 == -4 && -7 % 2 == 1;
  mowo to, i, -7 / 2, -7 % 2, !tulue, 007;
  koto(2, 1);
}
"""


@real
def test_every_example_is_covered():
    assert {p.stem for p in OK.glob("*.logi")} == set(EXPECTED)
    assert {p.stem for p in STOP.glob("*.logi")} == set(STOPS_AT)


@real
@pytest.mark.parametrize("name, output", [*EXPECTED.items(), ("extra", "7 2 -4 1 lone 7\n0\n")])
def test_proved_programs_run(results, name, output):
    done, folder = results[name]
    assert done.returncode == 0, done.stderr
    assert done.stdout == output
    assert "検証: 合格" in done.stderr
    assert (folder / "program-py" / "__main__.py").exists()


@real
@pytest.mark.parametrize("name", STOPS_AT)
def test_unproved_programs_stop_before_python(results, name):
    done, folder = results[name]
    line, words = STOPS_AT[name]
    assert done.returncode == 1
    assert done.stdout == ""                                             # 何も実行していない
    assert [p.name for p in folder.iterdir()] == ["program.dfy"]         # Python も作っていない
    assert re.search(rf"{name}\.logi:{line}:\d+: .*{words}", done.stderr), done.stderr


@real
@pytest.mark.parametrize("seed", SEEDS)
def test_random_programs_print_what_python_computes(results, seed):
    """変換器とは別に計算した値と、証明を通して動かした結果が同じになる。"""
    done, _ = results[f"random{seed}"]
    assert done.returncode == 0, done.stderr
    assert done.stdout == logilang_random.program(seed)[1]


@real
def test_true_conditions_are_proved_and_false_ones_are_not(results):
    assert results["true"][0].returncode == 0, results["true"][0].stderr
    source = conditions_program(False).splitlines()
    wanted = {n for n, line in enumerate(source, 1) if line.startswith("  jejo")}
    got = {int(n) for n in re.findall(r"false\.logi:(\d+):\d+: 確認する条件", results["false"][0].stderr)}
    assert len(wanted) == 60 and got == wanted


@real
def test_conditions_about_arrays(results):
    """印（証明済みか）が、手で決めた真偽と同じになる。"""
    text = results["arrays"][0].stderr
    marks = keywords.load_marks()
    for truth, conditions in ARRAYS.items():
        for c in conditions:
            assert f" {marks['proven' if truth else 'unchecked']} jejo {c}\n" in text, c


def nested(inner, sa="[1, 2]", ka="[2, 3, 1]"):
    return MAIN.format(f"nekulo sa := {sa}; nekulo ka := {ka}; jejo epule i: 0..|sa| {{ {inner} }};")


@pytest.mark.parametrize("inner, short", [
    ("alo u: 0..|ka| { ka[u] == sa[i] }", True),
    ("alo u: 0..|ka| { sa[i] == ka[u] }", True),
    ("alo u: 1..|ka| { ka[u] == sa[i] }", False),              # 始まりが違う
    ("alo u: 0..|sa| { ka[u] == sa[i] }", False),              # 別の配列の長さ
    ("alo u: 0..|ka| { ka[u] == u }", False),                  # 比べる値が u で変わる
    ("alo u: 0..|ka| { ka[u] != sa[i] }", False),
    ("alo u: 0..|ka| { ka[u] == sa[i] && u > 0 }", False),
])
def test_membership_is_translated_only_when_it_means_the_same(inner, short):
    text = translate(parse(nested(inner))).text
    assert (" in ka)" in text) == short and ("exists" in text) != short


def test_membership_outside_a_quantifier_stays_as_written():
    source = MAIN.format("nekulo ka := [2, 3, 1]; jejo alo u: 0..|ka| { ka[u] == 3 };")
    assert " in ka" not in translate(parse(source)).text


@real
@pytest.mark.parametrize("ka, holds", [("[2, 3, 1]", True), ("[2, 3]", False)])
def test_membership_means_what_it_says(ka, holds, tmp_path):
    dfy = tmp_path / "a.dfy"
    source = nested("alo u: 0..|ka| { ka[u] == sa[i] }", ka=ka).replace("jejo", "jejo ka[0] == 2 && ka[|ka| - 1] == ka[|ka| - 1]; jejo sa[0] == 1 && sa[1] == 2; jejo")
    if holds:
        source = source.replace("jejo", "jejo ka[2] == 1; jejo", 1)
    dfy.write_text(translate(parse(source)).text, encoding="utf-8")
    assert dafny.verify(dfy).ok == holds


def test_a_keyword_used_as_a_name_is_explained():
    with pytest.raises(LogiError, match="「leta」は、この言語の決まった語"):
        parse(MAIN.format("nekulo leta := 1;"))


@real
def test_a_changed_file_is_verified_again(tmp_path):
    """合格したファイルと1文字も違わないときだけ、変換のときの検証を省く。"""
    path = tmp_path / "a.dfy"
    path.write_text("method Main() { assert 1 + 1 == 2; }\n", encoding="utf-8")
    verdict = dafny.verify(path)
    assert verdict.ok and verdict.source
    assert (dafny.to_python(path, verdict) / "__main__.py").exists()
    path.write_text("method Main() { assert 1 + 1 == 3; }\n", encoding="utf-8")
    with pytest.raises(RuntimeError):
        dafny.to_python(path, verdict)
    assert not dafny.verify(path).source
