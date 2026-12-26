"""人名・地名の表（docs/proposals/029）。"""

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
import names  # noqa: E402


def test_names_follow_the_sound_rule():
    assert names.problems(names.load()) == []


def test_kana_examples():
    cases = {"トム": "Tomu", "キョート": "Kioto", "ボストン": "Posutonu", "アンナ": "Ana", "ジャパン": "Sapanu",
             "オーサカ": "Osaka", "ティファニー": "Tipani", "ウィリアム": "Wiliamu"}
    assert {k: names.kana_to_logi(k) for k in cases} == cases
