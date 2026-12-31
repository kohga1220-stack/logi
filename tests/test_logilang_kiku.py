"""CSV に日本語で尋ねるところ（logilang/stats/kiku.py）。答えは、同じ計算を Python で別に書いたものと比べる。

例の2つの CSV は作り物。問いは、道具を作った側（Duet）が書いた。
"""

import csv
import shutil
import statistics as st
from fractions import Fraction as F
from pathlib import Path

import pytest

from logilang import keywords
from logilang.evaluate import Evaluator
from logilang.parser import parse
from logilang.stats import kiku
from logilang.stats.__main__ import show

HERE = Path(__file__).resolve().parent.parent / "logilang" / "stats"


def load(name):
    with (HERE / name).open(encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        return kiku.Table(reader.fieldnames, list(reader))


SURVEY, SMALL = load("example2.csv"), load("example.csv")


def rows(table, *names):
    """空の値のない行。数は分数にする。"""
    return [{n: F(r[n]) if n in table.numeric else r[n] for n in names} for r in table.rows if all(r[n].strip() for n in names)]


def mean(xs):
    xs = list(xs)
    return sum(xs, F(0)) / len(xs)


def share(hits, among):
    return F(100 * len(hits), len(among))


def pick(name, *names, where=lambda r: True, table=SURVEY):
    return [r[name] for r in rows(table, name, *names) if where(r)]


# 問い → Python で書いた答え
ANSWERS = {
    "数学の平均点は？": lambda: mean(pick("数学")),
    "男子の数学の平均": lambda: mean(pick("数学", "性別", where=lambda r: r["性別"] == "男")),
    "勉強時間が3時間以上の人の数学の平均": lambda: mean(pick("数学", "勉強時間", where=lambda r: r["勉強時間"] >= 3)),
    "Aクラスの英語の中央値": lambda: st.median(pick("英語", "クラス", where=lambda r: r["クラス"] == "A")),
    "Bクラスで数学が60点を超えた人は何人": lambda: len(pick("数学", "クラス", where=lambda r: r["クラス"] == "B" and r["数学"] > 60)),
    "満足度が4以上の人の割合": lambda: share(pick("満足度", where=lambda r: r["満足度"] >= 4), pick("満足度")),
    "数学が英語より高い人の割合": lambda: share(pick("数学", "英語", where=lambda r: r["数学"] > r["英語"]), pick("数学", "英語")),
    "数学と英語の合計の平均": lambda: mean(r["数学"] + r["英語"] for r in rows(SURVEY, "数学", "英語")),
    "2年生と3年生の英語の平均の差は？": lambda: mean(pick("英語", "学年", where=lambda r: r["学年"] == 2)) - mean(pick("英語", "学年", where=lambda r: r["学年"] == 3)),
    "女子のうち、数学が平均より高い人の割合": lambda: share(pick("数学", "性別", where=lambda r: r["性別"] == "女" and r["数学"] > mean(pick("数学"))), pick("数学", "性別", where=lambda r: r["性別"] == "女")),
    "クラスがC以外の人の英語の平均": lambda: mean(pick("英語", "クラス", where=lambda r: r["クラス"] != "C")),
    "英語が50点台の人数": lambda: len(pick("英語", where=lambda r: 50 <= r["英語"] < 60)),
    "数学が60点から80点の人は何人ですか": lambda: len(pick("数学", where=lambda r: 60 <= r["数学"] <= 80)),
    "満足度が1か2の人の人数": lambda: len(pick("満足度", where=lambda r: r["満足度"] in (1, 2))),
    "数学も英語も70点以上の人の割合": lambda: share(pick("数学", "英語", where=lambda r: min(r["数学"], r["英語"]) >= 70), pick("数学", "英語")),
    "英語が一番低い人の数学の点は？": lambda: [m for m, e in zip(pick("数学", "英語"), pick("英語", "数学")) if e == min(pick("英語", "数学"))],
    "数学の最大と最小の差": lambda: max(pick("数学")) - min(pick("数学")),
    "英語の点が数学の点より20点以上高い人": lambda: len(pick("英語", "数学", where=lambda r: r["英語"] - r["数学"] >= 20)),
    "数学と英語の差の絶対値の平均": lambda: mean(abs(r["数学"] - r["英語"]) for r in rows(SURVEY, "数学", "英語")),
    "Bクラス以外で数学が一番高い点": lambda: max(pick("数学", "クラス", where=lambda r: r["クラス"] != "B")),
    "2年生の男子の数学の平均": lambda: mean(pick("数学", "学年", "性別", where=lambda r: r["学年"] == 2 and r["性別"] == "男")),
    "女子の人数と男子の人数の差": lambda: len(pick("性別", where=lambda r: r["性別"] == "女")) - len(pick("性別", where=lambda r: r["性別"] == "男")),
    "数学の平均は英語の平均よりどれだけ高い？": lambda: mean(pick("数学", "英語")) - mean(pick("英語", "数学")),
    "その他の人の数学の平均": lambda: mean(pick("数学", "性別", where=lambda r: r["性別"] == "その他")),
    "数学を学年で割った値の平均": lambda: mean(r["数学"] / r["学年"] for r in rows(SURVEY, "数学", "学年")),
    "AクラスとBクラスの数学の平均の差": lambda: mean(pick("数学", "クラス", where=lambda r: r["クラス"] == "A")) - mean(pick("数学", "クラス", where=lambda r: r["クラス"] == "B")),
    "勉強時間の合計は何時間？": lambda: sum(pick("勉強時間")),
}


class Quick(kiku.Answer):
    """証明せずに、書き出した Logi のプログラムを、評価器で動かす（試験を速くするため）。"""

    def run(self, source, given):
        program = parse(source, keywords.load())
        f = next(i for i in program.items if i.name == "tuso")
        return list(Evaluator(program, 5_000_000).value(f.body, {**{p.name: tuple(v) if isinstance(v, list) else v for p, v in zip(f.params, given)}, "koto": 0}))


class Plain:
    """stats.logi のかわりに、Python で計算する。"""

    def call(self, name, *args):
        xs = args[0]
        return {"amosa": lambda: [mean(xs)], "newia": lambda: [st.median(xs), sorted(xs)], "totala_koto": lambda: [sum(xs, F(0))]}[name]()


@pytest.mark.parametrize("question", ANSWERS)
def test_answers(question):
    readings = kiku.Reader(SURVEY).read(question)
    assert readings
    assert sum(c - readings[0][0] <= 0.04 for c, _, _ in readings) == 1, [kiku.said(x) for _, _, x in readings]
    x = readings[0][2]
    answer = Quick(SURVEY, Plain())
    kept, _ = answer.rows(x)
    assert answer.value(x, kept)[0] == ANSWERS[question](), kiku.said(x)


def test_an_unclear_question_gets_both_answers():
    out = []
    kiku.ask(SMALL, "前と後の差の平均", Plain(), show, say=out.append, answer=Quick)
    text = "\n".join(out)
    assert "2通りに読める" in text and "（後 − 前）の平均" in text and "（前 − 後）の平均" in text
    change = mean(F(r["後"]) - F(r["前"]) for r in SMALL.rows)
    assert f"答え: {show(change)}" in text and f"答え: {show(-change)}" in text


def test_groups_and_missing_values():
    out = []
    assert kiku.ask(SURVEY, "性別ごとの英語の平均", Plain(), show, say=out.append, answer=Quick) == 0
    text = "\n".join(out)
    for g in ("男", "女", "その他"):
        assert f"{g}: {show(mean(pick('英語', '性別', where=lambda r, g=g: r['性別'] == g)))}" in text
    assert "空の値がある 1行は除いた" in text


def table(text):
    lines = [line.split(",") for line in text.split()]
    return kiku.Table(lines[0], [dict(zip(lines[0], x)) for x in lines[1:]])


def said(t, question):
    return kiku.said(kiku.Reader(t).read(question)[0][2])


def test_common_nouns_are_not_taken_for_values():
    """曜日の列に「日」があっても、「雨の日」の「日」は日曜ではない（はじめは読み違えた）。"""
    shop = table("曜日,天気,売上 日,雨,3 月,雨,5 土,晴れ,9")
    assert said(shop, "雨の日の売上の平均") == "天気が「雨」 の行の、売上の平均"
    assert said(shop, "日曜の売上の平均") == "曜日が「日」 の行の、売上の平均"
    assert said(shop, "土曜か日曜の売上の合計") == "（曜日が「土」、または、曜日が「日」） の行の、売上の合計"


def test_forms_used_in_experiments():
    lab = table("条件,性別,年齢,事前不安,事後不安 統制,男,20,5,6 実験,女,31,7,3 実験,男,25,6,6")
    for question, reading in {
        "条件ごとの事後不安の平均と標準偏差": "条件ごとに、事後不安の平均、事後不安の標準偏差",
        "条件別の男女の人数": "条件ごとに、性別ごとに、全部の行の数",
        "不安が下がった人の割合": "全部の行のうち、事後不安が事前不安より小さい の行の割合",
        "20歳以上30歳未満の人数": "（年齢が20以上、かつ、年齢が30より小さい） の行の、数",
        "30代の人の事前不安の平均": "（年齢が30以上、かつ、年齢が40より小さい） の行の、事前不安の平均",
        "事前から事後への変化の平均": "（事後不安 − 事前不安）の平均",
        "実験群の男性の人数": "（条件が「実験」、かつ、性別が「男」） の行の、数",
    }.items():
        assert said(lab, question) == reading
    out = []
    assert kiku.ask(lab, "条件別の男女の人数", Plain(), show, say=out.append, answer=Quick) == 0
    assert "  実験・女: 1" in out and "  統制・男: 1" in out


def test_no_division_by_zero():
    out = []
    kiku.ask(table("a,b 1,0 2,3"), "aをbで割った値の平均", Plain(), show, say=out.append, answer=Quick)
    assert "割れない" in out[-1]


def test_what_it_cannot_read_or_compute_is_said():
    out = []
    assert kiku.ask(SURVEY, "来年の数学を予想して", Plain(), show, say=out.append, answer=Quick) == 1
    assert "読めない問い" in out[0]
    out = []
    assert kiku.ask(SURVEY, "数学が200点以上の人の英語の平均", Plain(), show, say=out.append, answer=Quick) == 1
    assert "当てはまる行がない" in "\n".join(out)


def test_a_bare_number_is_not_guessed():
    """「5」だけでは、どの列の5か分からない。"""
    assert not kiku.Reader(SURVEY).read("5の人の平均")


PEOPLE = """番号,校種,性別,研修,点数,経験年数,合否,介入前,介入後
1,小学校,男,受けた,70,3,合格,3,5
2,中学校,女,受けていない,55,12,不合格,4,4
3,高校,女,受けた,81,8,合格,2,6
4,小学校,男,受けていない,64,21,合格,5,7
5,中学校,女,受けた,47,15,不合格,1,2
6,高校,男,受けていない,90,30,合格,6,8
7,小学校,女,受けた,58,9,不合格,2,3
8,中学校,男,受けた,73,11,合格,3,3
"""


@pytest.mark.parametrize("question, reading", [line.split(" → ") for line in """点数に男女差はある？ → 点数を、性別の組で比べる検定
点数に性差はありますか → 点数を、性別の組で比べる検定
点数は校種で違いますか？ → 点数を、校種の組で比べる検定
校種間で点数に差があるか → 点数を、校種の組で比べる検定
研修の有無で点数に差は出る？ → 点数を、研修の組で比べる検定
研修を受けた人は受けていない人より点数が高い？ → 点数を、研修の組で比べる検定
点数は研修を受けた人のほうが高い？ → 点数を、研修の組で比べる検定
小学校と高校の点数の差は有意？ → 点数を、「小学校」と「高校」（校種）で比べる検定
中学校の教師は小学校の教師より点数が高いか検定して → 点数を、「中学校」と「小学校」（校種）で比べる検定
小学校、中学校、高校で点数に差はある？ → 点数を、校種の組で比べる検定
合格率は校種によって違う？ → 合否が「合格」 の行の割合を、校種の組で比べる検定
男女で合否に差がある？ → 合否が「合格」 の行の割合を、性別の組で比べる検定
研修と合否に関係はある？ → 合否が「合格」 の行の割合を、研修の組で比べる検定
点数が60点以上の人の割合は研修で違う？ → 点数が60以上 の行の割合を、研修の組で比べる検定
小学校では研修の有無で点数に差がある？ → 校種が「小学校」 の行だけで、点数を、研修の組で比べる検定
介入前と介入後の差は有意？ → 同じ行の介入前から介入後への変化の検定
点数と経験年数に関係はある？ → 点数と経験年数の相関係数""".splitlines()])
def test_ways_to_ask_for_a_test(question, reading):
    table = table_of(PEOPLE)
    readings = kiku.Reader(table).read(question)
    near = [x for c, _, x in readings if c - readings[0][0] <= 0.04]
    assert [kiku.said(x) for x in near] == [reading]


@pytest.mark.parametrize("question, reading, order", [(*line.split(" → "), "") if line.count(" → ") == 1 else tuple(line.split(" → ")) for line in """点数を、経験年数と研修で予測すると？ → 点数を、経験年数・研修で予測する重回帰
点数に影響しているのは、経験年数と介入前のどちら？ → 点数を、経験年数・介入前で予測する重回帰
点数に対する経験年数と介入前の交互作用はある？ → 点数を、経験年数・介入前・経験年数×介入前で予測する重回帰
経験年数と性別の交互作用は点数に影響する？ → 点数を、経験年数・性別・経験年数×性別で予測する重回帰
校種と性別で点数は違う？ → 点数を、校種と性別で同時に比べる検定（2要因の分散分析）
点数は、性別と校種で差がある？ → 点数を、性別と校種で同時に比べる検定（2要因の分散分析）
校種と研修の交互作用は点数に影響する？ → 点数を、校種と研修で同時に比べる検定（2要因の分散分析）
二元配置分散分析で、校種と性別によって点数に差がある？ → 点数を、校種と性別で同時に比べる検定（2要因の分散分析） → 分散
経験年数が点数に与える影響は、研修によって違う？ → 点数を、経験年数・研修・経験年数×研修で予測する重回帰
研修を受けた人のほうが点数は高い？ → 点数を、研修の組で比べる検定
校種によって研修の有無は違う？ → 研修が「受けた」 の行の割合を、校種の組で比べる検定
重回帰分析をして。目的変数は点数、説明変数は経験年数と校種 → 点数を、経験年数・校種で予測する重回帰
女性だけで、点数を経験年数と介入前で説明できる？ → 性別が「女」 の行だけで、点数を、経験年数・介入前で予測する重回帰
点数は、経験年数、研修、性別の影響を受ける？ → 点数を、経験年数・研修・性別で予測する重回帰
経験年数が増えると点数は上がる？ → 経験年数と点数の相関係数
経験年数と介入前、どちらが点数と関係が強い？ → 経験年数と点数の相関係数、介入前と点数の相関係数
校種と研修のクロス集計を見たい → 校種と研修の関係の検定（カイ2乗検定）
カイ二乗検定で、性別と研修に関係はある？ → 性別と研修の関係の検定（カイ2乗検定）
点数が一番高い校種はどこ？ → 校種ごとに、点数の平均
研修は点数に影響する？ → 点数を、研修の組で比べる検定
校種によって点数に差があるか、分散分析で確かめて → 点数を、校種の組で比べる検定 → 分散
t検定で男女の点数を比べる → 点数を、性別の組で比べる検定 → t
順位で、点数は性別で差がある？ → 点数を、性別の組で比べる検定 → 順位""".splitlines()])
def test_ways_to_ask_for_an_analysis(question, reading, order):
    readings, asked = kiku.read(table_of(PEOPLE), question)
    near = [x for c, _, x in readings if c - readings[0][0] <= 0.04]
    assert ([kiku.said(x) for x in near], asked) == ([reading], order)


def test_two_columns_named_alike():
    """「夏と冬でストレスに差は？」で、「夏のストレス」と「冬のストレス」を選ぶ。"""
    table = table_of("夏のストレス,冬のストレス,1学期の点(数),3学期の点(数)\n1,2,3,4\n2,3,4,5\n3,3,1,2\n")
    for question, one, two in (("夏と冬でストレスに差はある？", "夏のストレス", "冬のストレス"), ("ストレスは夏より冬のほうが高い？", "夏のストレス", "冬のストレス"), ("1学期と3学期で点(数)は変わった？", "1学期の点(数)", "3学期の点(数)")):
        readings, _ = kiku.read(table, question)
        assert kiku.said(readings[0][2]) == f"同じ行の{one}から{two}への変化の検定"


@pytest.mark.parametrize("question", ["研修の効果はある？", "40代と20代で点数に差がある？", "塾の有無で点数に差がある？", "校種と性別と合否に関係はある？"])
def test_a_test_that_is_not_clear_is_refused(question):
    assert kiku.Reader(table_of(PEOPLE)).read(question) == []


def table_of(text):
    rows = list(csv.DictReader(text.splitlines()))
    return kiku.Table(list(rows[0]), rows)


def test_with_the_proof(capsys):
    if shutil.which("dafny") is None:
        pytest.skip("dafny が入っていない")
    from logilang.stats.__main__ import main
    assert main(["聞く", str(HERE / "example2.csv"), "数学が英語より高い人の割合は？"]) == 0
    out = capsys.readouterr().out
    assert "読み方: 全部の行のうち、数学が英語より大きい の行の割合" in out
    assert show(ANSWERS["数学が英語より高い人の割合"]()) in out
    readme = (HERE / "README.md").read_text(encoding="utf-8")
    assert out.strip() in readme                                     # 説明に書いた例は、本当の結果
    assert main(["群", str(HERE / "example.csv"), "前", "組"]) == 0
    direct = capsys.readouterr().out
    assert main(["聞く", str(HERE / "example.csv"), "前は組で差がある？"]) == 0
    asked = capsys.readouterr().out
    assert direct.strip() in asked
    assert main(["聞く", str(HERE / "example.csv"), "前と後に有意な差はある？"]) == 0
    assert "p値（符号検定・両側）" in capsys.readouterr().out
    # 順位の検定・割合の検定・名前を挙げた2つの組
    data = list(csv.DictReader(open(HERE / "example2.csv", encoding="utf-8")))
    assert main(["順位群", str(HERE / "example.csv"), "前", "組"]) == 0
    direct = capsys.readouterr().out
    assert main(["聞く", str(HERE / "example.csv"), "順位で、前は組で差がある？"]) == 0
    assert direct.strip() in capsys.readouterr().out
    for command, question in ((["t検定", "前", "組"], "ｔ検定で、前は組で差がある？"), (["対応t検定", "前", "後"], "対応のあるt検定で、前と後に差がある？"), (["分散分析", "前", "組"], "分散分析で、組によって前に差がある？"), (["重回帰", "後", "前", "組"], "後を、前と組で予測すると？"), (["重回帰", "後", "前", "問1"], "前と問1が後に与える影響は？")):
        assert main([command[0], str(HERE / "example.csv"), *command[1:]]) == 0
        direct = capsys.readouterr().out
        assert main(["聞く", str(HERE / "example.csv"), question]) == 0
        assert direct.strip() in capsys.readouterr().out
    assert main(["カイ2乗", str(HERE / "example2.csv"), "性別", "クラス"]) == 0
    direct = capsys.readouterr().out
    for question in ("性別とクラスに関係はある？", "性別とクラスのクロス集計", "カイ2乗検定で、性別とクラスに関係はある？"):
        assert main(["聞く", str(HERE / "example2.csv"), question]) == 0
        assert direct.split("（空の値")[0].strip() in capsys.readouterr().out
    assert main(["聞く", str(HERE / "example.csv"), "分散分析で、前と後に差がある？"]) == 1          # 前後の変化は、分散分析では答えない
    capsys.readouterr()
    for question in ("男と女で、数学が50点以上の人の割合に差がある？", "数学が50点以上の人の割合は、男と女で違う？"):
        assert main(["聞く", str(HERE / "example2.csv"), question]) == 0
        out = capsys.readouterr().out
        for kind in ("男", "女"):
            scores = [float(r["数学"]) for r in data if r["性別"] == kind and r["数学"].strip()]
            assert f"（{len(scores)}個のうち {sum(x >= 50 for x in scores)}個）" in out
    assert main(["聞く", str(HERE / "example2.csv"), "1年と3年で、数学に差がある？"]) == 0
    out = capsys.readouterr().out
    assert all(f"{k} {sum(r['学年'] == k and bool(r['数学'].strip()) for r in data)}個" in out for k in "13")
    assert main(["聞く", str(HERE / "example2.csv"), "数学は性別で差がある？"]) == 0
    assert "どの2つの組も。3回" in capsys.readouterr().out
    # 条件に合う行だけで、比べる
    assert main(["聞く", str(HERE / "example2.csv"), "Aクラスでは、男と女で数学に差がある？"]) == 0
    out = capsys.readouterr().out
    assert all(f"{k} {sum(r['性別'] == k and r['クラス'] == 'A' and bool(r['数学'].strip()) for r in data)}個" in out for k in ("男", "女"))


@pytest.mark.parametrize("question, reading", [line.split(" → ") for line in """Q1からQ3の信頼性は？ → Q1・Q2・Q3の信頼性（クロンバックのアルファ）
Q1、Q3のα係数 → Q1・Q3の信頼性（クロンバックのアルファ）
Q1〜Q3の相関 → Q1・Q2・Q3の相関表
Q1からQ3に差がある？ → 同じ行のQ1・Q2・Q3の差の検定（対応のある分散分析）
Q1とQ3の相関 → Q1とQ3の相関係数
Q1、Q2、Q3の平均に差はある？ → 同じ行のQ1・Q2・Q3の差の検定（対応のある分散分析）
どの校種の困難感が一番高い？ → 校種ごとに、困難感の平均
年数が上がるほど困難感は低くなる？ → 年数と困難感の相関係数
年数が10年以上の人は、10年未満の人より困難感が低い？ → 困難感を、［年数が10以上］の行と［年数が10より小さい］の行で比べる検定
年数が10年以上の教師と、年数が5年以下の教師で、困難感に差がある？ → 困難感を、［年数が10以上］の行と［年数が5以下］の行で比べる検定
小学校の人は中学校の人より困難感が高い？ → 困難感を、［校種が「小」］の行と［校種が「中」］の行で比べる検定
Q1からQ3への変化は有意？ → 同じ行のQ1からQ3への変化の検定
Q1からQ3の平均は？ → Q1の平均、Q2の平均、Q3の平均
年数と困難感の関係は校種で違う？ → 困難感を、年数・校種・年数×校種で予測する重回帰
年数が長い教師は困難感が低い？ → 年数と困難感の相関係数""".splitlines()])
def test_ways_to_ask_about_a_questionnaire(question, reading):
    names = ["校種", "年数", "Q1", "Q2", "Q3", "困難感"]
    rows = [dict(zip(names, (k, *map(str, v)))) for k, *v in (("小", 3, 1, 2, 5, 2.5), ("中", 12, 4, 4, 1, 3), ("高", 7, 5, 3, 2, 3.5), ("小", 30, 2, 2, 4, 1), ("中", 8, 3, 5, 2, 4), ("高", 21, 4, 1, 1, 2), ("小", 15, 2, 3, 3, 1.5), ("中", 2, 5, 5, 1, 4.5))]
    readings, order = kiku.read(kiku.Table(names, rows), question)
    assert [kiku.said(x) for _, _, x in readings if x == readings[0][2]] == [reading] and order == ""
