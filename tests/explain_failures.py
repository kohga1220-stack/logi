"""証明できない理由の言い分け（logilang/diagnose.py）が当たっているかを見る。pytest では動かない。

  python tests/explain_failures.py          # 2分ほど
  python tests/explain_failures.py 1 2      # 2つに分けた1つ目

正しい例題13本を、答えの分かっている2通りに壊す。
  本体を壊す        （break_examples.py と同じ） → 動かすと破れるはずなので「間違い」「止まらない」が正しい
  条件・確認を消す  （aloi と jejo を1行ずつ）   → 動きは正しいままなので「条件が弱い」「手がかり不足」が正しい
Dafny が証明できてしまったもの（消しても困らない条件など）は数えない。
"""

import sys
import tempfile
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import break_examples  # noqa: E402

from logilang import check, diagnose, keywords  # noqa: E402
from logilang import syntax as s  # noqa: E402
from logilang.errors import LogiError  # noqa: E402
from logilang.parser import parse  # noqa: E402
from logilang.to_dafny import translate  # noqa: E402


def weakened(source):
    lines = source.splitlines(keepends=True)
    for i, line in enumerate(lines):
        if line.strip().startswith(("aloi", "jejo")):
            yield f"{i + 1}行目を消す: {line.strip()}", "".join([*lines[:i], "\n", *lines[i + 1:]])


def one(job):
    name, wrong, change, source = job
    table = keywords.load()
    try:
        program = parse(source, table)
        result = translate(program, table)
    except LogiError:
        return []
    with tempfile.TemporaryDirectory() as folder:
        outcome = check.check(program, result, table, folder)
    lines = {d.line for d in outcome.verdict.diagnostics}
    out = []
    for m in program.items:
        if isinstance(m, s.Method) and lines & set(range(*result.spans[m.name])):
            found = diagnose.look(program, m, result.types[m.name], 1.0)
            out.append((wrong, found.kind, f"{name} {change} ({m.name}): {found.what} {found.args} {found.trace}"))
    return out


def main():
    jobs = []
    for path in sorted((break_examples.EXAMPLES / "ok").glob("*.logi")):
        source = path.read_text(encoding="utf-8")
        jobs += [(path.stem, True, *x) for x in break_examples.broken(source)] + [(path.stem, False, *x) for x in weakened(source)]
    if sys.argv[1:]:
        jobs = jobs[int(sys.argv[1]) - 1::int(sys.argv[2])]
    with ThreadPoolExecutor(4) as pool:
        out = [x for found in pool.map(one, jobs) for x in found]
    for wrong in (True, False):
        print("本体を壊した:" if wrong else "条件・確認を消した:", dict(Counter(k for w, k, _ in out if w == wrong)))
    for wrong, kind, text in out:
        if (kind in ("間違い", "止まらない")) != wrong or not wrong:
            print("  ", kind, text)
    return 1 if any(kind in ("間違い", "止まらない") and not wrong for wrong, kind, _ in out) else 0


if __name__ == "__main__":
    sys.exit(main())
