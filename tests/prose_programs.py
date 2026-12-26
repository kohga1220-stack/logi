"""tests/prose の題材（手順の中身と文章）から、証明つきのプログラムを書き出せるかを数える（手で回す道具）。

  python tests/prose_programs.py 0 4 [名前…]     # 番号、分ける数。1つに10秒から1分ほど

  python tests/prose_programs.py broken 0 4 [名前…]   # 手順の中身を1か所ずつ壊し、嘘の条件が入らないかを、動かして確かめる

「わざと間違えてある」と書いた題材は、間違いの文だけが足されないのが正しい。
"""

import random
import re
import sys
import time
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from logilang import contracts, invariants, keywords     # noqa: E402
from logilang import syntax as s                       # noqa: E402
from logilang.diagnose import constants                # noqa: E402
from logilang.errors import LogiError                  # noqa: E402
from logilang.evaluate import Budget, Runner, Undefined, Violation        # noqa: E402
from logilang.parser import parse                      # noqa: E402
from logilang.trial import complete                    # noqa: E402


SWAPS = {"<": "<=", "<=": "<", ">": ">=", ">=": ">", "==": "!=", "!=": "==", "+": "-", "-": "+", "0": "1", "1": "0"}


def broken(source, seed):
    """手順の中身（「{」のある行から後ろ）の、記号か数を1つだけ取りかえる。"""
    r, places = random.Random(seed), []
    inside = False
    for n, line in enumerate(source.split("\n")):
        inside = inside and not line.startswith("}") or line.startswith("{")
        if inside:
            places += [(n, m) for m in re.finditer(r"<=|>=|==|!=|(?<!\w)[01](?!\w)|[<>+-]", line)]
    lines = source.split("\n")
    if not places:
        return None, ""
    n, m = r.choice(places)
    lines[n] = lines[n][:m.start()] + SWAPS[m.group()] + lines[n][m.end():]
    return "\n".join(lines), f"{n + 1}行目 {source.split(chr(10))[n].strip()} → {lines[n].strip()}"


def runs(source, seed):
    """できたプログラムを、条件を確かめながら動かす。(動かした回数, 破れた条件か None)。"""
    program, r, count = parse(source), random.Random(seed), 0
    special = sorted(constants(program.items))
    for m in [i for i in program.items if isinstance(i, s.Method)]:
        for _ in range(400):
            args = [contracts.larger(p.type, r, special) if r.random() < 0.5 else r.choice(list(contracts.small(p.type, (3, 3, 1)))) for p in m.params]
            try:
                Runner(program, 20_000).call(m.name, args)
                count += 1
            except Violation as e:
                if e.kind != "requires" or not m.pos.line <= e.pos.line <= m.start.line:      # 自分の前提条件なら、守らない引数を渡しただけ
                    return count, f"{m.name}{tuple(args)}: {e}"
            except Undefined as e:
                return count, f"{m.name}{tuple(args)}: {e}"
            except Budget:
                continue
    return count, None


def check_broken(items, table, words, seeds=2):
    """items: [(名前, 手順の中身, 文章)]"""
    count = Counter()
    for name, original, prose in items:
        if "わざと間違えてある" in original:
            continue
        for seed in range(seeds):
            source, what = broken(original, f"{name}{seed}")
            if source is None:
                continue
            try:
                made, spoken, outcome = complete.complete(source, prose, table, words)
            except LogiError as e:
                count["型が合わない"] += 1
                print(f"{name}: {what}: {e.message}", flush=True)
                continue
            said = [x for x in spoken if x.claim != "assumed"]
            count["文"] += len(said)
            count["足した文"] += sum(bool(x.line) for x in said)
            for x in said:
                if not x.line and x.status != "proven":
                    kind = "間違いと言った文" if "間違い" in x.why else "先に中身が破れると言った文" if "そのものが" in x.why else "分からないと言った文"
                    count[kind] += 1
                    if kind == "分からないと言った文":
                        print(f"{name}: {what}: 分からない: {x.text}", flush=True)
            count["全体が検証を通った" if outcome.verdict.ok else "全体は通らない"] += 1
            if outcome.verdict.ok:
                times, lie = runs(made, seed)
                count["動かした回数"] += times
                count["嘘"] += lie is not None
                print(f"{name}: {what}: " + (f"嘘 {lie}" if lie else "嘘なし"), flush=True)
            else:
                print(f"{name}: {what}: 通らない", flush=True)
    print(dict(count))


def main():
    if sys.argv[1] == "broken":
        part, whole, *names = sys.argv[2:]
        paths = [p for p in sorted((ROOT / "tests" / "prose").glob("*.logi")) if not names or p.stem in names]
        items = [(p.stem, p.read_text(encoding="utf-8"), p.with_suffix(".txt").read_text(encoding="utf-8"))
                 for p in paths[int(part)::int(whole)] if p.with_suffix(".txt").exists()]
        return check_broken(items, keywords.load(), keywords.load_marks())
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
