"""提案026 段階3 の段a（日本語 → 英語の見出し語）を測る。決まりは docs/proposals/026 §4「測る前に固定した値」。

  python tools/measure_stage_a.py --items                       # 出題だけを作って数える（モデルは要らない）
  python tools/measure_stage_a.py --model M.gguf --raw 外.json  # 測る（llama-cpp-python が要る）

モデルの生の出力はリポジトリに入れない（§6）。--raw には、リポジトリの外のパスを渡す。
"""

import argparse
import csv
import json
import math
import random
import re
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
from pending_words import base_forms  # noqa: E402

SEED = 20261226
N_A = 100                                                       # 文つき
N_B = {"noun": 120, "verb": 48, "adj": 24, "adv": 8}            # 語だけ（計200）
PASS_LINE = 0.50                                                # (a)・(b) の両方で、これ以上なら合格
KANJI, KATA = "一-龥々", "ァ-ヴー"


def read(path):
    with (ROOT / path).open(encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


def variants(meaning):
    """meaning_ja の言い方を分ける（「登る/よじ登る」→ 2つ。かっこ書きは落とす）"""
    return [x.strip() for x in re.split(r"[/／、]", re.sub(r"[（(].*?[）)]", "", meaning)) if x.strip()]


def stem(ja, pos):
    if pos == "verb":
        return ja[:-2] if ja.endswith("する") else ja[:-1]
    if pos == "adj" and ja[-1] in "いなの":
        return ja[:-1]
    return ja


def find_sentence(s, sentences):
    """語が、別の語の一部でない形で出る最初の文（電気剃刀 の 刀 などは使わない）"""
    if len(s) < 2 and not re.match(f"[{KANJI}]", s):
        return None
    left = f"(?<![{KANJI}])" if re.match(f"[{KANJI}]", s) else f"(?<![{KATA}])" if re.match(f"[{KATA}]", s) else None
    right = f"(?![{KANJI}])" if re.search(f"[{KANJI}]$", s) else f"(?![{KATA}])" if re.search(f"[{KATA}]$", s) else ""
    if left is None:                                            # ひらがなで始まる語は、切れ目が分からないので使わない
        return None
    return next((x for x in sentences if re.search(left + re.escape(s) + right, x)), None)


def make_items():
    rows = [r for r in read("dictionary/final.csv") if r["status"] == "active" and r["pos"] in N_B]
    gloss = {g["word"]: g["en"].split("|") for g in read("dictionary/glossary_en.csv")}
    accept = {}
    for r in rows:
        for v in variants(r["meaning_ja"]):
            accept.setdefault(v, set()).update(e.lower() for e in gloss.get(r["regenerated"], []) + [r["original"]] if e)
    text = (ROOT / "dictionary/sources/sentences_daily_life.txt").read_text(encoding="utf-8")
    sentences = [x.strip() for x in text.splitlines() if re.search("[ぁ-ん]", x) and not x.startswith("#")]
    sentences += [r["ja"] for r in read("corpus/examples.csv")]
    rng = random.Random(SEED)
    pool = []
    for r in rows:
        ja = variants(r["meaning_ja"])[0]
        s = find_sentence(stem(ja, r["pos"]), sentences)
        if s:
            pool.append({"set": "a", "ja": ja, "pos": r["pos"], "context": s, "accept": sorted(accept[ja])})
    items = rng.sample(pool, min(N_A, len(pool)))
    for pos, n in N_B.items():
        for r in rng.sample([r for r in rows if r["pos"] == pos], n):
            vs = variants(r["meaning_ja"])
            items.append({"set": "b", "ja": vs[0], "pos": pos, "context": "意味: " + "、".join(vs) if len(vs) > 1 else "",
                          "accept": sorted(accept[vs[0]])})
    for r in read("corpus/stage_a_unknown.csv"):
        items.append({"set": "c", "ja": r["ja"], "pos": "", "context": r["sentence"], "accept": r["accept"].split("|")})
    return items, len(pool)


def forms(answer):
    """出力を見出し語の形にそろえた候補（小文字、句読点・冠詞・to・be を落とす、語形変化を戻す）"""
    a = re.sub(r"\s+", " ", re.sub(r"[.,!?;:\"“”()]", " ", answer.lower().replace("’", "'"))).strip()
    a = re.sub(r"^(?:to be|to|be|a|an|the) ", "", a)
    return [a] + (base_forms(a) if re.fullmatch("[a-z]+", a) else [])


def correct(answer, accept):
    return any(f in accept for f in forms(answer))


def wilson(k, n, z=1.96):
    p, d = k / n, 1 + z * z / n
    c, h = p + z * z / (2 * n), z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n))
    return (c - h) / d, (c + h) / d


def prompt(item):
    context = f"<|plamo:tag|>context<|plamo:msg|>{item['context']}" if item["context"] else ""
    return ("<|plamo:tag|>dataset<|plamo:msg|>translation" + context + f"<|plamo:tag|>input<|plamo:msg|>{item['ja']}"
            "<|plamo:tag|>output<|plamo:key|>lang<|plamo:val|>en<|plamo:msg|>")


def answer_all(items, model):
    from llama_cpp import Llama
    llm = Llama(model_path=model, n_ctx=1024, n_threads=4, seed=SEED, verbose=False)
    for item in items:
        out = llm.create_completion(prompt(item), max_tokens=32, temperature=0, stop=["<|plamo:tag|>", "<|plamo:bos|>"])
        item["answer"] = out["choices"][0]["text"].strip()


def report(items):
    known = {e.lower() for g in read("dictionary/glossary_en.csv") for e in g["en"].split("|")}
    lines, rates = [], {}
    for name in "abc":
        group = [i for i in items if i["set"] == name]
        ok = sum(correct(i["answer"], i["accept"]) for i in group)
        wrong_known = sum(any(f in known for f in forms(i["answer"])) for i in group if not correct(i["answer"], i["accept"]))
        lo, hi = wilson(ok, len(group))
        rates[name] = ok / len(group)
        lines.append(f"({name}) {ok}/{len(group)} = {ok / len(group):.1%}（95%区間 {lo:.1%}〜{hi:.1%}）、"
                     f"不正解のうち辞書の別の語に当たる英語 {wrong_known}")
    lines.append("判定: " + ("合格" if min(rates["a"], rates["b"]) >= PASS_LINE else "不合格") + f"（(a)・(b) とも {PASS_LINE:.0%} 以上で合格。(c) は参考）")
    return "\n".join(lines)


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--items", action="store_true")
    ap.add_argument("--model")
    ap.add_argument("--raw")
    args = ap.parse_args()
    items, pool = make_items()
    print(f"(a) の候補 {pool} 語。出題 {dict(Counter(i['set'] for i in items))}", file=sys.stderr)
    if not args.model:
        return 0
    if not args.raw or ROOT in Path(args.raw).resolve().parents:
        ap.error("--raw に、リポジトリの外のパスを指定してください")
    answer_all(items, args.model)
    Path(args.raw).write_text(json.dumps(items, ensure_ascii=False, indent=1), encoding="utf-8")
    print(report(items))
    return 0


if __name__ == "__main__":
    sys.exit(main())
