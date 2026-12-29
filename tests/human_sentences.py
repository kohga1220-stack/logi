"""人がプログラムの横に書いた説明文（英語）が、翻訳機と「文章から条件を読むしくみ」をどこまで通るかを数える（手で回す道具）。

  python tests/human_sentences.py 題材.json [例を出す数]

DafnyBench のプログラムで、結果の条件（ensures）と同じ行、またはすぐ上の行に、人が書いた注釈を使う。
注釈にしてあるコード（記号で見分ける）のほかは、選り分けない。段は、①全部の語が訳せた ②条件の文として1通りに読める ③横の条件と同じ意味だと証明できる、の3つ。
③は、②を通った文を並べて、人が見る。
"""

import json
import re
import subprocess
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(Path(__file__).resolve().parent))

import outside                                                      # noqa: E402

from logilang import keywords                                      # noqa: E402
from logilang.errors import LogiError                              # noqa: E402
from logilang.trial.parser import TrialParser                      # noqa: E402

TABLE = keywords.load()
CODE = re.compile(r"::|==|<=|>=|:=|&&|\|\||[\[\]<>]|^(ensures|requires|decreases|invariant|assert)\b")      # 注釈にしてある、ただのコード
NODE = """
const { createTranslator } = require(process.argv[1] + '/web/translator.js');
const t = createTranslator(require(process.argv[1] + '/web/lexicon.js'));
const lines = JSON.parse(require('fs').readFileSync(0, 'utf8'));
console.log(JSON.stringify(lines.map((x) => { const r = t.translate(x, 'en'); return { logi: r.logi, unknown: r.unknown, notes: r.notes }; })));
"""


def collect(path):
    """[(題材の番号, 条件, 説明文)]。注釈にしてあるコードは、文ではないので除く。"""
    out = []
    for x in outside.load(path):
        text = x["ground_truth"].split("\n")
        for i, line in enumerate(text):
            if not re.match(r"\s*ensures\b", line):
                continue
            beside = re.match(r"\s*ensures\b(.*?)//\s*(.+)", line)
            if beside:
                out.append((x["test_ID"], beside[1].strip(), beside[2].strip()))
            elif i and re.match(r"\s*//", text[i - 1]):
                out.append((x["test_ID"], line.strip()[8:], text[i - 1].strip().lstrip("/").strip()))
    return [r for r in out if re.search(r"[A-Za-z]{2}", r[2]) and not CODE.search(r[2])]


def main():
    rows = collect(sys.argv[1])
    done = subprocess.run(["node", "-e", NODE, str(ROOT)], input=json.dumps([r[2] for r in rows]), capture_output=True, text=True, check=True)
    count, read = Counter({"文": 0, "① 全部の語が訳せた": 0, "② 条件の文として読める": 0}), []
    for (n, condition, text), t in zip(rows, json.loads(done.stdout)):
        plain = bool(t["logi"]) and not t["unknown"] and "[" not in t["logi"] and "未対応" not in "".join(t["notes"])
        count["文"] += 1
        count["① 全部の語が訳せた"] += plain
        try:
            p = TrialParser(t["logi"].rstrip(".!? ") + " .", TABLE)
            e = p.sentence() if plain else None
            p.expect(".", "文の終わり")
        except LogiError:
            e = None
        count["② 条件の文として読める"] += e is not None
        if e is not None:
            read.append((n, condition, text, t["logi"]))
    for k, v in count.items():
        print(v, k, sep="\t")
    for r in read:
        print(*r, sep=" | ")
    show = int(sys.argv[2]) if sys.argv[2:] else 0
    for (n, condition, text), t in list(zip(rows, json.loads(done.stdout)))[:show]:
        print(n, text, "→", t["logi"], t["notes"][:2], sep=" | ")


if __name__ == "__main__":
    main()
