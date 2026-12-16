"""辞書にない英語の語に、仮の Logi の形をつけて、一覧にする（提案026の段階0。助言だけ。何も保存しない）。

`tools/coin_words.py` と同じ規則（音訳 → 語尾 → 既存語と編集距離2以上）で、仮の形を出す。LLM は使わない。
辞書（`final.csv`）・`glossary_en.csv`・追加リストは、読むだけで、書き換えない。
形は、「語・品詞・辞書の今の状態」だけで決まる（一緒に渡した他の語では変わらない。辞書が変わると、衝突を避けるために、形が変わる）。
提案どうしで同じ形になったときは、形を変えず、「同形」と注意を出す。

使い方:
  python tools/pending_words.py walrus lantern:noun hurry:verb   # 語（:品詞 を省くと、語尾が -ly なら adv、それ以外は noun）
  python tools/pending_words.py --from-sentences sentences.txt   # 文の一覧の、未登録の英語の語（多い順）に仮の形をつける

出力の見方:
  - 「品詞」は仮。語の意味で決まるので、必ず確かめる（:verb などで指定し直せる）。形容詞・動詞も、既定では noun になる。
  - 語形変化（複数形・-ing・-ed）は、確実な規則だけ戻して、既存の語を探す。戻せなかった語形変化は、別の新語として出る（原形を手で確かめる）。
  - 「検査」は validate.py と同じ検査の結果。OK 以外は、そのまま使えない。
  - 辞書にすでにある語（英語の見出し・別名）は、品詞が合うものだけ、新しい語にせず既存の語を示す。同じ英語の別品詞の語があるときは、その語幹を共有して造語する（coin_words.py と同じ）。
  - 辞書に入れるには、`docs/WORKFLOW.md` §2 の手順（`overlap_check.py` など）を通す。この道具の出力は、その代わりにならない。
"""

import argparse
import csv
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import coin_words  # noqa: E402
import coverage_check  # noqa: E402
from validate import check_word  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
GLOSSARY = ROOT / "dictionary" / "glossary_en.csv"
POS_NAMES = ("noun", "verb", "adj", "adv")
# 機能語・冠詞など（造語の対象にしない）
STOPWORDS = set("""a an the and or but if of to in on at for with from by as is are was were be been am do does did have has had
i me my we our you your he she it its they them their this that these those there here not no so than then up down out off over
into onto about after before
zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen
twenty thirty forty fifty sixty seventy eighty ninety hundred thousand million first second third fourth fifth sixth seventh eighth ninth tenth""".split())
# 数詞・順序数は docs/grammar.md §5 と translator.js の扱い。機能語は M1ko が決めてから足す決まり（WORKFLOW §2）なので、造語の対象にしない
ADJ_SUFFIXES = ("ful", "ous", "ive", "able", "ible", "less", "ish")


def default_pos(word):
    if word.endswith("ly") and len(word) > 4:
        return "adv"
    if word.endswith(ADJ_SUFFIXES) and len(word) > 5:
        return "adj"
    return "noun"


def parse_word(arg):
    word, _, pos = arg.partition(":")
    word = word.strip().lower()
    pos = pos.strip() or default_pos(word)
    if pos not in POS_NAMES:
        raise ValueError(f"品詞は {', '.join(POS_NAMES)} のどれかにしてください: {arg}")
    return word, pos


def load_state():
    """辞書の今の状態。(taken, verbs, pos_of, english_to_word) を返す。
    english_to_word は (英語, 品詞) → 語。coin_words.py の main と同じ作り（同じ組の最初の語）"""
    _, rows = coin_words.load_dictionary()
    taken = {r["regenerated"] for r in rows}
    verbs = {r["regenerated"] for r in rows if r["pos"] == "verb"}
    pos_of = {r["regenerated"]: r["pos"] for r in rows}
    english_to_word = {}
    with GLOSSARY.open(newline="", encoding="utf-8") as f:
        for g in csv.reader(f):
            if len(g) >= 2:
                for e in g[1].split("|"):
                    english_to_word.setdefault((e.strip().lower(), pos_of.get(g[0])), g[0])
    return taken, verbs, pos_of, english_to_word


def base_forms(word):
    """語形変化を戻した候補（複数形 -s・-es、-ing、-ed）。確実な規則だけ。見つからなければ空"""
    out = []
    if word.endswith("ies") and len(word) > 4:
        out.append(word[:-3] + "y")
    if word.endswith("es") and len(word) > 4:
        out.append(word[:-2])
    if word.endswith("s") and not word.endswith("ss") and len(word) > 3:
        out.append(word[:-1])
    for end in ("ing", "ed"):
        if word.endswith(end) and len(word) > len(end) + 2:
            stem = word[: -len(end)]
            out += [stem, stem + "e"]
            if len(stem) > 2 and stem[-1] == stem[-2] and stem[-1] not in "aeiou":
                out.append(stem[:-1])          # running → run、cutting → cut
    if word.endswith("ed") and len(word) > 4:
        out.append(word[:-1])                   # loved → love
    return out


def plural_base(word):
    """複数形（-ies・-es・-s）の原形。辞書にない語を造語するとき、複数形のまま見出しにしないために使う。確実な形だけ"""
    if word.endswith("ies") and len(word) > 4:
        return word[:-3] + "y"
    if re.search(r"(ches|shes|sses|xes|zes)$", word):
        return word[:-2]
    if word.endswith("s") and not word.endswith(("ss", "us", "is")) and len(word) > 3:
        return word[:-1]
    return None


def propose(items, taken, verbs, pos_of, english_to_word):
    """items: [(語, 品詞, 回数, 例文)]。仮の形の行を返す。
    形は、語・品詞・辞書だけで決まる（他の語の提案には左右されない）。提案どうしで同形になったときは、注意を付ける"""
    out = []
    for word, pos, count, example in items:
        row = {"word": word, "pos": pos, "form": "-", "status": "", "note": "", "count": count, "example": example}
        out.append(row)
        if word in STOPWORDS:
            row.update(status="対象外（機能語・数詞。M1ko が決めてから Claude が入れる。WORKFLOW §2）")
            continue
        found = english_to_word.get((word, pos))
        if found:
            row.update(form=found, status="既存")
            continue
        # 語形変化を戻して探す。-ing・-ed は動詞の語形なので、品詞が違っても動詞を探す
        poses = [pos] + (["verb"] if re.search(r"(ing|ed)$", word) and pos != "verb" else [])
        hit = next(((b, q) for b in base_forms(word) for q in poses if (b, q) in english_to_word), None)
        if hit:
            row.update(form=english_to_word[hit], status=f"既存（{hit[0]} の語形変化）")
            continue
        lemma = word
        pb = plural_base(word)
        if pb and pos == "noun":
            lemma = pb
            row["note"] = f"複数形。原形 {pb} で造語"
            found = english_to_word.get((pb, pos))
            if found:
                row.update(form=found, status=f"既存（{pb} の複数形）", note="")
                continue
        elif re.search(r"(ing|ed)$", word):
            row["note"] = "語形変化かもしれない（原形を確かめる）"
        # 同じ英語の別品詞の語があれば、語幹を共有する（coin_words.py と同じ）
        base_word = None
        if pos == "adv" and lemma.endswith("ly"):
            b = {"easi": "easy"}.get(lemma[:-2], lemma[:-2])
            base_word = english_to_word.get((b, "adj"))
        if base_word is None:
            for other in ("adj", "noun", "verb", "adv"):
                if other != pos and (lemma, other) in english_to_word:
                    base_word = english_to_word[(lemma, other)]
                    row["note"] = (row["note"] + "；" if row["note"] else "") + f"同じ英語の別品詞の既存語 {base_word}（{other}）の語幹を共有"
                    break
        form = coin_words.coin(lemma, pos, taken, verbs, base_word, pos_of.get(base_word))
        if not form:
            row.update(status="造語できない")
            continue
        problems = check_word(form, pos)
        row.update(form=form, status="OK" if not problems else "要確認: " + "、".join(problems))
    # 提案どうしの同形
    seen = {}
    for row in out:
        if row["status"] == "OK" or row["status"].startswith("要確認"):
            seen.setdefault(row["form"], []).append(row["word"])
    for row in out:
        same = [w for w in seen.get(row["form"], []) if w != row["word"]]
        if same and not row["status"].startswith("既存"):
            row["status"] += f"（同形: {'、'.join(same)}）"
    return out


def items_from_sentences(path):
    rows = coverage_check.run(path)
    counts, examples = coverage_check.unknown_counts(rows)
    items = []
    for u, n in counts.most_common():
        w = u.lower()
        if re.fullmatch(r"[a-z]{3,}", w) and w not in STOPWORDS:
            pos = default_pos(w)
            items.append((w, pos, n, examples[u]))
    return items


def render(results):
    lines = ["| 英語 | 品詞（仮） | 仮の Logi の形 | 検査 | 注意 | 回数 | 例文 |", "|---|---|---|---|---|---|---|"]
    for r in results:
        form = f"`{r['form']}`" + ("（既存の語）" if r["status"].startswith("既存") else "")
        lines.append(f"| {r['word']} | {r['pos']} | {form} | {r['status']} | {r['note'] or '-'} | {r['count'] or '-'} | {r['example'] or '-'} |")
    lines += ["", "仮の形です（何も保存していません）。品詞は語の意味で確かめ、辞書に入れるときは WORKFLOW §2 の手順を通してください。"]
    return "\n".join(lines)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("words", nargs="*", help="英語の語（語:品詞）")
    parser.add_argument("--from-sentences", metavar="FILE", help="1行に1文のテキストファイル。未登録の英語の語を拾う")
    args = parser.parse_args(argv)
    if not args.words and not args.from_sentences:
        parser.error("語か --from-sentences を指定してください")
    items = []
    try:
        for a in args.words:
            w, p = parse_word(a)
            items.append((w, p, 0, ""))
    except ValueError as e:
        print(e, file=sys.stderr)
        return 1
    if args.from_sentences:
        items += items_from_sentences(args.from_sentences)
    taken, verbs, pos_of, english_to_word = load_state()
    print(render(propose(items, taken, verbs, pos_of, english_to_word)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
