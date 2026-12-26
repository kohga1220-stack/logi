"""人名・地名の音を、Logi の音にする（docs/proposals/029）。

dictionary/names.csv の sound 列（カタカナで書いた音）から logi 列を作る規則。web/translator.js の kanaToLogi と同じ。

- 清音・濁音・半濁音: b,p,f,v→p / d→t / g→k / z,j,sh→s / r→l / h は落とす（docs/grammar.md §8）
- ン → nu（ナ行の前では落とす）、ッ・ー は落とす、同じ母音が続けば1つにする
- 頭文字を大文字にする。品詞語尾にはそろえない

guard 列は、ふつうの語と紛れる表記の印（ja・en）。ja は「さん・くん」などが付くとき、en は文頭でないときだけ名前と読む。

使い方:
  python tools/names.py            # logi 列を書き直す
  python tools/names.py --check    # logi 列が規則どおりか、同じ形がないかを確かめる
  python tools/names.py トム ローマ  # その場で変換する
"""

import csv
import re
import sys
from pathlib import Path

NAMES = Path(__file__).resolve().parent.parent / "dictionary" / "names.csv"
FIELDS = ["logi", "kind", "ja", "en", "adj", "sound", "guard"]
KINDS = {"country", "place", "person", "family"}

ROWS = {
    "k": "カキクケコガギグゲゴ", "s": "サシスセソザジズゼゾ", "t": "タチツテトダヂヅデド", "n": "ナニヌネノ",
    "": "アイウエオハヒフヘホ", "p": "バビブベボパピプペポ", "m": "マミムメモ", "l": "ラリルレロ",
}
KANA = {ch: c + "aiueo"[i % 5] for c, chars in ROWS.items() for i, ch in enumerate(chars)}
KANA.update({"チ": "si", "ヂ": "si", "フ": "pu", "ヴ": "pu", "ヤ": "ja", "ユ": "ju", "ヨ": "jo", "ワ": "wa", "ヲ": "o", "ン": "nu",
             "ッ": "", "ー": "", "ァ": "a", "ィ": "i", "ゥ": "u", "ェ": "e", "ォ": "o", "ャ": "ja", "ュ": "ju", "ョ": "jo"})
SMALL = {"ァ": "a", "ィ": "i", "ゥ": "u", "ェ": "e", "ォ": "o", "ャ": "a", "ュ": "u", "ョ": "o"}


def kana_to_logi(kana):
    out = []
    kana = re.sub(r"ン(?=[ナニヌネノ])", "", kana)
    for ch in kana:
        if ch in SMALL and out and out[-1]:
            prev = out[-1]
            if ch in "ャュョ" and prev[0] != "s":     # キョ → kio、シャ → sa
                out.append(SMALL[ch])
            elif prev == "u" and ch in "ァィェォ":     # ウィ → wi
                out[-1] = "w" + SMALL[ch]
            else:                                       # ファ → pa、ティ → ti、ジェ → se
                out[-1] = prev[:-1] + SMALL[ch]
        elif ch in KANA:
            out.append(KANA[ch])
        elif ch not in "・＝= ":
            raise ValueError(f"カタカナではない文字: {ch}（{kana}）")
    s = re.sub(r"([aiueo])\1+", r"\1", "".join(out))
    return s[:1].upper() + s[1:]


def load():
    with NAMES.open(newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def problems(rows):
    out, seen = [], {}
    for r in rows:
        form = kana_to_logi(r["sound"])
        if r["logi"] != form:
            out.append(f"{r['ja']}: logi が {r['logi']}、規則では {form}")
        if r["kind"] not in KINDS:
            out.append(f"{r['ja']}: kind が {r['kind']}")
        if not re.fullmatch(r"(?:[PTKMNSLWJ]?[AIUEO]|[PTKMNSLWJ][aiueo])(?:[ptkmnslwj]?[aiueo])*", r["logi"]):
            out.append(f"{r['logi']}: Logi の音の形ではない")
        for col in ("ja", "en", "adj"):
            for name in filter(None, r[col].split("|")):
                if (col, name) in seen:
                    out.append(f"{name} が2回ある")
                seen[(col, name)] = 1
        key = (r["kind"], r["logi"])     # 人名と国名が同じ形になるのはよい（Smith と smith のように、文脈で分かる）
        if key in seen:
            out.append(f"{r['logi']}: {seen[key]} と {r['ja']} が同じ形")
        seen[key] = r["ja"]
    return out


def main(argv):
    if argv and argv[0] != "--check":
        for a in argv:
            print(a, "→", kana_to_logi(a))
        return 0
    rows = load()
    if not argv:
        for r in rows:
            r["logi"] = kana_to_logi(r["sound"])
        with NAMES.open("w", newline="", encoding="utf-8") as f:
            w = csv.DictWriter(f, FIELDS, lineterminator="\n")
            w.writeheader()
            w.writerows(rows)
    bad = problems(rows)
    print("\n".join(bad) if bad else f"名前 {len(rows)}件に問題はありません")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
