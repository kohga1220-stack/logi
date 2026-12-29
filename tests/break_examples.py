"""例題の本体を1か所ずつ壊し、「証明済み」の印が嘘にならないかを、実際に動かして確かめる。

  python tests/break_examples.py        # Dafny を何十回も動かす（2分ほど）

壊したプログラムごとに、次の2つを比べる。
  印: Dafny の結果からつけた、条件ごとの印
  実行: 小さな引数を総当たりして、条件を1つずつ確かめながら動かした結果（Dafny を使わない）
「証明済み」の条件が実行で破れたら、印が嘘をついている。これは0件でなければならない。
すべて証明済みのまま、もとと違う結果を出す壊れ方があれば、その契約は間違いを見逃している。
"""

import re
import sys
import tempfile
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from itertools import product
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from logilang import check, contracts, keywords, kinds  # noqa: E402
from logilang import syntax as s  # noqa: E402
from logilang.errors import LogiError  # noqa: E402
from logilang.evaluate import Budget, Runner, Undefined, Violation  # noqa: E402
from logilang.parser import parse  # noqa: E402
from logilang.to_dafny import translate  # noqa: E402

EXAMPLES = Path(__file__).resolve().parent.parent / "logilang" / "examples"

SWAPS = [("<", "<="), (">", ">="), ("<=", "<"), ("+", "-"), ("-", "+"), ("0", "1"), ("1", "2"), ("==", "!="), ("tulue", "lone"),
         ("lone", "tulue"), ("!=", "=="), (">=", ">")]
SMALL = {"int": (-3, -1, 0, 1, 2, 3, 5, 8, 100, 400), "bool": (False, True), "seq<bool>": ((), (True,), (False, True)),
         "seq<int>": ((), (0,), (2, 1), (1, 1), (0, 1, 3), (3, 0, 1), (2, 2, 1, 5), (-1, 0, 2, 5, 5))}


def values(type_):
    """試す値。自分で作る型などは、小さいものから。"""
    return SMALL.get(type_) or tuple(contracts.small(type_, contracts.SIZES[0]))[:8]


def broken(source):
    """本体（条件・見出し・注釈の行のほか）の記号を1か所だけ変えるか、文を1つ消したソース。入口の手順は変えない。"""
    lines = source.splitlines(keepends=True)
    last = next(i for i, line in enumerate(lines) if "puwoja" in line)
    for i, line in enumerate(lines[:last]):
        if re.match(r"\s*(//|mutosa|lunaja|nijo|kuawo|aloi|tekupo|jejo)", line):
            continue
        if line.rstrip().endswith(";") and "nekulo" not in line:
            yield f"{i + 1}行目を消す", "".join([*lines[:i], "\n", *lines[i + 1:]])
        for old, new in SWAPS:
            for m in re.finditer(rf"(?<=[ ([]){re.escape(old)}(?=[ ;)\],])", line):
                yield f"{i + 1}行目 {old} → {new}", "".join([*lines[:i], line[:m.start()] + new + line[m.end():], *lines[i + 1:]])


def behaviour(program):
    """入口と、契約つきの手順を小さな引数で動かす。(引数ごとの結果, 破れた条件の位置)"""
    kinds.register(program)
    results, bad = {}, set()
    for m in program.items:
        if not isinstance(m, s.Method):
            continue
        for args in product(*[values(p.type) for p in m.params]):
            try:
                results[m.name, args] = Runner(program, 20_000).call(m.name, args)
            except Violation as v:
                if v.kind == "requires" and v.pos in [c.pos for c in m.clauses]:
                    continue                      # この引数は、もともと呼んではいけない
                bad.add((v.kind, v.pos))
                results[m.name, args] = "破れた"
            except (Undefined, Budget, TypeError):
                results[m.name, args] = "決まらない"      # 止まらない、0 で割る、値がないなど
    return results, bad


def judge(job):
    name, change, source, wanted = job
    table = keywords.load()
    try:
        program = parse(source, table)
        translated = translate(program, table)
    except LogiError:
        return "止めた（変換の前。型が合わない）", name, change
    with tempfile.TemporaryDirectory() as folder:
        outcome = check.check(program, translated, table, folder)
    results, bad = behaviour(program)
    proven = {(c.kind, c.pos) for c, st in zip(outcome.conditions, outcome.statuses) if st == "proven"}
    clean = outcome.verdict.ok
    # もとの例で値が決まる引数だけを比べる（深い再帰など、この道具の上限に当たるものは除く）
    results = {k: v for k, v in results.items() if wanted.get(k) != "決まらない"}
    wanted = {k: v for k, v in wanted.items() if v != "決まらない"}
    if proven & bad:
        return "印が嘘", name, change
    if clean and "決まらない" in results.values():
        return "証明は通ったが、値が決まらない", name, change
    if clean:
        return ("見逃し" if results != wanted else "同じ動き"), name, change
    return ("止めた（実行でも破れる）" if bad or results != wanted else "止めた（小さな引数では破れない）"), name, change


def main():
    jobs = []
    for path in sorted((EXAMPLES / "ok").glob("*.logi")):
        source = path.read_text(encoding="utf-8")
        wanted, bad = behaviour(parse(source))
        assert not bad, path
        jobs += [(path.stem, change, text, wanted) for change, text in broken(source)]
    with ThreadPoolExecutor(4) as pool:
        out = list(pool.map(judge, jobs[int(sys.argv[1]) - 1::int(sys.argv[2])] if sys.argv[1:] else jobs))     # 引数 2 3 なら、3つに分けた2つ目
    for kind, n in Counter(o[0] for o in out).most_common():
        print(f"{n}\t{kind}")
    for kind, name, change in out:
        if not kind.startswith("止めた（実行"):
            print(f"  {kind}: {name} {change}")
    return 1 if any(o[0] == "印が嘘" for o in out) else 0


if __name__ == "__main__":
    sys.exit(main())
