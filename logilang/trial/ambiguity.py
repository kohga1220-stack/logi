"""文が何通りに読めるかを、構文解析で数える。

  python -m logilang.trial.ambiguity

1. 例題の条件を文にしたもの（compare.to_sentences）を、結びつきの順番を決める前と後の文法で数える。
2. 話し言葉の側（関係節・名詞の並び）で、規則を足すと何通りになるかを数える。文法書の規則のうち、ここで要る部分だけを
   表にした小さな文法なので、Logi の文法の全体を調べたものではない。
3. corpus/examples.csv で、規則を変えると直す文がいくつあるかを数える。
"""

import csv
import re
from pathlib import Path

from . import compare, parser, sentence

HERE = Path(__file__).resolve().parent
CORPUS = HERE.parent.parent / "corpus" / "examples.csv"
tree = lambda *parts: parts      # noqa: E731

# 名詞句（関係節 ta、並列 e・o、名詞の並び）と、動詞のあとの前置詞句。END は、関係節の終わりの印
BASE = [
    ("TEXT", ["NP", "VP"], tree), ("VP", ["m", "VP"], tree), ("VP", ["V"], tree),
    ("V", ["v"], tree), ("V", ["v", "NP"], tree), ("V", ["V", "PP"], tree), ("PP", ["p", "NP"], tree), ("NP", ["n"], tree),
]
LOOSE = BASE + [      # 結びつきを決めない（いまの文法書）
    ("NP", ["NP", "ta", "NP", "VP"], tree), ("NP", ["NP", "e", "NP"], tree), ("NP", ["NP", "o", "NP"], tree),
    ("NP", ["NP", "NP"], tree),
]
# 決める案: 関係節は文の終わりまで続き、途中で終えるときだけ印 END を置く。e は o より強く、並びは左から結ぶ
STRICT = [
    ("TEXT", ["CLOSED", "VP"], tree), ("TEXT", ["CLOSED", "OPENVP"], tree),
    ("VP", ["m", "VP"], tree), ("VP", ["V"], tree), ("OPENVP", ["m", "OPENVP"], tree), ("OPENVP", ["OPENV"], tree),
    ("V", ["v"], tree), ("V", ["v", "CLOSED"], tree), ("V", ["V", "p", "CLOSED"], tree),
    ("OPENV", ["v", "OPEN"], tree), ("OPENV", ["V", "p", "OPEN"], tree),
    ("CLOSED", ["OR"], tree), ("OR", ["OR", "o", "AND"], tree), ("OR", ["AND"], tree),
    ("AND", ["AND", "e", "ROW"], tree), ("AND", ["ROW"], tree), ("ROW", ["ROW", "ATOM"], tree), ("ROW", ["ATOM"], tree),
    ("ATOM", ["n"], tree), ("ATOM", ["n", "ta", "n", "VP", "END"], tree), ("ATOM", ["n", "ta", "n", "OPENVP", "END"], tree),
    ("OPEN", ["n", "ta", "n", "VP"], tree), ("OPEN", ["n", "ta", "n", "OPENVP"], tree),
    ("OPEN", ["OR", "o", "n", "ta", "n", "VP"], tree), ("OPEN", ["AND", "e", "n", "ta", "n", "VP"], tree),
]
KINDS = {"mi": "n", "li": "n", "tu": "n", "mana": "n", "apa": "n", "tuka": "n", "kata": "n", "pata": "n", "titusa": "n",
         "sio": "v", "lano": "v", "kipo": "v", "alo": "v", "pasu": "m", "tote": "p", "ta": "ta", "e": "e", "o": "o", "END": "END"}
SPOKEN = [
    "mi sio mana ta li pasu kipo apa tote mi",          # 例文19
    "mi sio mana ta li pasu kipo apa END tote mi",      # 前置詞句を主節にかけたいとき
    "mi sio mana ta li lano",                           # 例文18
    "tuka e kata o pata alo",
    "mi sio titusa tuka pata",                          # 名詞の並び
]


def spoken_counts():
    for text in SPOKEN:
        tokens = [(KINDS[w], w) for w in text.split()]
        yield text, len(sentence.readings(tokens, LOOSE)), len(sentence.readings(tokens, STRICT))


def contract_counts():
    """例題の条件を文にしたもの。(文, 決める前の読みの数, 決めた後の読みの数)。同じ文は1度だけ。"""
    seen = {}

    class Recorder(parser.TrialParser):
        def sentence(self):
            start = self.i
            node = super().sentence()
            text = " ".join(t.text for t in self.tokens[start:self.i])
            seen.setdefault(text, self.last_sentence)
            return node
    for path in sorted(compare.EXAMPLES.glob("*/*.logi")):
        Recorder(compare.to_sentences(path.read_text(encoding="utf-8"))[0]).program()
    for text, tokens in seen.items():
        yield text, len(sentence.readings(tokens, sentence.UNDECIDED)), len(sentence.readings(tokens, sentence.DECIDED))


def corpus_counts():
    with CORPUS.open(newline="", encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    has = lambda pattern: [r for r in rows if re.search(pattern, r["logi"])]      # noqa: E731
    return {
        "例文の数": len(rows),
        "関係節 ta": [r["id"] for r in has(r"\bta\b")],
        "e と o の両方": [r["id"] for r in has(r"\be\b") if re.search(r"\bo\b", r["logi"])],
        "kani no": [(r["id"], r["ja"]) for r in has(r"\bkani no\b")],
    }


if __name__ == "__main__":
    print("条件の文（決める前 / 決めた後）")
    counts = list(contract_counts())
    print(f"  {len(counts)}文のうち、決める前に2通り以上に読める文: {sum(a > 1 for _, a, _ in counts)}、決めた後: {sum(b > 1 for *_, b in counts)}")
    for text, a, b in counts:
        if a > 1:
            print(f"  {a} / {b}  {text}")
    print("話し言葉の文（決める前 / 決めた後）")
    for text, a, b in spoken_counts():
        print(f"  {a} / {b}  {text}")
    print("例文集")
    for k, v in corpus_counts().items():
        print(f"  {k}: {v}")
