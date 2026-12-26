"""web/pending.js（翻訳機の仮の語）が、Python 版（tools/coin_words.py・tools/pending_words.py）と同じ結果になるかを確かめる。

同じ辞書の状態・同じ入力で、同じ形・同じ状態の文が返ることを、Node で JavaScript 版を動かして比べる。
"""

import csv
import json
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))

import coin_words  # noqa: E402
import pending_words  # noqa: E402

pytestmark = pytest.mark.skipif(shutil.which("node") is None, reason="node が無い環境ではスキップ")

KEYS = ["word", "pos", "form", "status", "note", "count", "example"]

# 造語・既存語・語形変化・派生の副詞・機能語・複数形・同形を含む語（品詞は推定させる）
WORDS = """walrus walruses narwhal ocelot lantern hurry hurried hurrying snorkel snorkeled snorkeling snorkels zebra zebras
pigeon pigeons quickly happily gently basically terribly easily jelly hopeful careless dangerous famous joyful
whether million tenth second the and which running cutting loved loving wishes boxes churches buses analysis
thoroughly dining sink gargles wool scarf toothbrush toothpaste backpack slipper slippers apron ladle colander
spatula whisk kettle blender toaster faucet doorbell hallway windowsill pancake waffle muffin bagel cereal yogurt
glimpse glimpsed ponder pondered wander wandering grumble grumbled shiver shivering mumble mumbles sneeze
blorptastic xylophone quiz quizzes rhythm psychology knight wrist thumb chopsticks
""".split()


def run_js(payload):
    r = subprocess.run(["node", "tools/pending_batch.js"], cwd=ROOT, input=json.dumps(payload),
                       capture_output=True, text=True, timeout=300, check=True)
    return json.loads(r.stdout)


def state():
    return pending_words.load_state()


def test_coin_matches_python():
    taken, verbs, pos_of, _ = state()
    items = set()
    with (ROOT / "dictionary" / "glossary_en.csv").open(newline="", encoding="utf-8") as f:
        for g in csv.DictReader(f):
            if pos_of.get(g["word"]) in ("noun", "verb", "adj", "adv"):
                items.update((e.strip().lower(), pos_of[g["word"]]) for e in g["en"].split("|") if e.strip())
    # 辞書の英語を、今の辞書に対してもう一度造語する（近い形が辞書にあるので、候補を変える道を通る）。全部だと遅いので、30語に1語
    items = sorted(items)[::30]
    expected = [coin_words.coin(e, p, taken, verbs) for e, p in items]
    assert run_js({"mode": "coin", "items": items}) == expected


def test_propose_matches_python():
    taken, verbs, pos_of, e2w = state()
    items = [(w, pending_words.default_pos(w), 0, "", True) for w in WORDS]
    items += [(w, p, 0, "", False) for w in WORDS[::3] for p in ("noun", "verb", "adj", "adv")]
    expected = pending_words.propose(items, taken, verbs, pos_of, e2w, pending_words.load_meanings())
    got = [{k: r[k] for k in KEYS} for r in run_js({"mode": "propose", "items": items})]
    assert got == expected
    statuses = {r["status"].split("（")[0] for r in expected}
    assert {"OK", "既存", "対象外"} <= statuses   # 造語・既存語・対象外の道をすべて通っている


def test_dictionary_order_gives_the_same_first_word_as_glossary_order():
    """coin_words.py は glossary_en.csv の順、pending_words.py と web/pending.js は final.csv の順で、
    (英語, 品詞) の最初の語を選ぶ。両方が同じ語を選ぶことを確かめる（違うと、語幹の共有で形が変わる）。"""
    _, _, pos_of, by_dictionary = state()
    by_glossary = {}
    with (ROOT / "dictionary" / "glossary_en.csv").open(newline="", encoding="utf-8") as f:
        for g in csv.DictReader(f):
            for e in g["en"].split("|"):
                by_glossary.setdefault((e.strip().lower(), pos_of.get(g["word"])), g["word"])
    assert {k: v for k, v in by_glossary.items() if k in by_dictionary} == by_dictionary


def test_pending_node_tests_pass():
    result = subprocess.run(["node", "--test", "web/test/pending.test.js"], cwd=ROOT,
                            capture_output=True, text=True, timeout=120)
    assert result.returncode == 0, result.stdout + result.stderr


def test_saved_words_match_python():
    """保存した仮の語があるときも、JavaScript 版と Python 版は同じ結果を返す"""
    taken, verbs, pos_of, e2w = state()
    saved = {("narwhal", "noun"): "wakina", ("ponder", "verb"): "ponulo"}
    taken, verbs = taken | set(saved.values()), verbs | {"ponulo"}
    items = [(w, pending_words.default_pos(w), 0, "", True) for w in WORDS + ["narwhals"]] + [("narwhal", "noun", 0, "", False), ("ponder", "noun", 0, "", False)]
    expected = pending_words.propose(items, taken, verbs, pos_of, e2w, pending_words.load_meanings(), saved)
    pending = [{"w": w, "pos": p, "en": e} for (e, p), w in saved.items()]
    got = [{k: r[k] for k in KEYS} for r in run_js({"mode": "propose", "items": items, "pending": pending})]
    assert got == expected
    assert [r["form"] for r in expected if r["word"] == "narwhals"] == ["wakina"]
