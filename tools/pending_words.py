"""辞書にない英語の語に、仮の Logi の形をつけて、一覧にする（提案026。--save のときだけ保存する）。

`tools/coin_words.py` と同じ規則（音訳 → 語尾 → 既存語と編集距離2以上）で、仮の形を出す。LLM は使わない。
辞書（`final.csv`）・`glossary_en.csv`・追加リストは、読むだけで、書き換えない。
形は、「語・品詞・辞書の今の状態」だけで決まる（一緒に渡した他の語では変わらない。辞書が変わると、衝突を避けるために、形が変わる）。
提案どうしで同じ形になったときは、形を変えず、「同形」と注意を出す。

使い方:
  python tools/pending_words.py walrus lantern:noun hurry:verb   # 語（:品詞 を省くと、語尾が -ly なら adv、それ以外は noun）
  python tools/pending_words.py --from-sentences sentences.txt   # 文の一覧の、未登録の英語の語（多い順）に仮の形をつける
  python tools/pending_words.py walrus:noun --save "確認: 近い既存語なし。例文…"   # 仮の語を dictionary/pending_words.csv に保存する（段階1）
  python tools/pending_words.py --model M.gguf --ja 浴びる "カーテンを開けて朝日を浴びる。"   # 日本語の語から（段階3。PLaMo 3 Translate を手元で動かす）

保存した語（段階1）:
  - 次からは、保存した形をそのまま返す（辞書が変わっても、形は変わらない）。ほかの語は、その形を避けて造語する。辞書に登録するときも、coin_words.py が同じ形を使う。
  - 保存できるのは、検査が OK で、品詞を指定した、新しく造語した語だけ。--save には、WORKFLOW §2 手順1（近い既存語と、使い分けの例文）で確かめたことを書く。取り消すときは、行を消して build_web.py を走らせる。
日本語の語から（段階3）:
  - 出た英語が辞書にあれば、新しい語にせず「その語の日本語に足す案」を出す。モデルの英語は、測定で約3割が辞書の英語と違い、別の語に当たることもあった（提案026 §4）。案は、必ず人が意味を確かめる。
  - モデルの生の出力は、リポジトリに入れない（提案026 §6）。

出力の見方:
  - 「品詞」は仮（語に :品詞 を付けないとき、または --from-sentences のとき）。語の意味で決まるので、必ず確かめる。品詞を推定したときは、どの品詞でも既存の語を先に探し、あれば「品詞は要確認」と出す。形容詞・動詞も、既定では noun になる。
  - 語形変化（複数形・-ing・-ed）は、確実な規則だけ戻して、既存の語を探す。-ing は、既存の動詞があれば、動名詞（動詞 + na）の形を示す（docs/grammar.md §3）。戻せなかった語形変化は、別の新語として出る（原形を手で確かめる）。
  - 「検査」は validate.py と同じ検査の結果。OK 以外は、そのまま使えない。
  - 辞書にすでにある語（英語の見出し・別名）は、品詞が合うものだけ、新しい語にせず既存の語を示す。機能語（代名詞・前置詞・接続詞・疑問詞）としてだけ辞書にある英語は、品詞を指定されても造語しない。派生の副詞の形が、辞書の別の語と同形のときは、「派生」と出さず、同形の語を示す。同じ英語の別品詞の語があるときは、その語幹を共有して造語する（coin_words.py と同じ）。
  - 辞書に入れるには、`docs/WORKFLOW.md` §2 の手順（`overlap_check.py` など）を通す。この道具の出力は、その代わりにならない。
"""

import argparse
import csv
import datetime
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
which whose whom whether twenty thirty forty fifty sixty seventy eighty ninety hundred thousand million first second third fourth fifth sixth seventh eighth ninth tenth""".split())
# 数詞・順序数は docs/grammar.md §5 と translator.js の扱い。機能語は M1ko が決めてから足す決まり（WORKFLOW §2）なので、造語の対象にしない
CONTENT_POS = ("noun", "verb", "adj", "adv")
ADJ_SUFFIXES = ("ful", "ous", "less")      # -ive・-ish・-able などは名詞が多いので、形容詞と推定しない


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
    english_to_word は (英語, 品詞) → 語。coin_words.py の main と同じ作り（同じ組の最初の語）。
    ただし、glossary_en.csv の行は、辞書（final.csv）の順に並べ直してから読む。翻訳機の web/pending.js は
    lexicon.js（final.csv の順）しか持たないので、同じ順にして、同じ結果になるようにする（tests/test_web_pending.py）"""
    _, rows = coin_words.load_dictionary()
    taken = {r["regenerated"] for r in rows}
    verbs = {r["regenerated"] for r in rows if r["pos"] == "verb"}
    pos_of = {r["regenerated"]: r["pos"] for r in rows}
    order = {r["regenerated"]: i for i, r in enumerate(rows)}
    english_to_word = {}
    with GLOSSARY.open(newline="", encoding="utf-8") as f:
        gloss = [g for g in csv.reader(f) if len(g) >= 2 and g[0] in order]
    for g in sorted(gloss, key=lambda g: order[g[0]]):
        for e in g[1].split("|"):
            english_to_word.setdefault((e.strip().lower(), pos_of.get(g[0])), g[0])
    # 保存した仮の語の形も避ける
    saved = coin_words.load_pending(english_to_word)
    taken |= set(saved.values())
    verbs |= {form for (_, pos), form in saved.items() if pos == "verb"}
    return taken, verbs, pos_of, english_to_word


def load_meanings():
    """語 → 日本語の意味（辞書の今の状態）。同形の注意に添える"""
    _, rows = coin_words.load_dictionary()
    return {r["regenerated"]: r["meaning_ja"] for r in rows}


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


def propose(items, taken, verbs, pos_of, english_to_word, meanings=None, saved=None):
    """items: [(語, 品詞, 回数, 例文)] または [(語, 品詞, 回数, 例文, 品詞は推定か)]。仮の形の行を返す。
    形は、語・品詞・辞書だけで決まる（他の語の提案には左右されない）。提案どうしで同形になったときは、注意を付ける"""
    out = []
    meanings = meanings or {}
    saved = coin_words.load_pending(english_to_word) if saved is None else saved
    # 英語 → [(品詞, 語)]（機能語の品詞も含む）
    index = {}
    for (e, q), w in english_to_word.items():
        if q:
            index.setdefault(e, []).append((q, w))
    for item in items:
        word, pos, count, example = item[:4]
        estimated = bool(item[4]) if len(item) > 4 else False
        row = {"word": word, "pos": pos, "form": "-", "status": "", "note": "", "count": count, "example": example}
        out.append(row)
        found = english_to_word.get((word, pos))
        if found:
            row.update(form=found, status="既存")
            continue
        # 辞書に、機能語（代名詞・前置詞・接続詞・疑問詞など）としてだけある英語は、品詞を指定されても造語しない
        known = index.get(word, [])
        if known and all(q not in CONTENT_POS for q, _ in known):
            row.update(form=known[0][1], status="既存（機能語: " + "、".join(f"{q}={w}" for q, w in known) + "。機能語は M1ko が決めてから Claude が入れる）")
            continue
        # -ly を副詞と推定するのは、元の形容詞が辞書にあるときだけ（jelly は名詞）
        if estimated and pos == "adv" and not coin_words.adj_base_of_ly(word, english_to_word):
            pos = row["pos"] = "noun"
        # 語形変化を戻して探す。-ing・-ed は動詞の語形なので、品詞が違っても、動詞を先に探す
        verb_first = bool(re.search(r"(ing|ed)$", word))
        poses = (["verb"] if verb_first else []) + [pos]
        hit = next(((b, q) for b in base_forms(word) for q in poses if (b, q) in english_to_word), None)
        if hit:
            base, q = hit
            vform = english_to_word[hit]
            if q == "verb" and word.endswith("ing"):
                row.update(form=vform + "na", status=f"既存（{base} の動名詞 = 動詞 + na）")
            else:
                row.update(form=vform, status=f"既存（{base} の語形変化）")
            continue
        # 品詞を推定したときは、どの品詞でも、既存の語を先に探す（既存の名詞を、新しい形容詞にしない）
        if estimated:
            others = known
            if others:
                row.update(form=others[0][1], status="既存（品詞は要確認: " + "、".join(f"{q}={w}" for q, w in others) + "）")
                continue
        # 機能語・数詞は造語しない（既存の語の照合のあとに判定する。second のように、既存の語があるものがあるため）
        if word in STOPWORDS:
            row.update(status="対象外（機能語・数詞。M1ko が決めてから Claude が入れる。WORKFLOW §2）")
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
        # 保存した仮の語は、その形を返す（再計算しない）。品詞を推定したときは、保存した品詞を使う
        spos = next((q for q in ([pos] + (list(POS_NAMES) if estimated else [])) if (lemma, q) in saved), None)
        if spos:
            row.update(pos=spos, form=saved[(lemma, spos)], status="OK", note="保存済みの仮の語")
            continue
        # -ly 副詞で、元の形容詞が辞書にあれば、派生の副詞（-e → -i）。辞書には登録しない（grammar.md §3）
        base_word = None
        if pos == "adv":
            base_word = coin_words.adj_base_of_ly(lemma, english_to_word)
            if base_word and base_word.endswith("e"):
                derived = base_word[:-1] + "i"
                if derived in taken:
                    same = f"{derived}（{pos_of.get(derived, '?')}: {meanings.get(derived, '意味は未取得')}）"
                    row.update(form="-", status=f"派生の形 {derived} が、辞書の語 {same} と同形。意味が同じか確かめる。違うときは、派生せず、別の形の副詞を新語として足す（docs/grammar.md §3）")
                else:
                    row.update(form=derived, status=f"派生の副詞（辞書に登録しない。{base_word} の -e → -i）")
                continue
        # 同じ英語の別品詞の語があれば、語幹を共有する（coin_words.py と同じ）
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
        if same and not row["status"].startswith(("既存", "派生")):
            row["status"] += f"（同形: {'、'.join(same)}）"
    return out


def items_from_sentences(path):
    rows = coverage_check.run(path)
    counts, examples = coverage_check.unknown_counts(rows)
    items = []
    for u, n in counts.most_common():
        w = u.lower()
        if re.fullmatch(r"[a-z]{3,}", w):
            pos = default_pos(w)
            items.append((w, pos, n, examples[u], True))
    return items


def save(results, check, path=None, today=None):
    """造語した結果を pending_words.csv に足す。保存できない行があれば、何も書かずに ValueError"""
    path = path or coin_words.PENDING
    if not check.strip():
        raise ValueError("--save には、近い既存語と使い分けを確かめた結果を書いてください（WORKFLOW §2 手順1）")
    bad = [f"{r['word']}（{r['status']}{'・' + r['note'] if r['note'] else ''}）" for r in results if r["status"] != "OK" or r["note"].startswith(("保存済み", "複数形", "語形変化"))]
    if bad:
        raise ValueError("保存できない語があります: " + "、".join(bad))
    date = today or datetime.date.today().isoformat()
    with path.open("a", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=coin_words.PENDING_FIELDS, lineterminator="\n")
        if f.tell() == 0:
            w.writeheader()
        for r in results:
            w.writerow({"english": r["word"], "pos": r["pos"], "form": r["form"], "method": "coin_words", "model": "", "date": date, "check": check.strip()})


def guess_pos_ja(ja):
    """日本語の見出しの形から品詞を推定する（人が確かめる）"""
    if ja.endswith("する") or ja[-1] in "うくぐすつぬぶむる":
        return "verb"
    return "adj" if len(ja) > 1 and ja[-1] in "いな" else "noun"


def suggest_from_ja(ja, answer, state, meanings):
    """段b: モデルの英語 answer を辞書で引く。あれば既存語に足す案、なければ仮の形"""
    from measure_stage_a import forms
    taken, verbs, pos_of, e2w = state
    pos = guess_pos_ja(ja)
    fs = forms(answer)
    hit = next(((f, q, e2w[(f, q)]) for q in [pos] + [p for p in POS_NAMES if p != pos] for f in fs if (f, q) in e2w), None)
    if hit:
        return f"{ja} → {hit[0]}: 既存の語 `{hit[2]}`（{meanings.get(hit[2], '?')}、{hit[1]}）に「{ja}」を足す案。意味が同じか確かめる"
    if not re.fullmatch("[a-z]{2,}", fs[0]):
        return f"{ja} → {fs[0] or '（出力なし）'}: 英語が1語でないので、造語しない。既存の語の組み合わせで言えるか確かめる"
    row = propose([(fs[0], pos, 0, "")], taken, verbs, pos_of, e2w, meanings)[0]
    return f"{ja} → {fs[0]}（{pos}・推定）: 仮の形 `{row['form']}`（{row['status']}{'。' + row['note'] if row['note'] else ''}）"


def render(results, saved=False):
    lines = ["| 英語 | 品詞（仮） | 仮の Logi の形 | 検査 | 注意 | 回数 | 例文 |", "|---|---|---|---|---|---|---|"]
    for r in results:
        form = f"`{r['form']}`" if r["form"] != "-" else "-"
        if r["form"] != "-":
            form += "（既存の語）" if r["status"].startswith("既存") else "（派生）" if r["status"].startswith("派生") else ""
        lines.append(f"| {r['word']} | {r['pos']} | {form} | {r['status']} | {r['note'] or '-'} | {r['count'] or '-'} | {r['example'] or '-'} |")
    lines += ["", ("仮の形です（dictionary/pending_words.csv に保存しました）。" if saved else "仮の形です（何も保存していません）。") + "品詞は語の意味で確かめ、辞書に入れるときは WORKFLOW §2 の手順を通してください。"]
    return "\n".join(lines)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("words", nargs="*", help="英語の語（語:品詞）")
    parser.add_argument("--from-sentences", metavar="FILE", help="1行に1文のテキストファイル。未登録の英語の語を拾う")
    parser.add_argument("--save", metavar="確認", help="仮の語を dictionary/pending_words.csv に保存する。確かめたことを書く")
    parser.add_argument("--ja", nargs="+", metavar=("語", "文"), help="日本語の語（と、その語が出てきた文）から、英語の見出し語を出して引く。--model が要る")
    parser.add_argument("--model", help="PLaMo 3 Translate の GGUF ファイル（llama-cpp-python が要る）")
    args = parser.parse_args(argv)
    if args.ja:
        if not args.model or len(args.ja) > 2:
            parser.error("--ja は「語」か「語 文」で、--model も指定してください")
        from measure_stage_a import answer_all
        item = {"ja": args.ja[0], "context": args.ja[1] if len(args.ja) > 1 else ""}
        answer_all([item], args.model)
        print(suggest_from_ja(args.ja[0], item["answer"], load_state(), load_meanings()))
        return 0
    if not args.words and not args.from_sentences:
        parser.error("語か --from-sentences を指定してください")
    items = []
    try:
        for a in args.words:
            w, p = parse_word(a)
            items.append((w, p, 0, "", ":" not in a))
    except ValueError as e:
        print(e, file=sys.stderr)
        return 1
    if args.save is not None and (args.from_sentences or any(i[4] for i in items)):
        print("--save は、品詞を付けた語（walrus:noun）だけに使えます", file=sys.stderr)
        return 1
    if args.from_sentences:
        items += items_from_sentences(args.from_sentences)
    taken, verbs, pos_of, english_to_word = load_state()
    results = propose(items, taken, verbs, pos_of, english_to_word, load_meanings())
    if args.save is not None:
        try:
            save(results, args.save)
        except ValueError as e:
            print(e, file=sys.stderr)
            return 1
        print(f"{len(results)}語を保存しました。python tools/build_web.py で、翻訳機にも反映してください\n")
    omitted = 0
    if args.from_sentences:
        # 文から拾った語のうち、機能語・数詞（対象外、または機能語として既存）は、一覧に出さない（数だけ書く）
        keep = [r for r in results if not (r["count"] and (r["status"].startswith("対象外") or r["status"].startswith("既存（機能語")))]
        omitted = len(results) - len(keep)
        results = keep
    print(render(results, args.save is not None))
    if omitted:
        print(f"\n機能語・数詞として省いた語: {omitted} 語（既存の機能語、または M1ko が決めてから Claude が入れる語）。")
    return 0


if __name__ == "__main__":
    sys.exit(main())
