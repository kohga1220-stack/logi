"""足りない前提条件の案（logilang/preconditions.py）を確かめる（手で回す道具）。

  python tests/drop_requires.py          # 前提条件を消した正しいプログラムで、元の条件が戻るか
  python tests/drop_requires.py broken   # 間違いのあるプログラム（tests/break_examples.py）で、余計な案を出さないか
"""

import sys
from collections import Counter
from dataclasses import replace
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(ROOT), str(ROOT / "tests")]

import break_examples                              # noqa: E402

from logilang import preconditions, to_dafny        # noqa: E402
from logilang import syntax as s                    # noqa: E402
from logilang.errors import LogiError               # noqa: E402
from logilang.invariants import inside, swap        # noqa: E402
from logilang.parser import parse                   # noqa: E402
from logilang.unparse import unparse                # noqa: E402


def bare(method):
    """前提条件と、くり返しの不変条件を消した手順（前提がないと、不変条件のほうが先に破れる）。"""
    def change(x):
        if isinstance(x, s.While):
            return replace(x, clauses=[c for c in x.clauses if c.kind != "invariant"], body=swap(x.body, change))
        return None
    return replace(swap(method, change), clauses=[c for c in method.clauses if c.kind != "requires"])


def dropped():
    for path in [*sorted((ROOT / "logilang/examples/ok").glob("*.logi")), *sorted((ROOT / "tests/loops").glob("*.logi"))]:
        program = parse(path.read_text(encoding="utf-8"))
        for m in program.items:
            needs = [unparse(c.expr) for c in m.clauses if c.kind == "requires"]
            if isinstance(m, s.Method) and needs:
                less = bare(m)
                found = preconditions.suggest(replace(program, items=[less if i is m else i for i in program.items]), less)
                print(f"{path.stem} {m.name}: {' && '.join(needs)} → {' && '.join(map(unparse, found)) if found else 'なし'}")


def broken():
    count = Counter()
    for path in sorted((ROOT / "logilang/examples/ok").glob("*.logi")):
        for change, text in break_examples.broken(path.read_text(encoding="utf-8")):
            try:
                program = parse(text)
                to_dafny.translate(program)
            except LogiError:
                continue
            for m in program.items:
                if isinstance(m, s.Method) and m.params and any(isinstance(x, (s.Assign, s.CallStmt)) for x in inside(m.body)):
                    found = preconditions.suggest(program, m)
                    count["案なし" if not found else "案を出した"] += 1
                    if found:
                        print(f"{path.stem} {change}: {' && '.join(map(unparse, found))}")
    print(dict(count))


if __name__ == "__main__":
    broken() if sys.argv[1:] == ["broken"] else dropped()
