"""tools/measure_stage_a.py（提案026 段階3 の測定）の、出題と採点のテスト。モデルは使わない。"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "tools"))
import measure_stage_a as m  # noqa: E402


def test_items_are_fixed_by_the_seed():
    first, pool = m.make_items()
    assert first == m.make_items()[0]
    assert pool >= m.N_A
    assert [sum(i["set"] == s for i in first) for s in "abc"] == [100, 200, 40]
    assert all(i["accept"] for i in first)


def test_sentence_must_contain_the_word_itself():
    assert m.find_sentence("刀", ["電気剃刀で髭を剃る。"]) is None
    assert m.find_sentence("持", ["鞄を持って行く。"]) == "鞄を持って行く。"
    assert m.find_sentence("パン", ["フライパンを洗う。", "パンを食べる。"]) == "パンを食べる。"


def test_scoring_ignores_case_articles_and_inflection():
    assert m.correct("To run.", ["run"]) and m.correct("The dogs", ["dog"]) and m.correct("Running", ["run"])
    assert not m.correct("run away", ["run"]) and not m.correct("", ["run"])


def test_wilson_interval_contains_the_rate():
    lo, hi = m.wilson(60, 100)
    assert 0.49 < lo < 0.6 < hi < 0.70
