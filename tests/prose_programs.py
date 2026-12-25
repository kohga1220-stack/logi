"""tests/prose の題材（手順の中身と文章）から、証明つきのプログラムを書き出せるかを数える（手で回す道具）。

  python tests/prose_programs.py 0 4 [名前…]     # 番号、分ける数。1つに10秒から1分ほど

「わざと間違えてある」と書いた題材は、間違いの文だけが足されないのが正しい。
"""

import sys
import time
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from logilang import keywords                          # noqa: E402
from logilang.trial import complete                    # noqa: E402


def main():
    part, whole, *names = sys.argv[1:]
    table, words, count = keywords.load(), keywords.load_marks(), Counter()
    paths = [p for p in sorted((ROOT / "tests" / "prose").glob("*.logi")) if not names or p.stem in names]
    for path in paths[int(part)::int(whole)]:
        source, start = path.read_text(encoding="utf-8"), time.monotonic()
        prose = path.with_suffix(".txt") if path.with_suffix(".txt").exists() else path.with_name(path.stem.rsplit("_", 1)[0] + ".txt")
        _, spoken, outcome = complete.complete(source, prose.read_text(encoding="utf-8"), table, words)
        left = [x for x in spoken if x.claim != "assumed" and x.status != "proven" and not x.line]
        wrong = [x for x in left if x.why.startswith("間違い")]
        fine = outcome.verdict.ok and (len(left) == len(wrong) == 1 if "わざと間違えてある" in source else not left)
        count["通った" if fine else "通らない"] += 1
        print(f"{path.stem}（{time.monotonic() - start:.0f}秒）: {'通った' if fine else '通らない'}", *[f"{x.text}\n        {x.why}" for x in left], sep="\n    ", flush=True)
    print(dict(count))


if __name__ == "__main__":
    main()
