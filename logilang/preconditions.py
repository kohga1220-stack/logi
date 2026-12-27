"""足りない前提条件（nijo）の案。

文や結果の条件が、一部の引数でだけ破れるとき、「この引数で呼んではいけない」と書くだけで正しくなることがある。
小さな値で動かして、破れる引数を全部外し、うまくいく引数をいちばん多く残す条件を、決まった形の中から選ぶ。
本当に通るかは、呼ぶ側が証明器で確かめる。境目の 9 割と 2 割は、例題の正しい前提条件21個と、間違いのあるプログラム10本を分けるように決めた。
"""

import random
from itertools import combinations, product

from . import contracts
from . import syntax as s
from .contracts import larger
from .diagnose import Skip, attempt, constants
from .evaluate import Budget, Evaluator, Runner
from .invariants import NOWHERE, compare, name, number
from .unparse import unparse


def shapes(program, method):
    """引数だけを使う、決まった形の条件。"""
    ints = [name(p.name) for p in method.params if p.type == "int"]
    arrays = [p for p in method.params if p.type.startswith("seq")]
    sizes = [s.Length(name(p.name), NOWHERE) for p in arrays]
    out = [compare(x, op, number(k)) for x in ints for op, k in ((">=", 0), (">", 0), ("!=", 0), ("<=", 0), (">=", 2))]
    out += [compare(x, ">", number(0)) for x in sizes]
    out += [compare(x, op, y) for x, y in product(ints, ints + sizes) if x != y for op in ("<=", "<", "!=")]
    out += [compare(x, op, y) for x, y in combinations(sizes, 2) for op in ("==", "<=", ">=")]
    for f in program.items:                                                      # プログラムの中の、真偽を返す関数（「順に並んでいる」など）
        if isinstance(f, s.Function) and f.result == "bool":
            choices = [[name(p.name) for p in method.params if p.type == q.type] for q in f.params]
            out += [s.Call(f.name, list(args), NOWHERE) for args in product(*choices)]
    return out


def suggest(program, method, seed=0):
    """いちばんゆるい前提条件（式の一覧。最大2つ）。いらないか、見つからなければ None。"""
    contracts.learn(program)
    r, good, bad, special = random.Random(seed), [], [], sorted(constants(program.items))
    for size in contracts.SIZES[:2] + [None]:
        domains = [list(contracts.small(p.type, size)) for p in method.params] if size else []
        total = 1
        for d in domains:
            total *= len(d)
        if size is None:
            choices = [tuple(larger(p.type, r, special) for p in method.params) for _ in range(300 if special else 100)]
        else:
            choices = list(product(*domains)) if total <= 400 else [tuple(r.choice(d) for d in domains) for _ in range(400)]
        for args in choices:
            env = dict(zip([p.name for p in method.params], args))
            try:
                (bad if attempt(Runner(program, 20_000), method, args) else good).append(env)
            except Skip:
                continue
            except (Budget, TypeError):
                bad.append(env)                                                  # 終わらない引数も、外したい
    if not good or not bad:
        return None
    found = []
    for e in shapes(program, method):
        try:
            found.append((e, {i for i, env in enumerate(good) if Evaluator(program, 5_000).holds([e], env)},
                          {i for i, env in enumerate(bad) if Evaluator(program, 5_000).holds([e], env)}))
        except Budget:
            continue
    best = None
    for group in [(x,) for x in found] + list(combinations(found, 2)):
        kept, left = set.intersection(*[g for _, g, _ in group]), set.intersection(*[b for _, _, b in group])
        rank = (len(kept), -len(group), -len(" ".join(unparse(e) for e, _, _ in group)))
        named = len(group) == 1 and isinstance(group[0][0], s.Call)
        # うまくいく引数まで大きく削る条件は、間違いを隠すだけのことが多い。プログラムに名前のある条件（「順に並んでいる」など）は別
        if left or len(kept) < max(3, 0.2 * (len(good) + len(bad))) or len(kept) < 0.9 * len(good) and not named:
            continue
        if best is None or rank > best[0]:
            best = rank, [e for e, _, _ in group]
    return best and best[1]
