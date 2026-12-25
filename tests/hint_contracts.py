"""結果の条件を1つずつ消し、言い足りない例と、足す条件の案が出るかを数える（手で回す道具）。

案は、残りの条件と合わせて、消した条件を言い直せているかを Dafny に尋ねる（案・残り ⇒ 消した条件）。
使い方: python tests/hint_contracts.py 0 1 [ファイル…]（番号、分ける数。ファイルを省くと、例題と tests/loops と tests/gaps の全部）
"""

import sys
from collections import Counter
from dataclasses import replace
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from logilang import keywords, missing                 # noqa: E402
from logilang import syntax as s                       # noqa: E402
from logilang.parser import parse                      # noqa: E402
from logilang.trial.speech import Questions             # noqa: E402
from logilang.unparse import unparse                   # noqa: E402

TABLE = keywords.load()


def main():
    part, whole, *files = sys.argv[1:]
    paths = files or [p for d in ("logilang/examples/ok", "tests/loops", "tests/gaps") for p in sorted((ROOT / d).glob("*.logi"))]
    total = Counter()
    for path in [Path(p) for p in paths][int(part)::int(whole)]:
        program, count = parse(path.read_text(encoding="utf-8")), Counter()
        questions, asked = Questions(program, TABLE), []
        for m in [i for i in program.items if isinstance(i, s.Method) and i.results]:
            needs = [c for c in m.clauses if c.kind == "requires"]
            ensures = [c for c in m.clauses if c.kind == "ensures"]
            for gone in ensures:
                rest = [c.expr for c in ensures if c is not gone]
                less = replace(m, clauses=needs + [c for c in ensures if c is not gone])
                example, chosen, left = missing.suggest(replace(program, items=[less if i is m else i for i in program.items]), less, rest)
                count["消した"] += 1
                if not example:
                    count["消しても結果は決まる（例なし）"] += 1
                    asked.append(([questions.ask(m, [c.expr for c in needs] + rest, gone.expr)], "消しても決まる（証明）", unparse(gone.expr), []))
                    continue
                count["言い足りない例を出した"] += 1
                if chosen and not left:
                    count["決まる案を出した"] += 1
                    new = [e for _, e in chosen]                   # 長さを言う条件は、それを使う条件より前に要るので、両方の順で尋ねる
                    both = [questions.ask(m, [c.expr for c in needs] + given, gone.expr) for given in (rest + new, new + rest)]
                    asked.append((both, "案から元の条件を証明できた", unparse(gone.expr), [t for t, _ in chosen]))
                else:
                    print(f"{path.stem}: 案なし: {unparse(gone.expr)}")
        if asked:
            questions.run()
        for names, label, gone, chosen in asked:
            fine = any(questions.proved(name) for name in names)
            count[label] += fine
            print(f"{path.stem}: {gone} → {'、'.join(chosen) or '（決まる）'}{'' if fine else '  ※証明できない'}", flush=True)
        total += count
    print(dict(total))


if __name__ == "__main__":
    main()
