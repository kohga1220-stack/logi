"""でたらめなプログラムで、「証明済み」の印が嘘にならないかを見る。pytest では動かない。手で動かす。

  python tests/fuzz_marks.py 0 10        # 種 0〜9（1つ8秒ほど）

真とは限らない条件を散りばめたプログラムを作り、動かして破れた条件を消してから、残りの条件に印をつける。
「証明済み」の条件が、引数を総当たりして動かすと破れたら、嘘として出す。
"""

import random
import sys
import tempfile
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from itertools import product
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import logilang_random  # noqa: E402

from logilang import check, keywords  # noqa: E402
from logilang import syntax as s  # noqa: E402
from logilang.evaluate import Budget, Runner, Undefined, Violation  # noqa: E402
from logilang.parser import parse  # noqa: E402
from logilang.to_dafny import translate  # noqa: E402

ARGS = list(product((-7, -1, 0, 1, 2, 6), (-3, 0, 1, 5), (False, True), (False, True)))


def violated(program, args):
    """動かして破れた条件の位置。"""
    bad = set()
    for m in program.items:
        if isinstance(m, s.Method):
            for a in args:
                try:
                    Runner(program, 50_000).call(m.name, a)
                except Violation as v:
                    bad.add(v.pos)
                except (Undefined, Budget):
                    pass
    return bad


def one(seed):
    source = logilang_random.claims(seed)
    for _ in range(6):
        lines = {p.line for p in violated(parse(source), random.Random(seed).sample(ARGS, 24))}
        source = "\n".join("" if n in lines else line for n, line in enumerate(source.split("\n"), 1))
    table, program = keywords.load(), parse(source)
    with tempfile.TemporaryDirectory() as folder:
        outcome = check.check(program, translate(program, table), table, folder)
    bad = violated(program, ARGS)
    lies = [c.pos for c, st in zip(outcome.conditions, outcome.statuses) if st == "proven" and c.pos in bad]
    return Counter(証明済み=outcome.statuses.count("proven"), 未確認=outcome.statuses.count("unchecked"),
                   決して来ない=len(outcome.unreached), 動かすと破れる=len(bad), 印の嘘=len(lies)), seed, lies


if __name__ == "__main__":
    total = Counter()
    with ThreadPoolExecutor(4) as pool:
        for counts, seed, lies in pool.map(one, range(*map(int, sys.argv[1:3]))):
            total.update(counts)
            if lies:
                print(f"種 {seed}: 印の嘘 {lies}")
    print(dict(total))
    sys.exit(1 if total["印の嘘"] else 0)
