"""英検3級レベルの語彙を、音訳規則（docs/grammar.md §8）で Logi の語にして辞書へ足す。

入力: dictionary/ の eiken3_additions.csv・core_additions.csv・modern_tech_additions.csv・anti_additions.csv（英語・品詞・日本語の意味・別名）
出力: dictionary/final.csv に行を追加し、dictionary/glossary_en.csv に英語訳を追加する。

語の作り方:
  1. 英語のつづりを Logi の音に変える（b,f,v→p / d,th→t / g,c→k / z,sh,ch,j→s / r→l / h は削除 …）
  2. 子音連続は u で割り、語末子音は品詞語尾（名詞 -a・動詞 -o・形容詞 -e・副詞 -i・前置詞 -te）で閉じる
  3. 語幹は3音節まで（それ以上は先頭3音節）
  4. 既存の語と同形、または1文字違いの語は避け、母音・子音を1つ変えて衝突を避ける
  5. 動詞 + na が別の語と一致する形は避ける
-ly の副詞は、元の形容詞の語尾 -e を -i に変えて作る（pasute→pasuti と同じ型）。

使い方:
  python tools/coin_words.py           # まだ入っていない語を足す
  python tools/coin_words.py --check   # 追加リストの全語が辞書に入っているか確かめる
"""

import csv
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from validate import DEFAULT_DICTIONARY, POS_SUFFIX, check_word

ROOT = Path(__file__).resolve().parent.parent
GLOSSARY = ROOT / "dictionary" / "glossary_en.csv"
# (追加リスト, final.csv の notes に付ける印)。上から順に造語するので、順番を変えない
SOURCES = [
    (ROOT / "dictionary" / "eiken3_additions.csv", "v0.7追加: 英検3級語彙 "),
    (ROOT / "dictionary" / "core_additions.csv", "v0.8追加: 日本語の基本語彙 "),
    (ROOT / "dictionary" / "modern_tech_additions.csv", "v0.9追加: 現代・IT語彙 "),
    # Antigravity が語を足すための専用リスト。tools/ を変えずに追記できるよう、あらかじめ登録してある
    (ROOT / "dictionary" / "anti_additions.csv", "ANTI追加: "),
    # 機能語（指示詞・はい／いいえ など）。Claude が設計して M1ko が決めた語を、word 列の形のまま登録する
    (ROOT / "dictionary" / "function_additions.csv", "v0.10追加: 機能語 "),
    (ROOT / "dictionary" / "interjection_additions.csv", "v0.11追加: 感動詞 "),
    (ROOT / "dictionary" / "connective_additions.csv", "v0.16追加: 接続語 "),
]

PENDING = ROOT / "dictionary" / "pending_words.csv"   # 保存した仮の語（tools/pending_words.py --save。提案026 の段階1）
PENDING_FIELDS = ["english", "pos", "form", "method", "model", "date", "check"]

CONTENT_POS = {"noun", "verb", "adj", "adv"}   # Antigravity が足してよい品詞
ENDING = {"noun": "a", "verb": "o", "adj": "e", "adv": "i", "pronoun": "a", "prep": "te"}
VOWELS = "aeiou"
CONSONANTS = "ptkmnslwj"

# つづり → 音（上から順に適用）
RULES = [
    ("tch", "s"), ("sh", "s"), ("ch", "s"), ("ph", "p"), ("th", "t"), ("ck", "k"), ("ng", "n"),
    ("wh", "w"), ("kn", "n"), ("wr", "l"), ("gh", ""), ("qu", "ku"), ("x", "ks"),
    ("tion", "sun"), ("sion", "sun"), ("ture", "tula"),
    ("ee", "i"), ("ea", "i"), ("ie", "i"), ("oo", "u"), ("ou", "u"), ("ew", "u"), ("ue", "u"),
    ("ai", "e"), ("ay", "e"), ("ei", "e"), ("ey", "e"), ("oa", "o"), ("ow", "o"), ("oe", "o"),
    ("au", "o"), ("aw", "o"), ("oy", "oi"),
]
LETTER = {"b": "p", "f": "p", "v": "p", "d": "t", "g": "k", "c": "k", "q": "k", "z": "s", "j": "s",
          "r": "l", "h": "", "x": "ks"}


def sound(english):
    s = english.lower().replace(" ", "")
    # 語末の黙字 e（子音のあとの e）を落とす
    if len(s) > 3 and s.endswith("e") and s[-2] not in VOWELS:
        s = s[:-1]
    s = re.sub(r"c([eiy])", r"s\1", s)
    for a, b in RULES:
        s = s.replace(a, b)
    out = []
    for i, ch in enumerate(s):
        if ch == "y":
            out.append("j" if i == 0 or (i + 1 < len(s) and s[i + 1] in VOWELS) else "i")
        else:
            out.append(LETTER.get(ch, ch))
    s = "".join(out)
    s = re.sub(r"([^aeiou])\1+", r"\1", s)  # 重子音
    s = "".join(c for c in s if c in VOWELS + CONSONANTS)
    # 子音連続・語中の n/m + 子音 は u で割る
    s = re.sub(r"([ptkmnslwj])(?=[ptkmnslwj])", r"\1u", s)
    return s


def syllables(s):
    return re.findall(r"[ptkmnslwj]?[aeiou]|[ptkmnslwj]$", s)


ALPHABET = VOWELS + CONSONANTS


def neighbors(word):
    """編集距離1の語形（置換・削除・挿入）をすべて返す。"""
    out = set()
    for i in range(len(word) + 1):
        if i < len(word):
            out.add(word[:i] + word[i + 1:])
            for ch in ALPHABET:
                out.add(word[:i] + ch + word[i + 1:])
        for ch in ALPHABET:
            out.add(word[:i] + ch + word[i:])
    out.discard(word)
    return out


def nearest_distance(word, taken):
    """既存の語との編集距離（1か2。2は「2以上」）。"""
    return 1 if neighbors(word) & taken else 2


def build_stem(english, pos):
    syl = syllables(sound(english))
    if pos == "prep":
        stem = "".join(syl[:2])
        if stem and stem[-1] not in VOWELS:
            stem += "u"
        return stem
    limit = 2 if pos == "pronoun" else 3  # 品詞語尾のない語は、語全体で3音節まで
    stem = "".join(syl[:limit])
    if stem and stem[-1] in VOWELS:
        # 語末が母音なら、その母音を品詞語尾に置き換える。1音節の語（cow など）は l を足して2音節にする。
        stem = stem[:-1] if len(syllables(stem)) >= 2 else stem + "l"
    return stem


def variants(stem):
    """stem の母音・子音を1つずつ変えた候補（変更が少ない順）。"""
    seen = {stem}
    yield stem
    for pos in range(len(stem) - 1, -1, -1):
        ch = stem[pos]
        pool = VOWELS if ch in VOWELS else CONSONANTS
        for alt in pool:
            if alt != ch:
                cand = stem[:pos] + alt + stem[pos + 1:]
                if cand not in seen:
                    seen.add(cand)
                    yield cand
    for p1 in range(len(stem) - 1, -1, -1):
        for p2 in range(p1 - 1, -1, -1):
            pool1 = VOWELS if stem[p1] in VOWELS else CONSONANTS
            pool2 = VOWELS if stem[p2] in VOWELS else CONSONANTS
            for a1 in pool1:
                for a2 in pool2:
                    if a1 != stem[p1] and a2 != stem[p2]:
                        cand = list(stem)
                        cand[p1], cand[p2] = a1, a2
                        cand = "".join(cand)
                        if cand not in seen:
                            seen.add(cand)
                            yield cand


def deeper_variants(stem):
    """stem の3か所を変えた候補（variants で足りないときだけ使う）。"""
    seen = {stem}
    n = len(stem)
    for p1 in range(n - 1, -1, -1):
        for p2 in range(p1 - 1, -1, -1):
            for p3 in range(p2 - 1, -1, -1):
                pools = [VOWELS if stem[p] in VOWELS else CONSONANTS for p in (p1, p2, p3)]
                for a1 in pools[0]:
                    for a2 in pools[1]:
                        for a3 in pools[2]:
                            if a1 == stem[p1] or a2 == stem[p2] or a3 == stem[p3]:
                                continue
                            cand = list(stem)
                            cand[p1], cand[p2], cand[p3] = a1, a2, a3
                            cand = "".join(cand)
                            if cand not in seen:
                                seen.add(cand)
                                yield cand


def acceptable(word, pos, taken, verbs):
    if word in taken or re.search(r"([aeiou])\1", word):  # 同じ母音の連続（awaa など）は避ける
        return False
    if check_word(word, pos if pos in ("noun", "verb", "adj", "adv", "prep") else "pronoun"):
        return False
    if pos == "verb" and word + "na" in taken:
        return False
    if word.endswith("na") and word[:-2] in verbs:
        return False
    return True


def adj_base_of_ly(lemma, english_to_word):
    """-ly 副詞（lemma）の元の形容詞の語を返す。なければ None。
    happily → happy、easily → easy、terribly → terrible、gently → gentle、basically → basic（辞書にある形だけ採る）"""
    if not (lemma.endswith("ly") and len(lemma) > 4):
        return None
    stem = lemma[:-2]
    candidates = [stem]
    if stem.endswith("i"):
        candidates.append(stem[:-1] + "y")
    candidates.append(stem + "le")
    if lemma.endswith("ally"):
        candidates.append(lemma[:-4])
    for c in candidates:
        if (c, "adj") in english_to_word:
            return english_to_word[(c, "adj")]
    return None


def coin(english, pos, taken, verbs, base_word=None, base_pos=None):
    """base_word: 同じ語幹を共有する語（同じ英語の別品詞、または -ly 副詞の元の形容詞）。"""
    ending = ENDING[pos]
    if base_word:
        # 語幹を共有し、語尾だけを変える（pasute / pasuti と同じ型）。共有する相手とだけは1文字違いを許し、
        # それ以外の語とは編集距離2以上を保つ。守れないときは、語幹を共有せずに造語する。
        base_ending = ENDING.get(base_pos, base_word[-1])
        if base_word.endswith(base_ending):
            word = base_word[: len(base_word) - len(base_ending)] + ending
            # 母音が連続する形（olaa など）は避ける
            if (not re.search(r"([aeiou])\1", word) and acceptable(word, pos, taken, verbs)
                    and nearest_distance(word, taken - {base_word}) >= 2):
                return word
    stem = build_stem(english, pos)
    best = None
    for cand in variants(stem):
        word = cand + ending
        if not acceptable(word, pos, taken, verbs):
            continue
        dist = nearest_distance(word, taken)
        if dist >= 2:
            return word
        if best is None or dist > best[0]:
            best = (dist, word)
    # 2か所までの変更で編集距離2以上の形が見つからないときは、3か所の変更まで探す（距離1の形を返す前に）
    for cand in deeper_variants(stem):
        word = cand + ending
        if acceptable(word, pos, taken, verbs) and nearest_distance(word, taken) >= 2:
            return word
    return best[1] if best else None


def load_dictionary():
    with DEFAULT_DICTIONARY.open(newline="", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        return reader.fieldnames, list(reader)


def load_additions(path):
    if not path.exists():
        return []
    with path.open(newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def load_pending(english_to_word):
    """保存した仮の語 {(英語, 品詞): 形}。辞書に登録された語（同じ英語・品詞がある）は、もう仮ではないので除く"""
    return {(r["english"], r["pos"]): r["form"] for r in load_additions(PENDING) if (r["english"], r["pos"]) not in english_to_word}


def duplicate_problems(rows, english_to_word):
    """これから追加する行のうち、すでにある語と同じ意味になるものを探す。

    - 同じ英語（別名を含む）・同じ品詞の語がすでにある
    - 追加する行の別名（aliases）が、同じ品詞の別の語の英語と重なっている
    - 同じ日本語の意味・同じ品詞の語（active）がすでにある
    - 追加リストの中で、同じ英語・品詞や同じ日本語の意味・品詞が重なっている
    同じ英語でも品詞が違えば、語幹を共有する組として追加できる（kuka / kuko）。
    """
    done = {(tag, r["notes"][len(tag):]) for _, tag in SOURCES for r in rows if r["notes"].startswith(tag)}
    used_ja = {(r["meaning_ja"], r["pos"]): r["regenerated"] for r in rows if r["status"] == "active"}
    seen_en, seen_ja = {}, {}
    problems = []
    for path, tag in SOURCES:
        for a in load_additions(path):
            if (tag, f"{a['english']} {a['pos']}") in done:
                continue
            label = f"{path.name}: {a['english']} ({a['pos']}, {a['meaning_ja']})"
            en_key = (a["english"].lower(), a["pos"])
            ja_key = (a["meaning_ja"], a["pos"])
            if en_key in english_to_word:
                problems.append(f"{label} → 同じ英語・品詞の語がすでにあります: {english_to_word[en_key]}")
            elif en_key in seen_en:
                problems.append(f"{label} → 追加リストの中で同じ英語・品詞が重なっています: {seen_en[en_key]}")
            elif ja_key in used_ja:
                problems.append(f"{label} → 同じ日本語の意味・品詞の語がすでにあります: {used_ja[ja_key]}")
            elif ja_key in seen_ja:
                problems.append(f"{label} → 追加リストの中で同じ日本語の意味・品詞が重なっています: {seen_ja[ja_key]}")
            for alias in (x.strip().lower() for x in (a.get("aliases") or "").split("|") if x.strip()):
                if (alias, a["pos"]) in english_to_word:
                    problems.append(f"{label} → 別名 {alias} は、同じ品詞の語がすでに持っています: {english_to_word[(alias, a['pos'])]}")
            seen_en.setdefault(en_key, a["english"])
            seen_ja.setdefault(ja_key, a["english"])
    return problems


def fixed_word_problem(word, addition, taken):
    """形を指定された語が、音韻の規則と、編集距離2以上の規則（partner 列の相手は除く）を満たすか。"""
    if word in taken:
        return "すでに辞書にある形です"
    pos = addition["pos"] if addition["pos"] in POS_SUFFIX else "pronoun"   # 語尾の決まりが無い品詞は「母音で終わる」だけ確かめる
    violations = check_word(word, pos)
    if violations:
        return "音韻の規則に反します: " + ", ".join(violations)
    partners = {x.strip() for x in (addition.get("partner") or "").split(",") if x.strip()}
    near = (neighbors(word) & taken) - partners
    if near:
        return "編集距離1の語があります: " + ", ".join(sorted(near)) + "（相手として許すなら partner 列に書く）"
    return None


def main(argv=None):
    argv = sys.argv[1:] if argv is None else argv
    fields, rows = load_dictionary()
    done_keys = {}
    for _, tag in SOURCES:
        for r in rows:
            if r["notes"].startswith(tag):
                done_keys[(tag, r["notes"][len(tag):])] = r["regenerated"]
    if "--check" in argv:
        missing = [
            a["english"] for path, tag in SOURCES for a in load_additions(path)
            if (tag, f"{a['english']} {a['pos']}") not in done_keys
        ]
        if missing:
            print("辞書に入っていない語:", ", ".join(missing), file=sys.stderr)
            return 1
        print("追加リストの語はすべて入っています")
        return 0

    taken = {r["regenerated"] for r in rows}
    verbs = {r["regenerated"] for r in rows if r["pos"] == "verb"}
    pos_of = {r["regenerated"]: r["pos"] for r in rows}
    english_to_word = {}
    with GLOSSARY.open(newline="", encoding="utf-8") as f:
        for g in csv.DictReader(f):
            for e in g["en"].split("|"):
                english_to_word.setdefault((e.lower(), pos_of.get(g["word"])), g["word"])

    pending = load_pending(english_to_word)
    taken |= set(pending.values())   # 保存した仮の語の形は、ほかの語に使わない
    verbs |= {form for (_, pos), form in pending.items() if pos == "verb"}

    problems = duplicate_problems(rows, english_to_word)
    if problems:
        print("すでにある語と重なる行があるため、何も追加しませんでした:", file=sys.stderr)
        for line in problems:
            print("  - " + line, file=sys.stderr)
        print("追加リストから、その行を消してください（同じ意味の語を増やさないため）。", file=sys.stderr)
        return 1

    new_rows, new_gloss = [], []
    for path, tag in SOURCES:
        for a in load_additions(path):
            key = f"{a['english']} {a['pos']}"
            if (tag, key) in done_keys:
                continue
            if path.name == "anti_additions.csv" and a["pos"] not in CONTENT_POS:
                print(f"{a['english']} ({a['pos']}): Antigravity の追加リストには内容語（{', '.join(sorted(CONTENT_POS))}）しか書けません。"
                      "機能語は docs/proposals で M1ko が決めてから、Claude が入れます。", file=sys.stderr)
                return 1
            lemma = a["english"].lower()
            fixed = (a.get("word") or "").strip()
            if fixed:
                # 形を指定された語（機能語）。規則を満たすか確かめて、そのまま使う
                problem = fixed_word_problem(fixed, a, taken)
                if problem:
                    print(f"{a['english']} → {fixed}: {problem}", file=sys.stderr)
                    return 1
                word = fixed
            elif (lemma, a["pos"]) in pending:
                word = pending[(lemma, a["pos"])]   # 仮の語を登録するときは、保存した形のまま
            else:
                base_word = None
                if a["pos"] == "adv" and lemma.endswith("ly"):
                    base_word = adj_base_of_ly(lemma, english_to_word)
                if base_word is None:
                    # 同じ英語の別品詞があれば、その語幹を使う
                    for other in ("adj", "noun", "verb", "adv"):
                        if other != a["pos"] and (lemma, other) in english_to_word:
                            base_word = english_to_word[(lemma, other)]
                            break
                word = coin(a["english"], a["pos"], taken, verbs, base_word, pos_of.get(base_word))
                if word is None:
                    print(f"語を作れませんでした: {a['english']}", file=sys.stderr)
                    return 1
            taken.add(word)
            pos_of[word] = a["pos"]
            if a["pos"] == "verb":
                verbs.add(word)
            english_to_word[(lemma, a["pos"])] = word
            new_rows.append({
                "original": a["english"], "regenerated": word, "pos": a["pos"], "meaning_ja": a["meaning_ja"],
                "violations_before": "OK", "violations_after": "OK", "notes": tag + key, "status": "active", "replaced_by": "",
            })
            en = [a["english"]] + [x for x in a["aliases"].split("|") if x]
            new_gloss.append((word, "|".join(en)))
    if not new_rows:
        print("追加する語はありません")
        return 0
    with DEFAULT_DICTIONARY.open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=fields)
        w.writeheader()
        w.writerows(rows + new_rows)
    text = GLOSSARY.read_text(encoding="utf-8")
    if not text.endswith("\n"):
        text += "\n"
    text += "".join(f"{w},{en}\n" for w, en in new_gloss)
    GLOSSARY.write_text(text, encoding="utf-8")
    print(f"{len(new_rows)}語を追加しました")
    return 0


if __name__ == "__main__":
    sys.exit(main())
