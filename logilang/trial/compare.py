"""同じ例題を、条件を式で書いた形と文で書いた形の両方で比べる。

  python -m logilang.trial.compare          # 例ごとの表と、言えない条件の一覧

文の形は、式の形から機械で作る（sentence.write）。人が書き分けると、条件そのものがずれて比べられないため。
"""

import re
from pathlib import Path

from .. import keywords
from ..parser import TOKEN
from . import parser, sentence

EXAMPLES = Path(__file__).resolve().parent.parent / "examples"


def samples():
    """比べる例題（正しい例と、間違えた例）。配列の例は除く（文の文法に、配列の言い方がない）。"""
    return [p for p in sorted([*EXAMPLES.glob("ok/*.logi"), *EXAMPLES.glob("stop/*.logi")])
            if keywords.load()["seq"] + "<" not in p.read_text(encoding="utf-8")]


def to_sentences(source, table=None):
    """条件を文に直したソースと、文にできなかった条件の一覧 [(条件, 理由)]。できない条件は、式のまま残す。"""
    conditions = parser.parse(source, table or keywords.load()).conditions
    lines, failed = source.splitlines(keepends=True), []
    for c in sorted(conditions, key=lambda c: (c.end.line, c.end.col), reverse=True):
        i = c.pos.line - 1
        word = re.match(r"\w+", lines[i][c.pos.col - 1:]).group()
        start = c.pos.col - 1 + len(word)
        end = c.end.col - 1
        try:
            text = sentence.write(c.expr)
        except sentence.NotSayable as e:
            failed.insert(0, (c.text, str(e)))
            continue
        rest = lines[i][end:]
        if c.kind == "assert":
            rest = rest.replace(";", "", 1)
        lines[i] = lines[i][:start] + ": " + text + "." + rest
    return "".join(lines), failed


def size(conditions):
    """条件の (数, 字句の数, 文字の数)。"""
    texts = [c.text for c in conditions]
    words = sum(1 for t in texts for m in TOKEN.finditer(t) if m.lastgroup != "space")
    return len(texts), words, sum(len(t.replace(" ", "")) for t in texts)


def main():
    total, failed = [0] * 6, []
    print("例 | 条件の数 | 字句（式 → 文）| 文字（式 → 文）| 文にできない条件")
    for path in samples():
        source = path.read_text(encoding="utf-8")
        spoken, bad = to_sentences(source)
        a, b = (size(parser.parse(x).conditions) for x in (source, spoken))
        total = [x + y for x, y in zip(total, (*a, *b))]
        failed += [(path.stem, *f) for f in bad]
        print(f"{path.parent.name}/{path.stem} | {a[0]} | {a[1]} → {b[1]} | {a[2]} → {b[2]} | {len(bad)}")
    print(f"合計 | {total[0]} | {total[1]} → {total[4]}（{total[4] / total[1]:.2f}倍）| "
          f"{total[2]} → {total[5]}（{total[5] / total[2]:.2f}倍）| {len(failed)}")
    for name, text, reason in failed:
        print(f"文にできない: {name}: {text} … {reason}")


if __name__ == "__main__":
    main()
