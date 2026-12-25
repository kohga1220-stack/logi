"""でたらめなプログラムで、「証明済み」の印が嘘にならないかを見る。pytest では動かない。手で動かす。

  python tests/fuzz_marks.py 0 10        # 種 0〜9（1つ8秒ほど）

真とは限らない条件を散りばめたプログラムを作り、動かして破れた条件を消してから、残りの条件に印をつける。
「証明済み」の条件が、引数を総当たりして動かすと破れたら、嘘として出す。
"""

import random
import sys
import tempfile
import time
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from itertools import product
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import logilang_random  # noqa: E402

from logilang import check, diagnose, keywords  # noqa: E402
from logilang import syntax as s  # noqa: E402
from logilang.evaluate import Budget, Runner, Undefined, Violation  # noqa: E402
from logilang.parser import parse  # noqa: E402
from logilang.to_dafny import translate  # noqa: E402

ARGS = list(product((-7, -1, 0, 1, 2, 6), (-3, 0, 1, 5), (False, True), (False, True),
                    ((), (0,), (2, -1), (1, 1, 5, 0))))


def violated(program, args):
    """動かして破れた条件の位置と、値が決まらなくなった（配列の外に出た、など）手順の名前。"""
    bad, undefined = set(), set()
    for m in program.items:
        if isinstance(m, s.Method):
            for a in args:
                try:
                    Runner(program, 50_000).call(m.name, a)
                except Violation as v:
                    bad.add(v.pos)
                except Undefined:
                    undefined.add(m.name)
                except Budget:
                    pass
    return bad, undefined


def loosened(program, types, proven, seconds=0.15):
    """証明器の見方（くり返しは不変条件だけ、呼んだ手順は契約だけ）で動かして破れた、「証明済み」の条件。1つもないはず。"""
    r, bad, runs = random.Random(1), [], 0
    for m in program.items:
        mine = {c.pos for c in proven if c.item == m.name}
        end = time.monotonic() + seconds
        while isinstance(m, s.Method) and mine and time.monotonic() < end:
            runs += 1
            runner = diagnose.Modular(program, runs, types[m.name])
            try:
                found = diagnose.attempt(runner, m, r.choice(ARGS))
            except (diagnose.Skip, Budget):
                continue
            if found and found[0] in mine:
                bad.append((m.name, found, runner.trace))
    return bad, runs


def one(seed):
    source = logilang_random.claims(seed)
    for _ in range(6):
        lines = {p.line for p in violated(parse(source), random.Random(seed).sample(ARGS, 24))[0]}
        source = "\n".join("" if n in lines else line for n, line in enumerate(source.split("\n"), 1))
    table, program = keywords.load(), parse(source)
    with tempfile.TemporaryDirectory() as folder:
        outcome = check.check(program, translate(program, table), table, folder)
    bad, undefined = violated(program, random.Random(seed).sample(ARGS, 120))
    proven = [c for c, st in zip(outcome.conditions, outcome.statuses) if st == "proven"]
    lies = [c.pos for c in proven if c.pos in bad]
    lines = {d.line for d in outcome.verdict.diagnostics}
    reach, spans = check.reachable(program), outcome.result.spans            # 呼んだ関数の中で外に出たなら、報告はそちらにある
    silent = [name for name in undefined if not any(lines & set(range(*spans[used])) for used in reach[name] & set(spans))]
    arrays = sum(any(w in c.text for w in ("u_sa", "[", "|u", "|[")) for c in proven)
    loose, runs = loosened(program, outcome.result.types, proven)
    return Counter(証明器の見方で動かした回数=runs, 証明器の見方で破れる=len(loose), 証明済み=len(proven), うち配列=arrays, 外に出る手順=len(undefined), 報告なしに外に出る=len(silent), 未確認=outcome.statuses.count("unchecked"),
                   決して来ない=len(outcome.unreached), 動かすと破れる=len(bad), 印の嘘=len(lies)), seed, lies + silent + loose


if __name__ == "__main__":
    total = Counter()
    with ThreadPoolExecutor(4) as pool:
        for counts, seed, lies in pool.map(one, range(*map(int, sys.argv[1:3]))):
            total.update(counts)
            if lies:
                print(f"種 {seed}: 印の嘘 {lies}")
    print(dict(total))
    sys.exit(1 if total["印の嘘"] or total["報告なしに外に出る"] or total["証明器の見方で破れる"] else 0)
