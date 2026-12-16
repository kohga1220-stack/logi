"""辞書にない英語の語に、仮の Logi の形をつけて、一覧にする（提案026の段階0。助言だけ。何も保存しない）。

`tools/coin_words.py` と同じ規則（音訳 → 語尾 → 既存語と編集距離2以上）で、仮の形を出す。LLM は使わない。
辞書（`final.csv`）・`glossary_en.csv`・追加リストは、読むだけで、書き換えない。
形は、辞書の今の状態で決まる（辞書が変わると、衝突を避けるために、形が変わる）。

使い方:
  python tools/pending_words.py walrus lantern:noun hurry:verb   # 語（:品詞 を省くと、語尾が -ly なら adv、それ以外は noun）
  python tools/pending_words.py --from-sentences sentences.txt   # 文の一覧の、未登録の英語の語（多い順）に仮の形をつける

出力の見方:
  - 「品詞」は仮。語の意味で決まるので、必ず確かめる（:verb などで指定し直せる）。形容詞・動詞も、既定では noun になる。
  - 語形変化（複数形・-ing・-ed）は、確実な規則だけ戻して、既存の語を探す。戻せなかった語形変化は、別の新語として出る（原形を手で確かめる）。
  - 「検査」は validate.py と同じ検査の結果。OK 以外は、そのまま使えない。
  - 辞書にすでにある語（英語の見出し・別名）は、新しい語にせず、既存の語を示す。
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
into onto about after before""".split())


def default_pos(word):
    return "adv" if word.endswith("ly") and len(word) > 4 else "noun"


def parse_word(arg):
    word, _, pos = arg.partition(":")
    word = word.strip().lower()
    pos = pos.strip() or default_pos(word)
    if pos not in POS_NAMES:
        raise ValueError(f"品詞は {', '.join(POS_NAMES)} のどれかにしてください: {arg}")
    return word, pos


def load_state():
    _, rows = coin_words.load_dictionary()
    taken = {r["regenerated"] for r in rows}
    verbs = {r["regenerated"] for r in rows if r["pos"] == "verb"}
    english = {}
    with GLOSSARY.open(newline="", encoding="utf-8") as f:
        for g in csv.reader(f):
            if len(g) >= 2:
                for e in g[1].split("|"):
                    english.setdefault(e.strip().lower(), g[0])
    return taken, verbs, english


def base_forms(word):
    """語形変化を戻した候補（複数形 -s・-es、-ing、-ed）。確実な規則だけ。見つからなければ空"""
    out = []
    if word.endswith("ies") and len(word) > 4:
        out.append(word[:-3] + "y")
    if word.endswith("es") and len(word) > 4:
        out.append(word[:-2])
    if word.endswith("s") and not word.endswith("ss") and len(word) > 3:
        out.append(word[:-1])
    if word.endswith("ing") and len(word) > 5:
        out += [word[:-3], word[:-3] + "e"]
    if word.endswith("ed") and len(word) > 4:
        out += [word[:-2], word[:-2] + "e", word[:-1]]
    return out


def propose(items, taken, verbs, english):
    """items: [(語, 品詞, 回数, 例文)]。仮の形の行を返す。提案どうしが衝突しないよう、出した形を taken に足す。"""
    taken = set(taken)
    verbs = set(verbs)
    out = []
    for word, pos, count, example in items:
        if word in english:
            out.append({"word": word, "pos": pos, "form": english[word], "status": "既存", "count": count, "example": example})
            continue
        base = next((b for b in base_forms(word) if b in english), None)
        if base:
            out.append({"word": word, "pos": pos, "form": english[base], "status": f"既存（{base} の語形変化）", "count": count, "example": example})
            continue
        form = coin_words.coin(word, pos, taken, verbs)
        if not form:
            out.append({"word": word, "pos": pos, "form": "-", "status": "造語できない", "count": count, "example": example})
            continue
        problems = check_word(form, pos)
        taken.add(form)
        if pos == "verb":
            verbs.add(form)
        out.append({"word": word, "pos": pos, "form": form, "status": "OK" if not problems else "要確認: " + "、".join(problems),
                    "count": count, "example": example})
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
    lines = ["| 英語 | 品詞（仮） | 仮の Logi の形 | 検査 | 回数 | 例文 |", "|---|---|---|---|---|---|"]
    for r in results:
        form = f"`{r['form']}`" + ("（既存の語）" if r["status"].startswith("既存") else "")
        lines.append(f"| {r['word']} | {r['pos']} | {form} | {r['status']} | {r['count'] or '-'} | {r['example'] or '-'} |")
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
    taken, verbs, english = load_state()
    print(render(propose(items, taken, verbs, english)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
