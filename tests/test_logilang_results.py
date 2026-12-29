"""説明に書いた測定の数が、記録（CSV）と合っているか。"""

import csv
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
README = (ROOT / "logilang" / "trial" / "README.md").read_text(encoding="utf-8")
LOG = (ROOT / "logilang" / "trial" / "LOG.md").read_text(encoding="utf-8")


def rows(name):
    with open(ROOT / "tests" / name, encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


def test_tip():
    data = rows("tip_results.csv")
    size = Counter(r["side"] for r in data)
    passed = {w: Counter(r["side"] for r in data if r[w] == "通った") for w in ("alone", "given")}
    assert size == {"fix": 72, "final": 79}
    for text in (README, LOG):
        assert f"| {passed['alone']['fix']} | {passed['alone']['final']} |" in text
        assert f"| {passed['given']['fix']} | **{passed['given']['final']}** |" in text
    assert not [r["id"] for r in data if r["alone"] == "通った" and r["given"] != "通った"]


def test_requests():
    data = rows("requests_results.csv")
    here = {f.stem for f in (ROOT / "tests" / "requests").glob("*.txt")}
    assert {r["name"] for r in data} == here
    count = lambda side, *keys: sum(r["side"] == side and all(r[k] == "はい" for k in keys) for r in data)      # noqa: E731
    for what, keys in (("書いた", []), ("どの文も1通りに読めた", ["read"]), ("文だけから条件を作り、証明まで通った", ["proven"]),
                       ("文の条件が、元の人の条件と同じ意味だと証明できた", ["enough", "no_more"])):
        assert f"| {what} | {count('fix', *keys)} | {count('final', *keys)} |" in LOG
    japanese = [r for r in data if r["japanese_enough"]]
    same = sum(r["japanese_enough"] == r["japanese_no_more"] == "はい" for r in japanese)
    assert f"{len(japanese)}件のうち{same}件で、日本語から作った条件が" in LOG
    assert f"証明まで通ったのは、{len(japanese)}件のうち{sum(r['japanese_proven'] == 'はい' for r in japanese)}件" in LOG


def test_programs_written_by_others():
    data = [r for r in rows("outside_results.csv") if r["round"] == "24" and r["side"] == "final"]
    assert len(data) == 13
    for what, key, form in (("Dafny だけ", "alone", "{}"), ("元の人の証明つき", "human", "{}"), ("道具が証明を探す", "given", "**{}**"), ("文章だけから", "prose", "**{}**")):
        assert f"| {what} | {form.format(sum(r[key] == '通った' for r in data))} |\n" in LOG
