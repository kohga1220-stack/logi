"""くり返しの不変条件の案を作る。

不変条件（aloi）を書くのは、いちばんむずかしい。書き忘れたり弱かったりするとき、次の順で案を探す。
  1. 作る       結果の条件とくり返しの条件から、形の決まった書きかえで候補をたくさん作る（|a| を、数えている変数にかえる、など）
  2. 動かす     小さな値で動かして、くり返しの途中で1回でも成り立たない候補を捨てる
  3. 証明する   残りを全部書き足して検証し、証明できない候補を捨てることを、減らなくなるまでくり返す
  4. 減らす     なくても通るものを捨てる
手順の検証を本当に通ったときだけ、案として出す。この4段は DynaMate（Galeotti ら、2014）とほとんど同じで、1 は Furia と Meyer の考えによる
（README の出典）。
"""

import random
import re
import tempfile
import time
from dataclasses import dataclass, replace
from fractions import Fraction
from itertools import combinations, permutations, product
from math import lcm
from pathlib import Path

from . import check, contracts, dafny, to_dafny
from . import syntax as s
from .contracts import larger
from .diagnose import Modular, assigned, constants, filled
from .diagnose import steps as climbs
from .errors import LogiError, Pos
from .evaluate import Budget, Evaluator, Runner, TooDeep, Undefined, Violation
from .unparse import unparse

NOWHERE = Pos(0, 0)
SILLY = re.compile(r"\b(\w+)( \+ 1)? - \(?\1\b| - \([^()]* - ")        # x - x、x - (y - z)
TWICE = re.compile(r"[+-] 1\)? [+-] 1\b")
OPPOSITE = {"<": ">=", ">=": "<", ">": "<=", "<=": ">", "==": "!=", "!=": "=="}
ALIKE = 4                  # 同じことを言っていそうな候補を、いくつまで残すか（試した値では同じでも、本当は違うことがある）
TANGLED = 10               # 「すべての」の中に「ある」がある候補を、いくつまで残すか
DEBUG = False
EACH = 5                   # 1つずつ分けて頼むときの、1つあたりの秒数
until = None               # 案を探すのをやめる時刻（time.monotonic）。None なら、最後まで探す
MOST = 90                  # 1つのくり返しについて、証明器に渡す候補の数の上限


# --- 式の道具 ---

def fields(node):
    return getattr(node, "__dataclass_fields__", ())


def swap(node, change):
    """change(節) が None でない節を、それに置きかえた写し。"""
    new = change(node)
    if new is not None:
        return new
    if isinstance(node, (list, tuple)) and not isinstance(node, Pos):
        return type(node)(swap(x, change) for x in node)
    if fields(node) and not isinstance(node, Pos):
        return replace(node, **{f: swap(getattr(node, f), change) for f in fields(node)})
    return node


def placed(node, pos):
    """位置を全部 pos にした写し。"""
    if isinstance(node, Pos):
        return pos
    if isinstance(node, (list, tuple)):
        return type(node)(placed(x, pos) for x in node)
    if fields(node):
        return replace(node, **{f: placed(getattr(node, f), pos) for f in fields(node)})
    return node


def inside(node):
    """節の全部。"""
    yield node
    for x in node if isinstance(node, (list, tuple)) else [getattr(node, f) for f in fields(node)]:
        if isinstance(x, (list, tuple)) or fields(x):
            yield from inside(x)


def parts(e):
    """&& と、続けて書いた比較を、ばらばらにしたもの。"""
    if isinstance(e, s.Binary) and e.op == "&&":
        return parts(e.left) + parts(e.right)
    if isinstance(e, s.Compare) and len(e.ops) > 1:
        return [s.Compare([a, b], [op], e.pos) for op, a, b in zip(e.ops, e.operands, e.operands[1:])]
    return [e]


def name(n):
    return s.Name(n, NOWHERE)


def number(k):
    return s.Num(str(k), NOWHERE)


def compare(a, op, b):
    return s.Compare([a, b], [(op, NOWHERE)], NOWHERE)


def apart(e, taken):
    """範囲の変数を、taken（本体の変数など）と違う名前にする。条件の epule i と、くり返しで数える i は、別のもの。"""
    def change(x):
        if not isinstance(x, s.Quantifier) or not any(r.name in taken for r in x.ranges):
            return None
        used, new = {y.name for y in inside(x) if isinstance(y, (s.Name, s.Range))} | set(taken), {}
        for r in x.ranges:
            if r.name in taken:
                new[r.name] = next(n for n in (*"uaeo", *(f"{r.name}_{k}{v}" for k in "pnsk" for v in "aiueo")) if n not in used | set(new.values()))
        rename = lambda y: name(new[y.name]) if isinstance(y, s.Name) and y.name in new else None      # noqa: E731
        ranges = [s.Range(new.get(r.name, r.name), swap(r.low, rename), swap(r.high, rename), r.pos) for r in x.ranges]
        return replace(x, ranges=ranges, body=swap(swap(x.body, rename), change))
    return swap(e, change)


def unnamed(e, depth=0):
    """範囲の変数の名前だけが違う条件を、同じ文字列にしたもの。"""
    def change(x):
        if not isinstance(x, s.Quantifier):
            return None
        new = {r.name: f"'{depth + k}" for k, r in enumerate(x.ranges)}
        body = swap([[(r.low, r.high) for r in x.ranges], x.body], lambda y: name(new[y.name]) if isinstance(y, s.Name) and y.name in new else None)
        ranges = [s.Range(new[r.name], low, high, NOWHERE) for r, (low, high) in zip(x.ranges, body[0])]
        return replace(x, ranges=ranges, body=swap(body[1], lambda y: s.Name(unnamed(y, depth + len(new)), NOWHERE) if isinstance(y, s.Quantifier) else None))
    return unparse(swap(e, change))


# --- 1. 作る ---

def candidates(program, method, loop, scope, types):
    """loop の不変条件の候補。scope は、くり返しの前から見える名前。"""
    method = replace(method, clauses=[replace(c, expr=apart(c.expr, {*types, *(i.name for i in program.items)})) for c in method.clauses])
    moving = sorted(n for n in assigned(loop.body) if n in scope)
    ints, arrays = ([n for n in scope if types[n].startswith(k)] for k in ("int", "seq"))
    counters = [name(n) for n in moving if n in ints] + [s.Length(name(n), NOWHERE) for n in moving if n in arrays]
    limits = [number(0), number(1)] + [name(n) for n in ints] + [s.Length(name(a), NOWHERE) for a in arrays]
    starts = [v for st in inside(method.body) if isinstance(st, (s.Var, s.Assign)) and len(st.values) == 1       # 数え始めの数（0 のほか）
              for v in st.values if isinstance(v, s.Num) and v.value != "0" and (st.params[0][0] if isinstance(st, s.Var) else getattr(st.targets[0], "name", "")) in moving]
    starts = list({v.value: number(int(v.value)) for v in starts}.values())
    out = []
    for g in parts(loop.cond):                                                   # くり返しの条件の、終わったときまで成り立つ形
        if isinstance(g, s.Compare):
            a, b = g.operands
            out += [compare(a, op, b) for op in {"<": ["<="], ">": [">="], "!=": ["<=", ">="]}.get(g.ops[0][0], [])]
            out += [compare(a, op, s.Binary(sign, b, number(1), NOWHERE)) for op, sign in (("<=", "+"), (">=", "-")) if g.ops[0][0] == op]
            if g.ops[0][0] == "<":                                                # 1回も回らないとき、初めの値は限りを超えていてよい
                names = {x.name for x in inside(a) if isinstance(x, s.Name) and x.name in moving and x.name in ints}
                out += [s.Binary("||", compare(a, "<=", b), compare(name(n), "==", x), NOWHERE)
                        for n in sorted(names) for x in (starts if isinstance(a, s.Name) else [number(0), *starts])]
    for c, x in product(counters, limits):
        out += [compare(c, "<=", x), compare(x, "<=", c), compare(c, "==", x)] + ([compare(c, "<", x)] if not isinstance(x, s.Num) else [])
    for c in [c for c in counters if isinstance(c, s.Name) and any(k < 0 for k in climbs(loop.body, c.name) or [0])]:       # |a| - 1 から数えおろすとき: 空の列なら -1 から
        out += [compare(s.Unary("-", number(1), NOWHERE), "<=", c), *[s.Binary("||", compare(number(0), "<=", c), compare(s.Length(name(a), NOWHERE), "==", number(0)), NOWHERE)
                                                                      for a in arrays]]
    for a, b in product([n for n in moving if n in arrays], arrays):
        if types[a] == types[b]:
            out += [compare(s.Contents(name(a), NOWHERE), "==", s.Contents(name(b), NOWHERE))]
    goals = [p for c in method.clauses if c.kind == "ensures" for e in before_tail(program, method, loop, c.expr) for p in parts(e)]
    goals += [p.right for p in goals if isinstance(p, s.Binary) and p.op == "==>"]
    goals += [e for g in goals for e in pointwise(g, types)]
    layer = goals
    for _ in range(3):                                                           # 関数の中で別の関数を呼んでいることもある
        layer = [p for g in layer if (e := unfolded(program, g)) is not None for p in parts(e)]
        goals += layer
    goals += [replace(g, body=g.body.right) for g in goals if isinstance(g, s.Quantifier) and g.kind == "forall"      # 範囲を言い直しただけの前置き
              and isinstance(g.body, s.Binary) and g.body.op == "==>"]
    goals += [e for g in goals if (e := in_order(g, types)) is not None]
    goals += joined(goals, types)
    booleans = [name(n) for n in moving if types[n] == "bool"]
    steps = [x for c in counters for x in (c, s.Binary("+", c, number(1), NOWHERE), s.Binary("-", c, number(1), NOWHERE))]
    outer = [n for n in ints if n not in moving and n in assigned_anywhere(method)]            # 外側のくり返しで数えている変数
    steps += [x for n in outer for x in (name(n), s.Binary("+", name(n), number(1), NOWHERE))]
    for q in [q for g in list(goals) for q in inside(g) if outer and isinstance(q, s.Quantifier) and len(q.ranges) == 1]:
        for part in [x for x in inside(q.body) if isinstance(x, s.Quantifier)]:               # 二重のくり返し: 外側で、いま見ているものについて
            for n in outer:
                now = swap(part, lambda x: name(n) if isinstance(x, s.Name) and x.name == q.ranges[0].name else None)
                goals += [now] + [e for b in booleans for e in (s.Binary("==>", b, now, NOWHERE), s.Binary("==>", now, b, NOWHERE))]
    for g in [x for x in goals if isinstance(x, s.Quantifier) and x.kind == "forall" and len(x.ranges) == 2]:
        first, second = g.ranges                                                              # 表の、いちばん新しい値を、別の変数でも持っているとき
        if any(isinstance(x, s.Name) and x.name == first.name for x in inside(second)):          # 済んだ側と残りの側を、またいで比べる
            out += [replace(g, ranges=[replace(first, high=x), replace(second, low=x)])
                    for c in [*counters, *[name(n) for n in outer]] for x in (c, s.Binary("+", c, number(1), NOWHERE))]
        for c, v in product(counters, [name(n) for n in moving if types[n] == "int"]):
            now = swap(replace(g, ranges=[second]), lambda x: v if isinstance(x, s.Index) and isinstance(x.array, s.Name) and x.array.name in moving
                       and isinstance(x.index, s.Name) and x.index.name == first.name else None)
            if unparse(v) != unparse(c) and unparse(now) != unparse(replace(g, ranges=[second])):
                out.append(swap(now, lambda x: c if isinstance(x, s.Binary) and unparse(x) == f"{first.name} + 1" else
                                s.Binary("-", c, number(1), NOWHERE) if isinstance(x, s.Name) and x.name == first.name else None))
    if outer:                                                                                 # 「いま動かしているものを除いて」
        goals += [replace(g, body=s.Binary("==>", compare(name(r.name), "!=", x), g.body, NOWHERE))
                  for g in goals if isinstance(g, s.Quantifier) and g.kind == "forall" for r in g.ranges for c in moving if types[c] == "int"
                  for x in (name(c), *[s.Binary("+", name(c), number(1), NOWHERE)] * (len(g.ranges) == 2))]
    for n in [n for n in moving if types[n] == "int" and all(k < 0 for k in climbs(loop.body, n) or [0])]:       # 数えおろすとき: 済んだ数
        steps += [s.Binary("-", x, name(n), NOWHERE) for x in limits[2:] if x != name(n)]
    fresh = next(n for n in ("i", "ju", "pusi", "nete", "i_pusi", "i_nete") if n not in types and n not in {f.name for f in program.items})
    counted = [name(n) for n in moving if types[n] == "int"]
    for g, c in product(parts(loop.cond), counted):                                           # ここまで回ってきたので、前の場所ではいつも成り立っていた
        if any(isinstance(x, s.Index) and isinstance(x.index, s.Name) and x.index.name == c.name for x in inside(g)):
            past = swap(g, lambda x: name(fresh) if isinstance(x, s.Name) and x.name == c.name else None)
            out.append(s.Quantifier("forall", [s.Range(fresh, number(0), c, NOWHERE)], past, NOWHERE))
            seen = next(x.array for x in inside(g) if isinstance(x, s.Index) and isinstance(x.index, s.Name) and x.index.name == c.name)
            after = s.Binary("+", c, number(1), NOWHERE)                                       # 後ろから見てきたとき
            out.append(s.Quantifier("forall", [s.Range(fresh, after, s.Length(seen, NOWHERE), NOWHERE)], past, NOWHERE))
        for x in [x for x in inside(g) if isinstance(x, s.Index) and unparse(x.index) == f"{c.name} - 1"][:1]:    # 1つ前を見ながら、下りてきたとき
            down = swap(g, lambda y: replace(y, index=name(fresh)) if isinstance(y, s.Index) and unparse(y.index) == f"{c.name} - 1" else None)
            out += [s.Quantifier("forall", [s.Range(fresh, c, h, NOWHERE)], down, NOWHERE)
                    for h in (s.Length(x.array, NOWHERE), *[name(n) for n in ints if n in assigned_anywhere(method) and n != c.name])]
    for g in [g for g in goals if isinstance(g, s.Compare) and len(g.ops) == 1 and all(isinstance(x, s.Contents) for x in g.operands)]:
        a, b = g.operands                                                                     # できた列と、残りの列を合わせた内容は、変わらない
        out += [compare(s.Contents(s.Binary("+", x.array, name(rest), NOWHERE), NOWHERE), "==", y) for x, y in ((a, b), (b, a))
                for rest in moving if rest in arrays and isinstance(x.array, s.Name) and x.array.name in moving and rest != x.array.name and types[rest] == types[x.array.name]]
    for g, c, x in product([g for g in goals if isinstance(g, s.Compare)], counted, [number(0), *starts]):       # 1回でも回ったあとは成り立つ
        out.append(s.Binary("||", compare(c, "==", x), g, NOWHERE))
    for c, a, b in product([c.expr for c in method.clauses if c.kind == "requires"], [n for n in moving if n in arrays], arrays):
        if a not in moving or b in moving or types[a] != types[b]:                             # 前提条件は、書きかえている配列でも成り立ったまま
            continue
        for p in parts(c):
            if any(isinstance(x, s.Name) and x.name == b for x in inside(p)):
                out.append(swap(p, lambda x: name(a) if isinstance(x, s.Name) and x.name == b else None))
    for n in [n.name for n in counted]:                                                        # 数でも同じ（始めに b を入れた値）
        b = begun(method.body, loop, n)
        if isinstance(b, s.Name) and b.name not in moving:
            out += [swap(p, lambda x: name(n) if isinstance(x, s.Name) and x.name == b.name else None)
                    for c in method.clauses if c.kind == "requires" for p in parts(c.expr) if any(isinstance(x, s.Name) and x.name == b.name for x in inside(p))]
    for q in [q for q in goals if isinstance(q, s.Quantifier) and q.kind == "forall" and len(q.ranges) == 1]:      # c から数えて残り d 個、と持つとき
        for c, d in permutations(counted, 2):
            if unparse(q.ranges[0].low) == c.name:
                end = s.Binary("+", c, d, NOWHERE)
                out += [compare(end, "<=", q.ranges[0].high), compare(end, "==", q.ranges[0].high), replace(q, ranges=[replace(q.ranges[0], low=end)])]
    asked = [x.cond for x in inside(loop.body) if isinstance(x, s.If)]
    for g, c in product([p for e in asked for p in parts(e)], counted):                        # 分かれ道の条件は、もう見た側の全部で成り立つ（反対の側では成り立たない）
        if isinstance(g, s.Compare) and len(g.ops) == 1:
            for at in {unparse(x): x for x in inside(g) if isinstance(x, s.Index) and isinstance(x.index, s.Name) and x.index.name in moving and isinstance(x.array, s.Name)}.values():
                each = swap(g, lambda x: name(fresh) if isinstance(x, s.Name) and x.name == at.index.name else None)
                no = replace(each, ops=[(OPPOSITE[each.ops[0][0]], NOWHERE)])
                out += [s.Quantifier("forall", [s.Range(fresh, low, high, NOWHERE)], e, NOWHERE) for e in (each, no)
                        for low, high in ((number(0), c), (c, s.Length(at.array, NOWHERE)), (s.Binary("+", c, number(1), NOWHERE), s.Length(at.array, NOWHERE)), *[(name(n), c) for n in outer])]     # 内側では、外側の番号から先だけ
    for q in [g for g in goals if isinstance(g, s.Quantifier) and g.kind == "forall" and len(g.ranges) == 1]:      # 「すべての」を、いちばん初めの1つだけに
        out += [swap(p, lambda x: q.ranges[0].low if isinstance(x, s.Name) and x.name == q.ranges[0].name else None) for p in parts(q.body)]
    fixed = [name(n) for n in ints if n not in moving]
    out += [compare(v, "==", s.Binary("*", c, x, NOWHERE)) for v, c, x in product(counted, counted, fixed) if v != c]     # 毎回 x ずつ足す
    whole = [*fixed, *[s.Length(name(a), NOWHERE) for a in arrays if a not in moving]]
    out += [compare(v, "==", s.Binary("*", x, s.Binary("-", y, c, NOWHERE), NOWHERE))                                       # 数えおろしながら、毎回 x ずつ足す
            for v, c in permutations(counted, 2) if any(k < 0 for k in climbs(loop.body, c.name) or []) for x in fixed for y in whole]
    held = {(x.array.name, unparse(x.index)): x for x in inside(loop.body) if isinstance(x, s.Index) and isinstance(x.array, s.Name) and x.array.name in arrays}
    out += [compare(s.Index(name(a), k, NOWHERE), "==", v) for a in sorted({a for a, _ in held} - set(moving))              # 番号と、そこの値を、いっしょに持つ
            for k, v in permutations(counted, 2) if types[a] == "seq<int>"]
    sizes = [s.Length(name(a), NOWHERE) for a in moving if a in arrays]
    out += [compare(v, "==", s.Binary("+", a, b, NOWHERE)) for v in counted + sizes for a, b in combinations(counted, 2) if v not in (a, b)]
    for call in called_in(goals):                                                             # f(n) == x * f(y) + z（残りについての値に掛けて、足していく）
        for k in [k for k, a in enumerate(call.args) if isinstance(a, s.Name) and types.get(a.name) == "int" and a.name not in moving]:
            for x, y, z in permutations(counted, 3) if len(counted) <= 5 else []:
                rest = s.Binary("*", x, replace(call, args=[y if j == k else a for j, a in enumerate(call.args)]), NOWHERE)
                out.append(compare(call, "==", s.Binary("+", rest, z, NOWHERE)))
            out += [compare(v, "==", replace(call, args=[s.Binary("+", c, number(2), NOWHERE) if j == k else a for j, a in enumerate(call.args)]))
                    for v, c in product(counted, counted) if v != c]                          # f(k)、f(k + 1)、f(k + 2) を並べて持つ
    for g in goals:                                                                           # 余り: 引いても、余りは変わらない
        if isinstance(g, s.Compare) and len(g.ops) == 1 and isinstance(g.operands[1], s.Binary) and g.operands[1].op == "%":
            out.append(compare(s.Binary("%", g.operands[0], g.operands[1].right, NOWHERE), "==", g.operands[1]))
    called = {unparse(x): x for g in goals for x in inside(g) if isinstance(x, s.Call)}.values()
    for call, c, v in product(called, steps, counted):                                        # 数えている値は、もう見たところについての関数の値
        seen = [s.Slice(x, None, c, NOWHERE) if isinstance(x, s.Name) and types.get(x.name, "").startswith("seq") else x for x in call.args]
        if seen != call.args and v != c and all(isinstance(x, s.Slice) or x.name in types for x in seen if isinstance(x, (s.Slice, s.Name))):
            out.append(compare(v, "==", replace(call, args=seen)))
    for a, b in product([n for n in moving if n in arrays], arrays):                          # まだ手を付けていないところは、もとのまま
        if types[a] == types[b] and a != b:
            i, size = fresh, s.Length(name(a), NOWHERE)
            same = compare(s.Index(name(a), name(i), NOWHERE), "==", s.Index(name(b), name(i), NOWHERE))
            between = [(c, d) for c, d in product(steps, steps) if not isinstance(c, s.Length) and {x.name for x in inside(c) if isinstance(x, s.Name)}
                       .isdisjoint(x.name for x in inside(d) if isinstance(x, s.Name))]       # 両端から進むとき: 間はまだ手つかず
            out += [s.Quantifier("forall", [s.Range(i, low, high, NOWHERE)], same, NOWHERE)
                    for low, high in [r for c in steps for r in ((number(0), c), (c, size))] + between]
    for a, b in combinations(counted, 2):                                                     # 両端から進むとき: 2つの番号の和は変わらない
        total = s.Binary("+", a, b, NOWHERE)
        out += [compare(total, "==", y) for x in limits[2:] if unparse(x) not in (a.name, b.name)
                for y in (x, s.Binary("-", x, number(1), NOWHERE), s.Binary("+", x, number(1), NOWHERE))]
    for g in list(goals):                                                                     # 答えの真偽が決まった側では、もう全体について言える
        if isinstance(g, s.Compare) and len(g.ops) == 1 and g.ops[0][0] == "==" and any(unparse(b) == unparse(x) for b in booleans for x in g.operands):
            b, whole = g.operands if unparse(g.operands[0]) in {b.name for b in booleans} else g.operands[::-1]
            if isinstance(whole, (s.Name, s.Bool)):
                continue
            for q in [whole, *rewritten(whole, method, moving, types, counted)[:60]]:
                out += [s.Binary("==>", b, q, NOWHERE), s.Binary("==>", s.Unary("!", b, NOWHERE), s.Unary("!", q, NOWHERE), NOWHERE)]
    ordered = {(x.operands[0].array.name, x.ops[0][0]) for g in goals if isinstance(g, s.Quantifier) for x in inside(g.body)     # 並んだ列を作る結果
               if isinstance(x, s.Compare) and len(x.ops) == 1 and x.ops[0][0] in ("<=", ">=", "<", ">")
               and all(isinstance(y, s.Index) and isinstance(y.array, s.Name) for y in x.operands) and len({y.array.name for y in x.operands}) == 1}
    seen_at = {unparse(x): x for x in inside(loop.body) if isinstance(x, s.Index) and isinstance(x.array, s.Name) and x.array.name not in moving
               and isinstance(x.index, s.Name) and x.index.name in moving}.values()
    for (r, op), x in product(sorted(ordered), seen_at):                                      # いちばん後ろに置いた値と、これから取る値も、その順
        if r in moving and types.get(r) == types.get(x.array.name):
            for size in [s.Length(name(r), NOWHERE), *[c for c in counted if c.name != x.index.name]]:
                last = s.Index(name(r), s.Binary("-", size, number(1), NOWHERE), NOWHERE)
                some = s.Binary("&&", compare(number(0), "<", size), compare(x.index, "<", s.Length(x.array, NOWHERE)), NOWHERE)
                out.append(s.Binary("==>", some, compare(last, op, x), NOWHERE))
    kept = {st.params[0][0]: st.values[0] for st in inside(loop.body) if isinstance(st, s.Var) and len(st.params) == len(st.values) == 1}
    for st in [x for x in inside(loop.body) if isinstance(x, s.Assign) and len(x.targets) == len(x.values)]:      # v := a[i] と取っておく値
        for v, x in zip(st.targets, st.values):
            x = kept.get(x.name, x) if isinstance(x, s.Name) else x                           # nekulo x := a[i]; … v := x;
            if isinstance(v, s.Name) and v.name in moving and isinstance(x, s.Index) and isinstance(x.array, s.Name) and x.array.name in scope:
                each = s.Index(x.array, name(fresh), NOWHERE)
                for low, high in [(number(0), c) for c in counted] + [(c, s.Length(x.array, NOWHERE)) for c in counted]:
                    span = [s.Range(fresh, low, high, NOWHERE)]
                    out += [s.Quantifier("exists", span, compare(each, "==", v), NOWHERE)]
                    out += [s.Quantifier("forall", span, compare(each, op, v), NOWHERE) for op in ("<=", ">=", "<", ">")]
                out.append(s.Quantifier("exists", [s.Range(fresh, number(0), s.Length(x.array, NOWHERE), NOWHERE)], compare(each, "==", v), NOWHERE))
    given = {}                                                                                # v := x と v := y のどちらかで決まる値は、いつも x か y
    for st in [x for x in inside(method.body) if isinstance(x, (s.Assign, s.Var)) and len(x.values) == len(x.targets if isinstance(x, s.Assign) else x.params)]:
        for v, x in zip([getattr(t, "name", None) for t in st.targets] if isinstance(st, s.Assign) else [n for n, _, _ in st.params], st.values):
            given.setdefault(v, []).append(x)
    for v in counted:
        by = list({unparse(x): x for x in given.get(v.name, [])}.values())
        if by and all(isinstance(x, s.Name) and x.name in scope for x in by):
            out += [s.Binary("||", compare(v, "==", a), compare(v, "==", b), NOWHERE) for a, b in combinations(by, 2)]
        for r in [x for x in by if isinstance(x, s.Index) and isinstance(x.array, s.Name) and x.array.name not in moving]:       # 列の終わりに足した値
            for a in [n for n in moving if n in arrays and types[n] == types.get(r.array.name)]:
                last = s.Index(name(a), s.Binary("-", s.Length(name(a), NOWHERE), number(1), NOWHERE), NOWHERE)
                out += [compare(v, "==", last), s.Binary("==>", compare(s.Length(name(a), NOWHERE), ">", number(0)), compare(v, "==", last), NOWHERE)]
    for g in [x for x in goals if isinstance(x, s.Quantifier) and x.kind == "forall" and len(x.ranges) == 2 and isinstance(x.body, s.Compare) and len(x.body.ops) == 1]:
        first, second = g.ranges                                                              # ちょうど c で終わるもののうち、いちばん大きい（小さい）値
        away = 1 if unparse(second.low) == f"{first.name} + 1" else 0 if unparse(second.low) == first.name else None
        if away is None or not any(isinstance(x, s.Call) for x in inside(g.body)):
            continue
        for c, v in permutations(counted, 2):
            here = swap(g.body, lambda x: c if isinstance(x, s.Name) and x.name == second.name else None)
            for side in (0, 1):
                if not any(isinstance(x, s.Name) and x.name == first.name for x in inside(here.operands[side])):
                    span = [replace(first, high=c if away else s.Binary("+", c, number(1), NOWHERE))]
                    out.append(s.Quantifier("forall", span, replace(here, operands=[v if k == side else x for k, x in enumerate(here.operands)]), NOWHERE))
    for g in [x for x in goals if isinstance(x, s.Quantifier) and x.kind == "forall" and len(x.ranges) == 2]:
        for e in parts(g.body):                                                               # 並べ替えの途中: いま見ているものは、そこまででいちばん大きい（小さい）
            if isinstance(e, s.Compare) and len(e.ops) == 1 and all(isinstance(x, s.Index) and isinstance(x.array, s.Name) and x.array.name in moving
                                                                    and isinstance(x.index, s.Name) for x in e.operands):
                a, b = e.operands
                each = s.Name(g.ranges[0].name, NOWHERE)
                for c in counted:
                    here, there = replace(a, index=c), replace(b, index=c)
                    out += [replace(g, ranges=[replace(g.ranges[0], high=c)], body=replace(e, operands=[replace(a, index=each), there])),
                            replace(g, ranges=[replace(g.ranges[0], low=c, high=g.ranges[1].high)], body=replace(e, operands=[here, replace(b, index=each)]))]
    called = {x.name for g in goals for x in inside(g) if isinstance(x, s.Call)}
    known = {f.name: f for f in program.items if isinstance(f, s.Function)}
    called |= {x.name for n in list(called) if n in known for x in inside(known[n].body) if isinstance(x, s.Call)}
    for f in [f for f in program.items if isinstance(f, s.Function) and f.name in called and f.result in ("int", "bool", "real")]:
        slots = []                                                                            # 数えている値は、番号を1つずらしたものも含めて、関数の値
        for p in f.params:
            if p.type == "int":
                slots.append([*(steps[:9] if sum(q.type == "int" for q in f.params) == 1 else counted), *fixed[:3]])
            else:
                slots.append([name(n) for n in scope if types[n] == p.type])
        size = 1
        for x in slots:
            size *= len(x)
        if 0 < size <= 200 and "int" in [p.type for p in f.params]:
            for args in product(*slots):
                if f.result == "bool":                                                        # 真偽も同じ。反対のこともある
                    now = s.Call(f.name, list(args), NOWHERE)
                    out += [compare(b, "==", x) for b in booleans for x in (now, s.Unary("!", now, NOWHERE))]
                    continue
                for v in counted if f.result == "int" else [name(n) for n in moving if types[n] == "real"]:
                    if v not in args:
                        same = compare(v, "==", s.Call(f.name, list(args), NOWHERE))
                        out.append(same)
                        for a in args:                                                        # 始めの1回は、まだ前の番号がない
                            if isinstance(a, s.Binary) and a.op == "-" and isinstance(a.left, s.Name):
                                out.append(s.Binary("||", compare(a.left, "==", number(0)), same, NOWHERE))
    begin = {n.name: v for n in counted if isinstance(v := begun(method.body, loop, n.name), s.Num)}     # 始めの1回だけの値
    out += [s.Binary("||", compare(name(c), "!=", begin[c]), compare(name(v), "==", begin[v]), NOWHERE) for c, v in permutations(begin, 2)]
    out += searched(method, loop, scope, moving, types, booleans)
    for p in [p for c in method.clauses if c.kind == "requires" for p in alls(program, c.expr) if isinstance(p, s.Quantifier) and p.kind == "exists"]:
        first, *more = p.ranges                                                               # あると言われた組は、まだ見ていない側にある
        out += [replace(p, ranges=[replace(first, low=c), *more]) for c in counted]
        for c, d in permutations(counted, 2):
            after = s.Binary("+", d, number(1), NOWHERE)
            out += [replace(p, ranges=[replace(first, low=c, high=h), *[replace(r, high=h) for r in more]]) for h in (d, after)]
    out += [e for e in written(loop, goals, moving, arrays, types, fresh)]
    for g in goals:
        if isinstance(g, s.Compare) and g.ops[0][0] == "==" and isinstance(g.operands[0], s.Name) and g.operands[0].name in moving:
            so_far, whole = g.operands                                                        # いまの値と残りを合わせると、いつも答え
            for a, b in product(counted, counted):
                if so_far.name not in (a.name, b.name):
                    out.append(compare(s.Binary("+", so_far, s.Binary("*", a, b, NOWHERE), NOWHERE), "==", whole))
                    out += [compare(s.Binary(op, so_far, a, NOWHERE), "==", whole) for op in "+*"]
            if isinstance(whole, s.Call):                                                     # いまの値と、残りについての関数の値を合わせると、いつも答え
                out += [compare(s.Binary(op, so_far, replace(whole, args=[c if x is y else x for x in whole.args]), NOWHERE), "==", whole)
                        for y in whole.args if isinstance(y, s.Name) and types.get(y.name) == "int" for c in counted if c != so_far for op in "+*"]
        for q in [x for x in inside(g) if isinstance(x, s.Quantifier) and len(x.ranges) == 1]:
            for call, c, v in product([x for x in inside(q.body) if isinstance(x, s.Call)], steps, counted):
                here = q.ranges[0].name
                out.append(compare(v, "==", swap(call, lambda x: c if isinstance(x, s.Name) and x.name == here else None)))
                out.append(compare(v, "==", swap(call, lambda x: c if isinstance(x, s.Binary) and x.op in "+-" and isinstance(x.left, s.Name)
                                                                 and x.left.name == here and isinstance(x.right, s.Num) else None)))
        out += [g, *rewritten(g, method, moving, types, steps, starts)]
        for call in [x for x in inside(g) if isinstance(x, s.Call)]:             # f(いまの値) == f(始めの値)
            f = next(i for i in program.items if i.name == call.name)
            choices = [[name(n) for n in scope if types[n] == p.type] for p in f.params]
            if f.result != "bool" and len(moving) and len(list(product(*choices))) <= 100:
                out += [compare(s.Call(call.name, list(args), NOWHERE), "==", call) for args in product(*choices) if list(args) != call.args]
    return out


def alls(program, e):
    """条件と、関数を中身に置きかえたもの。"""
    out, layer = [], parts(e)
    for _ in range(4):
        out += layer
        layer = [p for g in layer if (x := unfolded(program, g)) is not None for p in parts(x)]
    return out


def begun(body, loop, n):
    """くり返しのすぐ前（同じ並び）で n に入れた値。なければ None。"""
    for block in [x for x in inside(body) if isinstance(x, list) and any(y is loop for y in x)] + [body] * any(y is loop for y in body):
        for st in reversed(block[:next(k for k, y in enumerate(block) if y is loop)]):
            if isinstance(st, s.Var) and len(st.params) == len(st.values):
                found = [v for (name_, _, _), v in zip(st.params, st.values) if name_ == n]
            elif isinstance(st, s.Assign) and len(st.targets) == len(st.values):
                found = [v for t, v in zip(st.targets, st.values) if isinstance(t, s.Name) and t.name == n]
            else:
                found = []
            if found:
                return found[0]
    return None


def searched(method, loop, scope, moving, types, booleans):
    """「見つかったら抜ける」分かれ道の条件は、もう見たところのどこでも成り立たなかった。内側のくり返しで見る番号も、始まりから終わりまで並べて言う。"""
    out = []

    def limit(w, c):
        """w が c を数え上げて終わる値。"""
        for g in parts(w.cond):
            if isinstance(g, s.Compare) and len(g.ops) == 1 and isinstance(g.operands[0], s.Name) and g.operands[0].name == c and g.ops[0][0] in ("<", "!=", "<="):
                return g.operands[1] if g.ops[0][0] != "<=" else s.Binary("+", g.operands[1], number(1), NOWHERE)
        return None

    def walk(body, around, local):
        """around: loop の内側へ入ってきたくり返しの [(番号, 始まり, 終わり)]。"""
        local = dict(local)
        for st in body:
            if isinstance(st, s.Var) and len(st.params) == len(st.values):
                local.update({n: swap(v, lambda x: local.get(x.name) if isinstance(x, s.Name) else None) for (n, _, _), v in zip(st.params, st.values)})
            elif isinstance(st, s.If):
                found.append((st.cond, around, local))
                for side in (st.then, st.other or []):
                    walk(side, around, local)
            elif isinstance(st, s.While):
                for c in sorted(assigned(st.body)):
                    first, last = begun(loop.body, st, c), limit(st, c)
                    if first is not None and last is not None and set(climbs(st.body, c) or []) == {1}:
                        walk(st.body, [*around, (c, first, last)], {k: v for k, v in local.items() if k != c})
    found = []
    walk(loop.body, [], {})
    changed = assigned(loop.body)
    for c in [n for n in moving if types[n] == "int" and set(climbs(loop.body, n) or []) == {1}]:
        first = begun(method.body, loop, c)
        for cond, around, local in found[:6]:
            cond = swap(cond, lambda x: local.get(x.name) if isinstance(x, s.Name) and x.name not in scope else None)
            names = {x.name for x in inside(cond) if isinstance(x, s.Name)}
            if c not in names and not any(c in {x.name for x in inside(a) if isinstance(x, s.Name)} for a in around) or \
                    names - {c, *[a[0] for a in around]} & changed - {n for n in names if types.get(n, "").startswith("seq")}:
                continue
            taken = {*types, *names}
            new = dict(zip([c, *[a[0] for a in around]], [n for n in ("i", "u", "e", "ju", "pusi", "nete", "i_pusi", "i_nete") if n not in taken]))
            if len(new) != 1 + len(around):
                continue
            rename = lambda e: swap(e, lambda x: name(new[x.name]) if isinstance(x, s.Name) and x.name in new else None)      # noqa: E731
            no = replace(cond, ops=[(OPPOSITE[cond.ops[0][0]], NOWHERE)]) if isinstance(cond, s.Compare) and len(cond.ops) == 1 else s.Unary("!", cond, NOWHERE)
            ranges = [s.Range(new[c], first or number(0), name(c), NOWHERE), *[s.Range(new[n], rename(a), rename(b), NOWHERE) for n, a, b in around]]
            none, some = s.Quantifier("forall", ranges, rename(no), NOWHERE), s.Quantifier("exists", ranges, rename(cond), NOWHERE)
            out += [none, *[s.Binary("==>", x, y, NOWHERE) for b in booleans for x in (b, s.Unary("!", b, NOWHERE)) for y in (none, some)]]
    return out


def called_in(goals):
    return list({unparse(x): x for g in goals for x in inside(g) if isinstance(x, s.Call)}.values())


def unfolded(program, e):
    """くり返しのない関数の呼び出しを、その中身に置きかえた条件（pusitiwo(a[..i]) → epule u: 0..i { a[u] > 0 }）。呼び出しがなければ None。"""
    calls = check.reachable(program)
    simple = {f.name: f for f in program.items if isinstance(f, s.Function)
              and not any(f.name in calls.get(x.name, ()) for x in inside(f.body) if isinstance(x, s.Call))}
    if not any(isinstance(x, s.Call) and x.name in simple for x in inside(e)):
        return None

    def change(x):
        if isinstance(x, s.Call) and x.name in simple:
            f = simple[x.name]
            given = dict(zip([p.name for p in f.params], [swap(a, change) for a in x.args]))
            return trimmed(swap(f.body, lambda y: given.get(y.name) if isinstance(y, s.Name) else None))
        return None
    return swap(e, change)


def trimmed(e):
    """a[lo..hi][i] を a[lo + i] に、|a[lo..hi]| を hi - lo に。"""
    def change(x):
        if isinstance(x, (s.Index, s.Length)) and isinstance(x.array, s.Slice):
            cut = x.array
            low = None if cut.low is None or isinstance(cut.low, s.Num) and cut.low.value == "0" else cut.low
            if isinstance(x, s.Index):
                at = swap(x.index, change)
                return s.Index(cut.array, at if low is None else s.Binary("+", low, at, NOWHERE), NOWHERE)
            high = cut.high or s.Length(cut.array, NOWHERE)
            return high if low is None else s.Binary("-", high, low, NOWHERE)
        return None
    return swap(e, change)


def in_order(goal, types):
    """となりどうしの順（epule i: 1..n { a[i - 1] <= a[i] }）を、離れた2つの順にしたもの。そうでなければ None。"""
    if not (isinstance(goal, s.Quantifier) and goal.kind == "forall" and len(goal.ranges) == 1 and isinstance(goal.body, s.Compare)
            and len(goal.body.ops) == 1 and goal.body.ops[0][0] in ("<=", ">=", "<", ">")):
        return None
    (left, right), way = goal.body.operands, goal.ranges[0]
    if not all(isinstance(x, s.Index) and isinstance(x.array, s.Name) for x in (left, right)) or left.array.name != right.array.name:
        return None
    here = way.name
    if (unparse(left.index), unparse(right.index)) == (f"{here} - 1", here):
        low, high = tidy(s.Binary("-", way.low, number(1), NOWHERE)) if not isinstance(way.low, s.Num) else number(int(way.low.value) - 1), way.high
    elif (unparse(left.index), unparse(right.index)) == (here, f"{here} + 1"):
        low, high = way.low, tidy(s.Binary("+", way.high, number(1), NOWHERE))
    else:
        return None
    other = next(n for n in ("u", "ju", "pusi", "nete", "u_pusi", "u_nete") if n not in types and n != here)
    return s.Quantifier("forall", [replace(way, low=low, high=high), s.Range(other, s.Binary("+", name(here), number(1), NOWHERE), high, NOWHERE)],
                        replace(goal.body, operands=[replace(left, index=name(here)), replace(right, index=name(other))]), NOWHERE)


def joined(goals, types):
    """r == a + b の形の結果から、つなぐ途中の形（r == a、r == b）。どこまでつないだかは、rewritten が決める。"""
    out = []
    for g in goals:
        if isinstance(g, s.Compare) and len(g.ops) == 1 and g.ops[0][0] == "==" and isinstance(g.operands[0], s.Name) \
                and types.get(g.operands[0].name, "").startswith("seq"):
            e = g.operands[1]
            while isinstance(e, s.Binary) and e.op == "+":
                out.append(compare(g.operands[0], "==", e.left))
                e = e.left
    return out


def pointwise(goal, types):
    """配列の等しさ（a == b + [x] など）を、長さと、要素ごとの等しさにしたもの。"""
    if not (isinstance(goal, s.Compare) and len(goal.ops) == 1 and goal.ops[0][0] == "=="):
        return []

    def pieces(e):
        return pieces(e.left) + pieces(e.right) if isinstance(e, s.Binary) and e.op == "+" else [e]
    whole, other = goal.operands if isinstance(goal.operands[0], s.Name) else goal.operands[::-1]
    each = pieces(other)
    if not isinstance(whole, s.Name) or not types.get(whole.name, "").startswith("seq") \
            or not all(isinstance(x, (s.Array, s.Slice)) or isinstance(x, s.Name) and types.get(x.name, "").startswith("seq") for x in each):
        return []
    free = next(n for n in ("u", "ju", "pusi", "nete", "u_pusi", "u_nete") if n not in types)
    out, before = [], None
    for x in each:
        size = number(len(x.items)) if isinstance(x, s.Array) else s.Length(x, NOWHERE)
        if isinstance(x, s.Array):
            for k, item in enumerate(x.items):
                at = number(k) if before is None else before if k == 0 else s.Binary("+", before, number(k), NOWHERE)
                out.append(compare(s.Index(whole, at, NOWHERE), "==", item))
        else:
            at = name(free) if before is None else s.Binary("+", name(free), before, NOWHERE)
            source, start = (x.array, x.low) if isinstance(x, s.Slice) else (x, None)
            here = name(free) if start is None or isinstance(start, s.Num) and start.value == "0" else s.Binary("+", name(free), start, NOWHERE)
            if isinstance(x, s.Slice):
                high = x.high or s.Length(source, NOWHERE)
                size = high if here == name(free) else s.Binary("-", high, start, NOWHERE)
            out.append(s.Quantifier("forall", [s.Range(free, number(0), size, NOWHERE)],
                                    compare(s.Index(whole, at, NOWHERE), "==", s.Index(source, here, NOWHERE)), NOWHERE))
        before = size if before is None else s.Binary("+", before, size, NOWHERE)
    return [compare(s.Length(whole, NOWHERE), "==", before), *out]


def written(loop, goals, moving, arrays, types, fresh):
    """配列の要素を1つずつ書いていくくり返し: 「もう書いたところ」では結果の条件が成り立ち、「まだのところ」はもとのまま。

    どこがもう書いたところかは、代入の左側の番号が、くり返しで増えるか減るかから決める（a[i] と a[n - i - 1] の両方でも）。"""
    out = []
    for a in [n for n in moving if n in arrays]:
        places = {}
        for st in [x for x in inside(loop.body) if isinstance(x, s.Assign)]:
            for t, v in zip(st.targets, st.values if len(st.values) == len(st.targets) else []):
                if isinstance(t, s.Index) and isinstance(t.array, s.Name) and t.array.name == a and isinstance(t.index, s.Name) \
                        and {x.name for x in inside(v) if isinstance(x, s.Name) and x.name in moving} == {t.index.name}:       # a[i] := （i だけで決まる値）
                    put = compare(s.Index(name(a), name(fresh), NOWHERE), "==",
                                  swap(v, lambda x: name(fresh) if isinstance(x, s.Name) and x.name == t.index.name else None))
                    out += [s.Quantifier("forall", [s.Range(fresh, low, high, NOWHERE)], put, NOWHERE)
                            for low, high in ((number(0), t.index), (s.Binary("+", t.index, number(1), NOWHERE), s.Length(name(a), NOWHERE)))]
            for t in st.targets:
                if isinstance(t, s.Index) and isinstance(t.array, s.Name) and t.array.name == a:
                    way = heading(t.index, loop, moving, types)
                    if way:
                        places[unparse(t.index)] = t.index, way
        if not places:
            continue

        def past(e, places=tuple(places.values())):
            """番号 e は、もう書いたところか。"""
            found = [compare(e, "<" if way > 0 else ">", at) for at, way in places]
            return found[0] if len(found) == 1 else s.Binary("||", *found[:2], NOWHERE)

        def later(e, places=tuple(places.values())):
            found = [compare(e, ">=" if way > 0 else "<=", at) for at, way in places]
            return found[0] if len(found) == 1 else s.Binary("&&", *found[:2], NOWHERE)
        for q in [q for g in goals for q in inside(g) if isinstance(q, s.Quantifier) and q.kind == "forall"]:
            bound = {r.name for r in q.ranges}
            for at in {unparse(x.index): x.index for x in inside(q.body) if isinstance(x, s.Index) and isinstance(x.array, s.Name) and x.array.name == a
                       and any(isinstance(y, s.Name) and y.name in bound for y in inside(x.index))}.values():
                if q in goals:
                    out.append(replace(q, body=s.Binary("==>", past(at), q.body, NOWHERE)))
        for b in [b for b in arrays if b != a and types[b] == types[a]]:
            same = compare(s.Index(name(a), name(fresh), NOWHERE), "==", s.Index(name(b), name(fresh), NOWHERE))
            out.append(s.Quantifier("forall", [s.Range(fresh, number(0), s.Length(name(a), NOWHERE), NOWHERE)],
                                    s.Binary("==>", later(name(fresh)), same, NOWHERE), NOWHERE))
    return out


def heading(e, loop, moving, types):
    """番号の式が、くり返しのたびに増えるなら 1、減るなら -1、分からなければ 0。"""
    def signs(x, sign):
        if isinstance(x, s.Name):
            return [(x.name, sign)] if x.name in moving else []
        if isinstance(x, s.Binary) and x.op in "+-":
            return signs(x.left, sign) + signs(x.right, sign if x.op == "+" else -sign)
        if isinstance(x, (s.Num, s.Length)):
            return []
        return [(None, 0)] if any(isinstance(y, s.Name) and y.name in moving for y in inside(x)) else []
    found = signs(e, 1)
    if len(found) != 1 or found[0][0] is None or types[found[0][0]] != "int":
        return 0
    n, sign = found[0]
    by = climbs(loop.body, n)
    return sign if by and all(k > 0 for k in by) else -sign if by and all(k < 0 for k in by) else 0


def before_tail(program, method, loop, goal):
    """goal と、goal をくり返しの直後の言い方に直したもの（そのあとの代入を、逆向きにたどって入れる）。直せなければ goal だけ。"""
    methods = {i.name for i in program.items if isinstance(i, s.Method)}

    def back(body, goals):
        for st in reversed(body):
            if isinstance(st, (s.Assert, s.Print)):
                continue
            if isinstance(st, s.If):
                no = s.Unary("!", st.cond, NOWHERE)
                sides = [(c, back(b or [], goals)) for c, b in ((st.cond, st.then), (no, st.other))]
                if any(g is None for _, g in sides):
                    return None
                goals = [s.Binary("==>", c, g, NOWHERE) for c, side in sides for g in side]
                continue
            names = [n for n, _, _ in st.params] if isinstance(st, s.Var) else [getattr(t, "name", None) for t in st.targets] if isinstance(st, s.Assign) else []
            if not names or None in names or len(st.values) != len(names) or any(isinstance(x, s.Call) and x.name in methods for x in inside(st.values)):
                return None
            new = dict(zip(names, st.values))
            goals = [swap(g, lambda x: new.get(x.name) if isinstance(x, s.Name) else None) for g in goals]
        return goals
    place = next((i for i, st in enumerate(method.body) if st is loop), None)
    found = back(method.body[place + 1:], [goal]) if place is not None else None
    return list({unparse(g): g for g in [goal, *(found or [])]}.values())


def tidy(e):
    """a + 1 <= b + 1 を a <= b に、a - x == b - x を a == b に、a + 1 - 1 を a に。"""
    e = swap(e, lambda x: tidy(x.left.left) if isinstance(x, s.Binary) and isinstance(x.left, s.Binary) and {x.op, x.left.op} == {"+", "-"}
             and isinstance(x.right, s.Num) and isinstance(x.left.right, s.Num) and x.right.value == x.left.right.value else None)
    if isinstance(e, s.Compare) and all(isinstance(x, s.Binary) and x.op in "+-" for x in e.operands) \
            and len({(x.op, unparse(x.right)) for x in e.operands}) == 1:
        return replace(e, operands=[x.left for x in e.operands])
    return e


def assigned_anywhere(method):
    return {n for x in inside(method.body) if isinstance(x, s.While) for n in assigned(x.body)}


def rewritten(goal, method, moving, types, steps, starts=()):
    """結果の条件の、大きさや結果の名前を、いま動いている値に置きかえたもの。2回まで重ねる。"""
    def once(e):
        names = {x.name for x in inside(e) if isinstance(x, s.Name)}
        lengths = {x.array.name for x in inside(e) if isinstance(x, s.Length) and isinstance(x.array, s.Name)}
        bound = {x.name for x in inside(e) if isinstance(x, s.Range)}
        numbers = [n for n in names if types.get(n) == "int" and n not in bound]
        old = [(lambda x, a=a: isinstance(x, s.Length) and isinstance(x.array, s.Name) and x.array.name == a) for a in lengths]
        old += [(lambda x, n=n: isinstance(x, s.Name) and x.name == n) for n in numbers]
        for match, new in product(old, steps):
            yield swap(e, lambda x: new if match(x) else None)                   # 全部
            for side in ("low", "high"):                                         # 範囲の片方だけ
                yield swap(e, lambda x: replace(x, **{side: swap(getattr(x, side), lambda y: new if match(y) else None)})
                           if isinstance(x, s.Range) else None)
        for c in [*steps, *starts]:                                              # 数えおろすとき: 始まりを、いま動いている値に
            yield swap(e, lambda x: replace(x, low=c) if isinstance(x, s.Range) and isinstance(x.low, s.Num) else None)
        for c in steps:                                                          # f(a, 0) のように、数で始まりを渡している関数
            yield swap(e, lambda x: replace(x, args=[c if isinstance(y, s.Num) else y for y in x.args])
                       if isinstance(x, s.Call) and any(isinstance(y, s.Num) for y in x.args) else None)
        for a in [n for n in names if types.get(n, "").startswith("seq")]:
            for c in steps:                                                      # 配列の、もう見たところだけ
                cut = s.Slice(name(a), None, c, NOWHERE)
                yield swap(e, lambda x: replace(x, args=[cut if isinstance(y, s.Name) and y.name == a else y for y in x.args])
                           if isinstance(x, s.Call) else
                           replace(x, array=swap(x.array, lambda y: cut if isinstance(y, s.Name) and y.name == a else None))
                           if isinstance(x, s.Contents) else None)
                yield swap(e, lambda x: replace(x, operands=[cut if isinstance(y, s.Name) and y.name == a else
                                                             replace(y, right=cut) if isinstance(y, s.Binary) and y.op == "+" and isinstance(y.right, s.Name)
                                                             and y.right.name == a else y for y in x.operands])
                           if isinstance(x, s.Compare) and any(isinstance(y, s.Name) and types.get(y.name, "").startswith("seq") for y in x.operands) else None)
            for b in [n for n in moving if types[n] == types[a] and n != a]:
                yield swap(e, lambda x: name(b) if isinstance(x, s.Name) and x.name == a else None)
    seen, layer = {unparse(goal): goal}, [goal]
    for _ in range(2):
        new = []
        for e in layer:
            for x in map(tidy, once(e)):
                key = unparse(x)
                if key not in seen and not TWICE.search(key) and not SILLY.search(key) and len(seen) < 3000:
                    seen[key] = x
                    new.append(x)
        layer = new
    return list(seen.values())[1:]


# --- 2. 動かす ---

class Watcher(Runner):
    """くり返しの、条件を確かめる時点の値を集める。"""

    def __init__(self, program, watched, states):
        super().__init__(program, 20_000)
        self.watched, self.states = watched, states

    def demand(self, clauses, kind, env):
        if kind != "invariant":
            super().demand(clauses, kind, env)

    def loop(self, st, env):
        while True:
            if id(st) in self.watched:
                self.states.setdefault(id(st), []).append(dict(env))
            if not self.value(st.cond, env):
                return False
            how = self.block(st.body, env)
            if how:
                return how == "return"


def watch(program, method, loops):
    """小さな引数で動かして集めた、くり返しごとの途中の値。"""
    contracts.learn(program)
    r, states, runs = random.Random(0), {}, []
    for size in contracts.SIZES[:2]:
        domains = [list(contracts.small(p.type, size)) for p in method.params]
        total = 1
        for d in domains:
            total *= len(d)
        choices = list(product(*domains)) if total <= 250 else [tuple(r.choice(d) for d in domains) for _ in range(250)]
        runs.append(choices)
    special = sorted(constants(program.items))
    runs.append([tuple(larger(p.type, r, special) for p in method.params) for _ in range(300 if special else 150)])
    for choices in runs:
        for args in choices:
            args = filled(program, method, args)
            try:
                Watcher(program, {id(st) for st in loops}, states).call(method.name, args)
            except (Violation, Undefined, Budget, TypeError):
                continue
    out = {}
    for k, v in states.items():
        inner = set.intersection(*[{n for n, x in env.items() if x is not None} for env in v])                       # くり返しの中で宣言した名前は、始めの回にはない
        out[k] = [{n: env[n] for n in env if n in inner} for env in r.sample(v, min(len(v), 300))]
    return out


def lines(states, moving, types, known=()):
    """動く整数どうしの、y == 2 * x + 1 のような関係。途中の値の2つから決め、残りの値で確かめるのは sift に任せる。"""
    out, ints = [], [n for n in moving if types[n] == "int"]
    for x, y in product(ints, ints):
        points = sorted({(env[x], env[y]) for env in states})
        pair = next(((p, q) for p, q in zip(points, points[1:]) if p[0] != q[0]), None)
        if x == y or not pair:
            continue
        (x0, y0), (x1, y1) = pair
        slope, rest = divmod(y1 - y0, x1 - x0)
        start = y0 - slope * x0
        if rest or not 0 < abs(slope) <= 10 or abs(start) > 10 and abs(start) not in known:
            continue
        right = name(x) if slope == 1 else s.Binary("*", number(slope) if slope > 0 else s.Unary("-", number(-slope), NOWHERE), name(x), NOWHERE)
        if start:
            right = s.Binary("+" if start > 0 else "-", right, number(abs(start)), NOWHERE)
        out.append(compare(name(y), "==", right))
    return out


def curves(states, moving, types, loop):
    """1つずつ増える番号 c で、6 * v == a * c * c * c + b * c * c + d * c + e のように書ける値。c が始めの6回のときの値から決める。4次まで。"""
    out, ints = [], [n for n in moving if types[n] == "int"]
    for c in [n for n in ints if set(climbs(loop.body, n) or []) == {1}]:
        for v in [n for n in ints if n != c]:
            seen = {}
            for env in states:
                seen.setdefault(env[c], set()).add(env[v])
            start = min(seen, default=0)
            at = [seen.get(start + k, ()) for k in range(6)]
            if start not in (0, 1) or any(len(x) != 1 for x in at[:5]) or len(at[5]) > 1:
                continue
            rows = [[next(iter(x)) for x in at if x]]
            while len(rows[-1]) > 1:
                rows.append([b - a for a, b in zip(rows[-1], rows[-1][1:])])
            if any(any(row) for row in rows[5:]) or len(rows) < 6 and rows[4][0] or not any(row[0] for row in rows[2:5]):   # 1次は lines が作る
                continue
            total, base, top = [Fraction(0)] * 5, [Fraction(1)], 1                           # ニュートンの式を、c の多項式に直す
            for k, row in enumerate(rows[:5]):
                total = [x + Fraction(row[0], top) * y for x, y in zip(total, [*base, *[0] * 5])]
                base = [a - (start + k) * b for a, b in zip([0, *base], [*base, 0])]
                top *= k + 1
            times = lcm(*[x.denominator for x in total])
            right, power = None, [None, name(c)]
            while len(power) < 5:
                power.append(s.Binary("*", power[-1], name(c), NOWHERE))
            for x, p in sorted(zip([int(x * times) for x in total], power), key=lambda x: x[0] < 0):
                if x:
                    term = number(abs(x)) if p is None else p if abs(x) == 1 else s.Binary("*", number(abs(x)), p, NOWHERE)
                    right = s.Binary("+" if x > 0 else "-", right or number(0), term, NOWHERE) if right or x < 0 else term
            left = name(v) if times == 1 else s.Binary("*", number(times), name(v), NOWHERE)
            out.append(compare(left, "==", right or number(0)))
    return out


def always(program, e, states):
    """どの途中の値でも成り立つか。計算が重すぎる値は、分からないので飛ばす。"""
    seen = 0
    for env in states:
        try:
            if Evaluator(program, 3_000).value(e, env) is not True:
                return False
            seen += 1
        except (Budget, TooDeep):
            continue
        except (Undefined, TypeError, KeyError):                                 # KeyError: 範囲の変数を、範囲の外に出してしまった候補
            return False
    return seen > 0


def used(program, e, states):
    """「すべての」の範囲が、どの途中の値でも空なら False。空の範囲については、何を言っても成り立ってしまう。"""
    case = e.body.left if isinstance(e.body, s.Binary) and e.body.op == "==>" else s.Bool(True, NOWHERE)
    some = replace(e, kind="exists", body=case)
    for env in states:
        try:
            if Evaluator(program, 3_000).holds([some], env):
                return True
        except Budget:
            return True
    return False


def sift(program, found, states, moving, types):
    """途中でいつも成り立つ候補だけ。動く値をでたらめにしても成り立つもの（何も言っていない）と、同じことを言う候補の多すぎる分は捨てる。"""
    shaker = Modular(program, 0, types)
    shaken = []
    for env in states[:150]:
        for _ in range(max(3, min(12, 900 // len(states)))):
            new = dict(env)
            other = shaker.random.choice(states)                                 # ほかの回の値も混ぜる。近い値だけだと、違いが出ない
            for n in moving:
                new[n] = other[n] if shaker.random.random() < 0.4 else shaker.near(env[n], new, types[n])
            shaken.append(new)
        for n in [n for n in moving if isinstance(env[n], tuple) and len(env[n]) > 1]:      # 2つの場所を入れかえたもの（内容は変わらない）
            for _ in range(3):
                i, k = shaker.random.sample(range(len(env[n])), 2)
                new = list(env[n])
                new[i], new[k] = new[k], new[i]
                shaken.append({**env, n: tuple(new)})
        for n in moving:                                                         # 1つだけを変えたもの
            shaken.append({**env, n: shaker.near(env[n], env, types[n])})

    def says(e):
        out = []
        for env in shaken:
            try:
                out.append(Evaluator(program, 3_000).value(e, env))
            except (Undefined, Budget, TypeError):
                out.append(None)
        return tuple(out)
    kept, plain = {}, set()
    for e in sorted(found, key=lambda e: (len(unparse(e)), unparse(e))):
        if isinstance(e, s.Compare) and len({unparse(x) for x in e.operands}) == 1 or not always(program, e, states):
            continue
        if isinstance(e, s.Quantifier) and e.kind == "forall" and not used(program, e, states):
            continue
        if isinstance(e, s.Quantifier) and e.kind == "forall":
            if isinstance(e.body, s.Binary) and e.body.op == "==>" and unnamed(replace(e, body=e.body.right)) in plain:
                continue                                                         # 前置きなしで成り立つなら、前置きつきは要らない
            plain.add(unnamed(e))
        meaning = says(e)
        same = kept.setdefault(meaning, [])
        if not all(v is True for v in meaning) and len(same) < ALIKE:
            same.append(e)
    chosen = [(e, meaning) for n in range(ALIKE) for meaning, same in kept.items() for e in same[n:n + 1]]
    heavy = sorted((e for e, _ in chosen if tangled(e)), key=lambda e: (sum(isinstance(x, s.Binary) for x in inside(e)), len(unparse(e))))[TANGLED:]
    chosen = [x for x in chosen if not any(x[0] is e for e in heavy)]
    chosen.sort(key=lambda x: isinstance(x[0], s.Quantifier) and x[0].kind == "forall" and rare(program, x[0], states))
    core, other, spare, true = [], [], [], [True] * len(shaken)                 # ほかの候補から（試した値の上で）出てくるものは、後回し
    rich = [any(isinstance(x, (s.Index, s.Slice, s.Quantifier, s.Call, s.Contents)) for x in inside(e)) for e, _ in chosen]
    for (e, meaning), about in sorted(zip(chosen, rich), key=lambda x: x[1]):    # 数の大小が先
        if any(t and v is not True for t, v in zip(true, meaning)):
            (other if about else core).append(e)
            true = [t and v is True for t, v in zip(true, meaning)]
        elif isinstance(e, s.Compare) and not any(isinstance(x, (s.Quantifier, s.Call, s.Contents, s.Slice)) or isinstance(x, s.Binary) and x.op not in "+-" for x in inside(e)):
            other.append(e)                                                      # 数や要素の比べ合いは、証明器の負担にならない
        else:
            spare.append(e)
    odd = [e for e in core + other + spare if isinstance(e, s.Quantifier) and e.kind == "forall" and rare(program, e, states)]
    return [(e, rank) for rank, some in enumerate((core, other, spare)) for e in some if e not in odd][:MOST - len(odd[:MOST // 4])] \
        + [(e, 3) for e in odd[:MOST // 4]]


def tangled(e):
    """「すべての」の中に「ある」があるか。証明器にいちばん重いので、似たものは、簡単なほうから少しだけ試す。"""
    return any(isinstance(x, s.Quantifier) and x.kind == "forall" and any(isinstance(y, s.Quantifier) and y.kind == "exists" for y in inside(x.body))
               for x in inside(e))


def rare(program, e, states):
    """「すべての」の範囲が、途中の値のほとんどで空か。関係のない番号どうしで区切った範囲は、そうなりやすい。"""
    case = replace(e, kind="exists", body=s.Bool(True, NOWHERE))
    seen = [v is True for v in measured(program, case, states)]
    return 6 * sum(seen) < len(seen)


# --- 3. 証明する ---

@dataclass
class Idea:
    loop: object              # くり返し（s.While）
    expr: object
    pos: Pos                  # 目印の位置（0行目。プログラムにはない）
    where: str = "invariant"  # invariant（不変条件）/ inside（本体の始めの jejo）/ before（loop に入れた文の前の jejo）/ after（くり返しのすぐ後の jejo）/ decreases（減る値）
    rank: int = 1             # 0 = 数の大小のうち、ほかから出てこないもの、2 = ほかの候補から出てきそうなもの、3 = 範囲がたいてい空のもの


def line(idea, table):
    """足す行。"""
    text = unparse(idea.expr, table)
    return f"{table[idea.where]} {text}" if idea.where in ("invariant", "decreases") else f"{table['assert']} {text};"


def early(idea):
    """もう書いてある条件より前に置くか。番号の範囲を言う条件は、それを使う条件より前に要る。配列の中身を言う条件は、その逆。"""
    return idea.where == "invariant" and not any(isinstance(x, (s.Index, s.Slice)) for x in inside(idea.expr))


def show(idea, table):
    if idea.where == "before":
        return f"{idea.loop.pos.line}行目の前に: {line(idea, table)}"
    place = {"invariant": "に", "decreases": "に", "inside": "の本体の始めに", "after": "のすぐ後に"}[idea.where]
    return f"{idea.loop.pos.line}行目の {table['while']} {place}: {line(idea, table)}"


def added(method, ideas):
    """案を書き足した手順。"""
    def change(node):
        if isinstance(node, s.While):
            new = {when: [s.Clause(i.where, placed(i.expr, i.pos), i.pos) for i in ideas if i.loop is node and early(i) == when
                          and i.where in ("invariant", "decreases")] for when in (True, False)}
            return replace(node, clauses=[*new[True], *node.clauses, *new[False]], body=[*checks(node, "inside"), *swap(node.body, change)])
        if isinstance(node, list) and any(isinstance(x, s.While) or id(x) in early_ones for x in node):
            return [y for x in node for y in (*(checks(x, "before") if id(x) in early_ones else []), swap(x, change), *(checks(x, "after") if isinstance(x, s.While) else []))]
        return None

    early_ones = {id(i.loop) for i in ideas if i.where == "before"}

    def checks(loop, where):
        return [s.Assert(placed(i.expr, i.pos), i.pos) for i in ideas if i.loop is loop and i.where == where]
    return swap(method, change)


def confirmed(program, method, ideas, table):
    """書き足したプログラムをそのまま検証して、手順と、使っている関数・手順のどれにも報告がないか。

    間違った関数を信じて通ってしまった案を、出さないため。"""
    full = replace(program, items=[added(method, ideas) if i is method else i for i in program.items])
    result = to_dafny.translate(full, table)
    with tempfile.TemporaryDirectory() as folder:
        dfy = Path(folder) / "loop.dfy"
        dfy.write_text(result.text, encoding="utf-8")
        lines = [d.line for d in dafny.verify(dfy, ["--cores", "4"]).diagnostics]
    used = {method.name} | check.reachable(full).get(method.name, set())
    return None not in lines and not any(line in range(*result.spans[n]) for n in used for line in lines)


def attempt(program, method, tries, table, slow=None):
    """案の組（tries）ごとに、書き足した手順の写しを作り、まとめて1回で検証する。

    戻り値は、組ごとの (検証を通ったか, 証明できなかった案の位置)。Dafny を起動し直すより、1回で済ませるほうがずっと速い。
    時間切れで何も分からなかったときは、位置の代わりに None。slow（一覧）には、時間切れがあったことを書き足す。"""
    copies = []
    for k, ideas in enumerate(tries):
        label = f"q'{k}"
        copy = swap(added(method, ideas), lambda x: replace(x, name=label, args=x.args) if isinstance(x, s.Call) and x.name == method.name else None)
        copies.append(replace(copy, name=label))
    result = to_dafny.translate(replace(program, items=program.items + copies), table)
    with tempfile.TemporaryDirectory() as folder:
        dfy = Path(folder) / "loop.dfy"
        dfy.write_text(result.text, encoding="utf-8")
        verdict = dafny.verify(dfy, ["--filter-symbol", "q'", "--cores", "4", "--verification-time-limit", "10", "--error-limit", "0"])
    if any(d.line is None for d in verdict.diagnostics):
        return [(False, set())] * len(tries)
    out = []
    for c in copies:
        first, last = result.spans[c.name]
        mine = [d for d in verdict.diagnostics if first <= d.line < last]
        bad = {p for p in (result.source_pos(d.line, d.character) for d in mine) if p.line == 0}
        if slow is not None and any("timed out" in d.message for d in mine):
            slow.append(c.name)
        out.append((not mine, bad or (None if any("timed out" in d.message for d in mine) else bad)))
    return out


def proven_part(program, method, ideas, table, slow=None):
    """証明できない案を捨てることを、減らなくなるまでくり返す。戻り値は (手順の検証を通ったか, 残った案)。"""
    for _ in range(15):
        [(ok, bad)] = attempt(program, method, [ideas], table, slow)
        if ok or bad == set():
            break
        if bad is None:                                      # まとめては時間切れ。1つずつ分けて頼む
            return apiece(program, method, ideas, table)
        ideas = [i for i in ideas if i.pos not in bad]
    return ok, ideas


BATCH = re.compile(r"^  Assertion batch \d+:\n    Outcome: (\w+)(.*?)(?=^  Assertion batch |^Results for |\Z)", re.M | re.S)
PLACE = re.compile(r"^      [^\n(]*\((\d+),\d+\)", re.M)


def apiece(program, method, ideas, table):
    """proven_part と同じことを、確かめる条件を1つずつ別々の問いにして行う。案が多くて、まとめると時間切れになるときのため。

    Dafny は、1つずつの証明が、どの条件を使ったかも教える。通ったら、手順の証明からたどって届く案だけを残す。"""
    label, effort = "q'0", 1
    for _ in range(15):
        if late():
            break
        copy = swap(added(method, ideas), lambda x: replace(x, name=label, args=x.args) if isinstance(x, s.Call) and x.name == method.name else None)
        result = to_dafny.translate(replace(program, items=[*program.items, replace(copy, name=label)]), table)
        with tempfile.TemporaryDirectory() as folder:
            dfy, log = Path(folder) / "loop.dfy", Path(folder) / "log.txt"
            dfy.write_text(result.text, encoding="utf-8")
            dafny.verify(dfy, ["--filter-symbol", "q'", "--cores", "4", "--verification-time-limit", str(EACH * effort), "--resource-limit", str(2_000_000 * effort), "--isolate-assertions",
                                         "--relax-definite-assignment", "--warn-redundant-assumptions", "--allow-warnings", "--log-format", f"text;LogFileName={log}"])
            text = log.read_text(encoding="utf-8") if log.exists() else ""
        if "Results for" not in text:
            break
        spots = {i.pos for i in ideas}

        def about(part):
            """そこに出てくる案の位置。"""
            return {p for p in (result.source_pos(int(n), 10**6) for n in PLACE.findall(part)) if p in spots}
        bad, tired, uses, needed, stuck, short = set(), set(), {}, set(), False, False
        for outcome, body in BATCH.findall(text):
            asked, _, rest = body.partition("Proof dependencies:")
            mine, used = about(asked), about(rest.partition("Unused by proof:")[0])
            if outcome != "Valid":
                (bad if outcome == "Invalid" else tired).update(mine)
                stuck, short = stuck or not mine and outcome == "Invalid", short or not mine and outcome != "Invalid"
            for p in mine:
                uses.setdefault(p, set()).update(used - {p})
            if not mine:
                needed |= used
        if DEBUG: print("   apiece", len(ideas), len(bad), len(tired), stuck, short, effort, flush=True)
        if tired:                                            # 力切れの案は、ほかが減れば通るかもしれない。込み入ったほうの半分だけ捨てる
            bad |= set(sorted(tired, key=lambda p: -len(unparse(next(i.expr for i in ideas if i.pos == p))))[:len(tired) // 2 + 1])
        if not bad:
            if stuck or short and effort > 1:
                break
            if short:                                        # 手順の側が力切れなら、1度だけ、力を増やしてみる
                effort = 5
                continue
            while more := set().union(*[uses.get(p, set()) for p in needed]) - needed:
                needed |= more
            return True, [i for i in ideas if i.pos in needed]
        ideas = [i for i in ideas if i.pos not in bad]
    return False, ideas


def hints(program, method, loop, scope, types):
    """配列を切り出して関数に渡すときの手がかり [(場所, 式)]。Dafny は、a[..k + 1] の始めの k 個が a[..k] と同じことを、自分では思いつかない。"""
    ensures, layer = [], [c.expr for c in method.clauses if c.kind == "ensures"]
    while layer and len(ensures) < 60:                                                        # 関数の中身も見る
        ensures += layer
        layer = [e for g in layer if (e := unfolded(program, g)) is not None]
    given = {a.name for e in ensures for x in inside(e) if isinstance(x, s.Call)
             for y in x.args for a in inside(y) if isinstance(a, s.Name) and types.get(a.name, "").startswith("seq")}
    moving = [n for n in assigned(loop.body) if n in scope]
    counters = [name(n) for n in sorted(moving) if types[n] == "int"] + [s.Length(name(n), NOWHERE) for n in sorted(moving) if types[n].startswith("seq")]
    looked = {(x.array.name, unparse(x.index)) for x in inside(loop) if isinstance(x, s.Index) and isinstance(x.array, s.Name)}
    arrays = {a for a, _ in looked}

    def pairs(names):
        """その配列を見ている番号だけ。1つも見ていなければ、全部。"""
        return [(a, c) for a, c in product(sorted(names - set(moving)), counters)
                if (a, unparse(c)) in looked or a not in arrays or not any((a, unparse(x)) in looked for x in counters)]
    out = []
    for a, c in pairs(given):
        first = s.Slice(name(a), None, c, NOWHERE)
        longer = s.Slice(name(a), None, s.Binary("+", c, number(1), NOWHERE), NOWHERE)
        out += [("inside", compare(s.Slice(longer, None, c, NOWHERE), "==", first)), ("after", compare(first, "==", name(a)))]
    compared = [x for e in ensures for x in inside(e) if isinstance(x, s.Contents)]
    mixed = {a.name for x in compared if any(not isinstance(y.array, s.Name) for y in compared)
             for a in inside(x.array) if isinstance(a, s.Name) and types.get(a.name, "").startswith("seq")}
    for a, c in pairs(mixed):                               # 内容を比べるとき: 1つ延ばすと、1つ増える
        longer = s.Slice(name(a), None, s.Binary("+", c, number(1), NOWHERE), NOWHERE)
        more = compare(longer, "==", s.Binary("+", s.Slice(name(a), None, c, NOWHERE), s.Array([s.Index(name(a), c, NOWHERE)], NOWHERE), NOWHERE))
        enough = compare(c, "<", s.Length(name(a), NOWHERE))
        out += [("inside", s.Binary("==>", enough, more, NOWHERE)), ("after", compare(s.Slice(name(a), None, c, NOWHERE), "==", name(a)))]
    several = [q for g in ensures for p in parts(g) for q in inside(p) if isinstance(q, s.Quantifier) and len(q.ranges) == 1
               and any(isinstance(x, s.Call) for x in inside(q.body))]
    spots = {}                                              # 「すべての i で f(i)」の反例が見つかった分かれ道では、いまの番号の f に触れておく
    for q, st in product(several, [x for x in loop.body if isinstance(x, s.If)]):
        for c in [c for c in counters if isinstance(c, s.Name) and any(isinstance(x, s.Name) and x.name == c.name for x in inside(st.cond))]:
            now = swap(q.body, lambda x: c if isinstance(x, s.Name) and x.name == q.ranges[0].name else None)
            no = now.operand if isinstance(now, s.Unary) and now.op == "!" else s.Unary("!", now, NOWHERE)
            bound = {r.name for x in inside(q.body) if isinstance(x, s.Quantifier) for r in x.ranges}
            if {x.name for x in inside(now) if isinstance(x, s.Name)} <= {*types, *bound}:
                spots.update({unparse(e): e for e in (s.Binary("==>", st.cond, x, NOWHERE) for x in (now, no))})
    out += [("inside", e) for e in list(spots.values())[:8]]
    return out


def splits(method, types):
    """[(文, 式)]。列を2つに切る文の前の手がかり: 切った2つをつなぐと、もとの列（a == [a[0]] + a[1..] など）。Dafny は、内容（multiset）を比べるときに要る。"""
    if not any(isinstance(x, s.Contents) or isinstance(x, s.Call) for c in method.clauses if c.kind == "ensures" for x in inside(c.expr)):
        return []
    out = {}
    for block in [x for x in inside(method.body) if isinstance(x, list)] + [method.body]:
        for st in [x for x in block if isinstance(x, (s.Assign, s.Var, s.CallStmt))]:
            for x in [x for x in inside(st) if isinstance(x, s.Slice) and isinstance(x.array, s.Name) and x.array.name in types and (x.low is None) != (x.high is None)]:
                a, at = x.array, x.low or x.high
                first, rest = s.Slice(a, None, at, NOWHERE), s.Slice(a, at, None, NOWHERE)
                found = [s.Binary("+", first, rest, NOWHERE)]
                if unparse(at) == "1":
                    found = [s.Binary("+", s.Array([s.Index(a, number(0), NOWHERE)], NOWHERE), rest, NOWHERE)]
                elif x.low is None and unparse(at) == f"|{a.name}| - 1":
                    found = [s.Binary("+", first, s.Array([s.Index(a, at, NOWHERE)], NOWHERE), NOWHERE)]
                out.update({(id(st), unparse(e)): (st, compare(a, "==", e)) for e in found})
    return list(out.values())


def measured(program, e, states):
    out = []
    for env in states[:60]:
        try:
            out.append(Evaluator(program, 3_000).value(e, env))
        except (Undefined, Budget, TooDeep, TypeError, KeyError):
            out.append(None)
    return out


def shrinking(program, method, ideas, loops, states, table):
    """くり返しが止まることを、減る値を足して証明できるか。できた案の一覧か None。Dafny が自分で思いつくのは、くり返しの条件の両側の差だけ。"""
    tries = []
    for st in loops:
        seen = states.get(id(st))
        if not seen or any(c.kind == "decreases" for c in st.clauses):
            continue
        ints = [name(n) for n in sorted(assigned(st.body)) if isinstance(seen[0].get(n), int) and not isinstance(seen[0][n], bool)]
        gaps = [s.Binary("-", *(x.operands[::-1] if x.ops[0][0] in ("<", "<=") else x.operands), NOWHERE) for x in inside(st.cond)
                if isinstance(x, s.Compare) and len(x.ops) == 1 and x.ops[0][0] in ("<", ">", "<=", ">=")]
        gaps += [s.Binary("-", *y, NOWHERE) for x in inside(st.cond) if isinstance(x, s.Compare) and len(x.ops) == 1 and x.ops[0][0] == "!="
                 for y in (x.operands[::-1], x.operands)]
        gaps = [g for g in {unparse(x): x for x in gaps}.values() if all(isinstance(v, int) and v >= -1 for v in measured(program, g, seen))]
        left = [s.Binary("+", a, b, NOWHERE) for a, b in combinations(gaps, 2)]                                 # 残りの和
        flags = [name(n) for n in sorted(assigned(st.body)) if isinstance(seen[0].get(n), bool)]                # 見つけた回は、番号が進まない
        left += [s.Binary("+", a, s.IfExpr(b, number(k), number(1 - k), NOWHERE), NOWHERE) for a in gaps[:2] for b in flags[:2] for k in (0, 1)] + gaps
        sizes = [s.Length(name(n), NOWHERE) for n in sorted(assigned(st.body)) if isinstance(seen[0].get(n), tuple)]       # 列を短くしていくとき
        for e in left + sizes + ints + [s.Binary("+", a, b, NOWHERE) for a, b in combinations(ints, 2)]:
            tries.append([*ideas, Idea(st, e, Pos(0, 10_000 + len(tries)), "decreases")])
    if not tries:
        return None
    results = attempt(program, method, tries[:12], table)
    for t, (ok, _) in zip(tries, results):
        if ok:
            return t
    # 減る値がないと、Dafny はほかの間違いを報告しない。減る値を足して初めて見つかった、証明できない案を捨てていく
    for t in [t for t, (_, bad) in zip(tries, results) if bad][:3]:
        ok, some = proven_part(program, method, t, table)
        if ok:
            return some
    return None


def ending(program, table):
    """自分を呼び出す関数・手順のうち、止まることを証明できないものに足す、減る値。{名前: [式]}。見つからないものは入れない。

    Dafny が自分で思いつくのは、引数を順に並べたものだけ。番号が配列の終わりへ進む関数では、残りの長さ（|a| - i）が要る。"""
    tries = {}
    for f in program.items:
        if not isinstance(f, (s.Function, s.Method)) or any(c.kind == "decreases" for c in f.clauses) \
                or not any(isinstance(x, s.Call) and x.name == f.name for x in inside(f.body)):
            continue
        ints = [name(p.name) for p in f.params if p.type == "int"]
        sizes = [s.Length(name(p.name), NOWHERE) for p in f.params if p.type.startswith("seq")]
        gaps = [s.Binary("-", a, b, NOWHERE) for a, b in product(sizes + ints, ints) if a is not b]
        below = [compare(x, "<", number(0)) for x in ints]                       # 負の数を、正の数に直して呼ぶとき
        size = [s.IfExpr(b, s.Unary("-", x, NOWHERE), x, NOWHERE) for b, x in zip(below, ints)]
        tries[f.name] = [[], *[[e] for e in gaps + ints + sizes], *[[s.IfExpr(b, number(1), number(0), NOWHERE), x] for b, x in zip(below, size)],
                         *[[s.Binary("+", a, b, NOWHERE)] for a, b in combinations(gaps + ints + sizes, 2)]][:24]
    if not tries:
        return {}
    copies = []
    for f in [f for f in program.items if f.name in tries]:
        for k, some in enumerate(tries[f.name]):
            label = f"q'{f.name}'{k}"
            copy = swap(f, lambda x: replace(x, name=label, args=x.args) if isinstance(x, s.Call) and x.name == f.name else None)
            copies.append(replace(copy, name=label, clauses=[*copy.clauses, *[s.Clause("decreases", e, NOWHERE) for e in some]]))
    result = to_dafny.translate(replace(program, items=program.items + copies), table)
    with tempfile.TemporaryDirectory() as folder:
        dfy = Path(folder) / "ending.dfy"
        dfy.write_text(result.text, encoding="utf-8")
        found = [d for d in dafny.verify(dfy, ["--filter-symbol", "q'", "--cores", "4", "--verification-time-limit", "10"]).diagnostics]
    if any(d.line is None for d in found):
        return {}
    bad = [d.line for d in found if "terminat" in d.message or "decreases" in d.message or "time" in d.message]
    out = {}
    for f, some in tries.items():
        good = next((e for k, e in enumerate(some) if not any(n in range(*result.spans[f"q'{f}'{k}"]) for n in bad)), None)
        if good:                                                                 # 空なら、足さなくても止まると分かる
            out[f] = good
    return out


def suggest(program, method, types, table):
    """[Idea]。書き足すと method が検証を通る。見つからなければ None。"""
    loops = [x for x in inside(method.body) if isinstance(x, s.While)]
    if late():
        return None
    states = watch(program, method, loops)
    return search(program, method, types, table, loops, states)


def late():
    return until is not None and time.monotonic() > until


def typed(program, method, ideas, table):
    """型の合わない候補を除く。"""
    def fine(some):
        try:
            to_dafny.translate(replace(program, items=[added(method, some) if i is method else i for i in program.items]), table)
        except LogiError:
            return False
        return True
    return ideas if fine(ideas) else [i for i in ideas if fine([i])]


def fitting(program, scope, types, found, table):
    """型の合う候補だけ（文字・分数・配列の配列があるとき。整数だけなら、作る側が型を見ている）。"""
    if {types[n] for n in scope} <= {"int", "bool", "seq<int>", "seq<bool>"}:
        return found
    t = to_dafny.Translator(program, table)
    t.items = {i.name: i for i in program.items}
    out = []
    for e in found:
        t.vars = {n: (types[n], False) for n in scope}
        try:
            t.want(e, "bool", "条件")
            out.append(e)
        except LogiError:
            continue
    return out


def search(program, method, types, table, loops, states):
    ideas = []
    for st in loops:
        if id(st) not in states:
            continue
        scope = [n for n, v in states[id(st)][0].items() if v is not None]
        moving = sorted(n for n in assigned(st.body) if n in scope)
        found = {unnamed(e): e for e in candidates(program, method, st, scope, types) + lines(states[id(st)], moving, types, constants(program.items))
                 + curves(states[id(st)], moving, types, st)}
        said = {unnamed(c.expr) for c in st.clauses}
        fine = fitting(program, scope, types, [e for k, e in found.items() if k not in said], table)
        asked = {unnamed(p) for c in method.clauses if c.kind == "ensures" for p in parts(c.expr)}       # 結果の条件そのままのものは、先に試す
        for e, rank in sift(program, fine, states[id(st)], moving, types):
            ideas.append(Idea(st, e, Pos(0, len(ideas) + 1), rank=min(rank, 1) if unnamed(e) in asked else rank))
        have = {unnamed(i.expr): i for i in ideas if i.loop is st and i.where == "invariant"}
        for i in [i for i in ideas if i.where == "invariant" and i.loop is not st and i.rank < 2 and any(x is st for x in inside(i.loop.body))]:
            names = {x.name for x in inside(i.expr) if isinstance(x, s.Name)}               # 外側の条件は、内側で配列を書きかえている間も、たいてい成り立っている
            if names & set(moving) and unnamed(i.expr) in have:
                have[unnamed(i.expr)].rank = min(have[unnamed(i.expr)].rank, 1)
            elif names & set(moving) and always(program, i.expr, states[id(st)]):
                ideas.append(Idea(st, i.expr, Pos(0, len(ideas) + 1), rank=1))
        for where, e in hints(program, method, st, scope, types):
            ideas.append(Idea(st, e, Pos(0, len(ideas) + 1), where))
    ideas += [Idea(st, e, Pos(0, len(ideas) + k), "before") for k, (st, e) in enumerate(splits(method, types), 1)]
    if not ideas:
        return None
    ideas = typed(program, method, ideas, table)
    ideas.sort(key=lambda i: i.rank)                                    # 範囲を言うものを先に
    whole, usual, needed = len(ideas), sum(i.rank < 3 for i in ideas), sum(i.rank < 2 for i in ideas)
    short = sorted(ideas, key=lambda i: len(unparse(i.expr)))                    # 優先順位が外れたときのために、短い順でも試す
    tries = [ideas[:n] for n in dict.fromkeys((needed, whole, usual, whole // 2, whole // 4))] + [short[:whole // n] for n in (2, 4)]
    for some in tries:                                                           # 多すぎて証明器が時間切れになったら、簡単なものだけで
        if late():
            return None
        size, slow = len(some), []
        ok, some = proven_part(program, method, some, table, slow)
        if not ok:
            some = shrinking(program, method, some, loops, states, table)
        if some is not None:
            ideas = some
            break
        if size == whole and not slow:                                           # 時間切れなしに、全部でもだめなら、減らしてもだめ
            return None
    else:
        return None
    if len(ideas) > 25:                                                          # 証明が使った案だけに、まとめて減らしてから、1つずつ
        ok, some = apiece(program, method, ideas, table)
        if ok and attempt(program, method, [some], table)[0][0]:
            ideas = some
    ideas = fewer(program, method, ideas, table)
    return ideas if confirmed(program, method, ideas, table) else None


# --- 4. 減らす ---

def fewer(program, method, ideas, table):
    """なくても通る案を捨てる。後ろ（込み入ったもの）から順に、続けて何個まで捨てられるかを1回で調べる。捨てられなかった1つは、要るもの。"""
    def kept(some):
        chosen = {i.pos for i in some}
        return [i for i in ideas if i.pos in chosen]
    needed, rest = [], ideas[::-1]
    while rest:
        most = len(rest)
        sizes = sorted({most, *(range(1, most + 1) if most <= 24 else (most * k // 24 for k in range(1, 25)))})
        tries = [needed + rest[k:] for k in sizes]
        fine = [k for k, (ok, _) in zip(sizes, attempt(program, method, [kept(t) for t in tries], table)) if ok]
        cut = max(fine, default=0)
        rest = rest[cut:]
        if rest and cut + 1 in sizes:
            needed.append(rest.pop(0))
        elif rest and not cut:                                   # 大きくまとめては捨てられない。小さく分けて、もう一度
            short = rest[:sizes[0]]
            fine = attempt(program, method, [kept(needed + rest[k:]) for k in range(1, len(short) + 1)], table)
            cut = max([k for k, (ok, _) in enumerate(fine, 1) if ok], default=0)
            rest = rest[cut:]
            needed.append(rest.pop(0)) if rest else None
    return kept(needed)
