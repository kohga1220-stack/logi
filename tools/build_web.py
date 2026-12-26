"""web/lexicon.js を作る（翻訳機が読む辞書データ）。

dictionary/final.csv の active な語と dictionary/glossary_en.csv（英語訳）を合わせ、
ブラウザでも Node でも読める classic script として書き出す。
active でない語（廃止した語）は、形と品詞だけを LOGI_LEXICON.retired に入れる。翻訳には使わず、
web/pending.js が仮の語を作るときに、同じ形・1文字違いの形を避けるためだけに使う（coin_words.py と同じ）。
保存した仮の語（dictionary/pending_words.csv）は LOGI_LEXICON.pending に、人名・地名（dictionary/names.csv）は LOGI_LEXICON.names に入れる。

使い方: python tools/build_web.py
"""

import csv
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import coin_words
import names
from validate import DEFAULT_DICTIONARY, load_rows

ROOT = Path(__file__).resolve().parent.parent
GLOSSARY = ROOT / "dictionary" / "glossary_en.csv"
OUTPUT = ROOT / "web" / "lexicon.js"

# 英語訳を持たない語（翻訳機のコードが直接扱う）
NO_GLOSS = {"ni", "pa", "to", "te", "ku", "pe", "so", "se", "wa", "ja", "pulu", "kupulu", "mipulu",
            "pasu", "putu", "konu", "pinu", "no", "ka", "ta", "wutu"}


def japanese_surfaces(meaning):
    """'彼/彼女/それ' や '私たち（包括）' から、入力として受け付ける日本語表記を取り出す。"""
    meaning = re.sub(r"（.*?）", "", meaning)
    return [m for m in meaning.split("/") if m]


def load_glossary():
    with GLOSSARY.open(newline="", encoding="utf-8") as f:
        return {r["word"]: [e for e in r["en"].split("|") if e] for r in csv.DictReader(f)}


def build_retired():
    """active でない語の形・品詞・日本語の意味（final.csv の順）。"""
    return [{"w": r["word"], "pos": r["pos"], "jaNote": r["meaning_ja"]}
            for r in load_rows(DEFAULT_DICTIONARY) if r["status"] != "active"]


def build():
    rows = [r for r in load_rows(DEFAULT_DICTIONARY) if r["status"] == "active"]
    glossary = load_glossary()
    missing = [r["word"] for r in rows if r["word"] not in glossary and r["word"] not in NO_GLOSS]
    if missing:
        raise SystemExit(f"glossary_en.csv に英語訳がありません: {', '.join(missing)}")
    entries = []
    for r in rows:
        entries.append({
            "w": r["word"],
            "pos": r["pos"],
            "ja": japanese_surfaces(r["meaning_ja"]),
            "jaNote": r["meaning_ja"],
            "en": glossary.get(r["word"], []),
        })
    return entries


def build_pending(entries):
    """保存した仮の語（dictionary/pending_words.csv）。辞書に登録済みのものは除く"""
    known = {(e.strip().lower(), x["pos"]) for x in entries for e in x["en"]}
    return [{"w": form, "pos": pos, "en": english} for (english, pos), form in coin_words.load_pending(known).items()]


def build_names():
    """人名・地名（dictionary/names.csv。辞書の語ではない。docs/proposals/029）"""
    return [{"w": r["logi"], "kind": r["kind"], "ja": r["ja"].split("|"), "en": r["en"].split("|"),
             "adj": r["adj"], "guard": r["guard"]} for r in names.load()]


def render(entries, retired=(), pending=()):
    def dump(items):
        return ",\n".join(json.dumps(e, ensure_ascii=False, separators=(",", ":")) for e in items)
    return (
        "// 自動生成: python tools/build_web.py（編集しないでください）\n"
        "var LOGI_LEXICON = [\n" + dump(entries) + "\n];\n"
        "// 廃止した語の形（翻訳には使わない。web/pending.js が仮の語で同じ形を作らないため）\n"
        "LOGI_LEXICON.retired = [\n" + dump(retired) + "\n];\n"
        "// 保存した仮の語（dictionary/pending_words.csv。辞書の語ではない。web/pending.js が、この形をそのまま使う）\n"
        "LOGI_LEXICON.pending = [" + dump(pending) + "];\n"
        "// 人名・地名（dictionary/names.csv。辞書の語ではない）\n"
        "LOGI_LEXICON.names = [\n" + dump(build_names()) + "\n];\n"
        "if (typeof module !== 'undefined') { module.exports = LOGI_LEXICON; }\n"
    )


def main():
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    entries = build()
    retired = build_retired()
    OUTPUT.write_text(render(entries, retired, build_pending(entries)), encoding="utf-8")
    print(f"wrote {OUTPUT} ({len(entries)} entries, {len(retired)} retired forms)")


if __name__ == "__main__":
    main()
