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
