"""関数の、足すと証明の役に立つ性質（結果の条件 kuawo）の案。

「点の表の中に無い数は、数えると0個」のような性質は、くり返しの不変条件をいくら足しても出てこない。関数の定義をたどる帰納法が要るからである。
関数の結果の条件に書けば、Dafny が定義どおりに帰納法で証明するので、補題の代わりになる。
決まった形の候補を、小さな値で動かして残し、Dafny が証明できたものだけを案にする。正しいことが証明できた性質しか足さないので、
足しても、間違ったことが証明できるようにはならない。
"""

import random
import tempfile
from dataclasses import replace
from itertools import product
from pathlib import Path

from . import contracts, dafny, to_dafny
from . import syntax as s
from .contracts import larger
from .diagnose import constants
from .errors import Pos
from .evaluate import Budget, Evaluator, TooDeep, Undefined
from .invariants import NOWHERE, compare, inside, name, number, placed


def recursive(f):
    return isinstance(f, s.Function) and any(isinstance(x, s.Call) and x.name == f.name for x in inside(f.body))


def values(program, f, seed=0):
    """前提条件を守る引数の一覧（名前 → 値）。小さい値と、もう少し大きいでたらめな値。"""
    contracts.learn(program)
    r, out = random.Random(seed), []
    needs = [c.expr for c in f.clauses if c.kind == "requires"]
    small = list(product(*[list(contracts.small(p.type, contracts.SIZES[1])) for p in f.params]))
    chosen = small if len(small) <= 300 else r.sample(small, 300)
    for args in [*chosen, *[tuple(larger(p.type, r, sorted(constants(program.items))) for p in f.params) for _ in range(150)]]:
        env = dict(zip([p.name for p in f.params], args))
        try:
            if Evaluator(program, 20_000).holds(needs, env):
                out.append(env)
        except (Budget, TooDeep, Undefined):
            continue
    return out


def shapes(program, f, envs):
    """候補。[(式, 「〜なら」の部分か None)]"""
    call = s.Call(f.name, [name(p.name) for p in f.params], NOWHERE)
    ints, arrays = [name(p.name) for p in f.params if p.type == "int"], [name(p.name) for p in f.params if p.type == "seq<int>"]
    if f.result != "int":
        return []
    taken = {p.name for p in f.params} | {i.name for i in program.items}
    i = next(n for n in ("i", "u", "pusi", "nete", "i_pusi", "i_nete") if n not in taken)
    out = [(compare(call, ">=", number(0)), None), (compare(call, ">", number(0)), None)]
    out += [(compare(call, ">=", n), None) for n in ints]
    for a in arrays:
        size, each = s.Length(a, NOWHERE), s.Index(a, name(i), NOWHERE)

        def about(kind, op, x):
            return s.Quantifier(kind, [s.Range(i, number(0), size, NOWHERE)], compare(each, op, x), NOWHERE)
        out.append((compare(call, "<=", size), None))
        cases = [(about("forall", op, v), result) for v in ints for op in ("<", ">", "!=", "==", "<=", ">=")
                 for result in (compare(call, "==", number(0)), compare(call, "==", size))]
        cases += [(about("exists", op, v), result) for v in ints for op in ("==", "<", ">", "<=", ">=")
                  for result in (compare(call, ">", number(0)), compare(call, "<", size))]
        cases += [(about("forall", ">=", number(0)), compare(call, ">=", number(0))), (about("forall", "==", number(0)), compare(call, "==", number(0)))]
        out += [(s.Binary("==>", case, result, NOWHERE), case) for case, result in cases]
    if len(f.params) == 1 and ints:                                               # 1つの数の関数: 2 * f(n) が n の2次式で書けるか
        seen = {}
        for env in envs:
            try:
                seen[env[f.params[0].name]] = Evaluator(program, 20_000).value(call, env)
            except (Budget, TooDeep, Undefined):
                continue
        n = ints[0]
        if all(k in seen for k in (0, 1, 2)):
            c = 2 * seen[0]
            a = seen[2] - 2 * seen[1] + seen[0]
            b = 2 * seen[1] - c - a
            total = None
            for k, x in ((a, s.Binary("*", n, n, NOWHERE)), (b, n), (c, None)):
                if k:
                    size = number(abs(k)) if x is None else x if abs(k) == 1 else s.Binary("*", number(abs(k)), x, NOWHERE)
                    total = s.Binary("+" if k > 0 else "-", total or number(0), size, NOWHERE) if total or k < 0 else size
            out.append((compare(s.Binary("*", number(2), call, NOWHERE), "==", total or number(0)), None))
    return out


def suggest(program, table):
    """{関数の名前: [証明できた性質]}。"""
    found, marks = {}, {}
    for f in [f for f in program.items if recursive(f)]:
        envs = values(program, f)

        def holds(e, env):
            return Evaluator(program, 20_000).value(e, env) is True                # 計算の限りは、値ごとに数え直す
        for e, case in shapes(program, f, envs):
            try:
                if envs and all(holds(e, env) for env in envs) and (case is None or any(holds(case, env) for env in envs)):
                    pos = Pos(0, len(marks) + 1)
                    marks[pos] = f.name, e
                    found.setdefault(f.name, []).append(s.Clause("ensures", placed(e, pos), pos))
            except (Budget, TooDeep, Undefined):
                continue
    functions = [f for f in program.items if isinstance(f, s.Function)]
    for _ in range(10):                                                           # 証明できないものを捨てることを、減らなくなるまでくり返す
        if not any(found.values()):
            return {}
        full = s.Program([replace(f, clauses=f.clauses + found.get(f.name, [])) for f in functions], types=program.types)
        result = to_dafny.translate(full, table)
        with tempfile.TemporaryDirectory() as folder:
            dfy = Path(folder) / "facts.dfy"
            dfy.write_text(result.text, encoding="utf-8")
            wrong = dafny.verify(dfy, ["--cores", "4", "--verification-time-limit", "10"]).diagnostics
        if not wrong:
            return {n: [marks[c.pos][1] for c in clauses] for n, clauses in found.items() if clauses}
        bad = {result.source_pos(d.line, d.character) for d in wrong if d.line is not None} & set(marks)
        if not bad:
            return {}
        found = {n: [c for c in clauses if c.pos not in bad] for n, clauses in found.items()}
    return {}
