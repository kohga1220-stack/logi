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
import tempfile
from dataclasses import dataclass, replace
from itertools import product
from pathlib import Path

from . import check, contracts, dafny, to_dafny
from . import syntax as s
from .diagnose import Modular, assigned
from .diagnose import steps as climbs
from .errors import LogiError, Pos
from .evaluate import Budget, Evaluator, Runner, Undefined, Violation
from .unparse import unparse

NOWHERE = Pos(0, 0)
ALIKE = 4                  # 同じことを言っていそうな候補を、いくつまで残すか（試した値では同じでも、本当は違うことがある）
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


# --- 1. 作る ---

def candidates(program, method, loop, scope, types):
    """loop の不変条件の候補。scope は、くり返しの前から見える名前。"""
    moving = sorted(n for n in assigned(loop.body) if n in scope)
    ints, arrays = ([n for n in scope if types[n].startswith(k)] for k in ("int", "seq"))
    counters = [name(n) for n in moving if n in ints] + [s.Length(name(n), NOWHERE) for n in moving if n in arrays]
    limits = [number(0), number(1)] + [name(n) for n in ints] + [s.Length(name(a), NOWHERE) for a in arrays]
    out = []
    for g in parts(loop.cond):                                                   # くり返しの条件の、終わったときまで成り立つ形
        if isinstance(g, s.Compare):
            a, b = g.operands
            out += [compare(a, op, b) for op in {"<": ["<="], ">": [">="], "!=": ["<=", ">="]}.get(g.ops[0][0], [])]
    for c, x in product(counters, limits):
        out += [compare(c, "<=", x), compare(x, "<=", c), compare(c, "==", x)]
    for a, b in product([n for n in moving if n in arrays], arrays):
        if types[a] == types[b]:
            out += [compare(s.Contents(name(a), NOWHERE), "==", s.Contents(name(b), NOWHERE))]
    goals = [p for c in method.clauses if c.kind == "ensures" for p in parts(c.expr)]
    goals += [p.right for p in goals if isinstance(p, s.Binary) and p.op == "==>"]
    steps = [x for c in counters for x in (c, s.Binary("+", c, number(1), NOWHERE))]
    for n in [n for n in moving if types[n] == "int" and all(k < 0 for k in climbs(loop.body, n) or [0])]:       # 数えおろすとき: 済んだ数
        steps += [s.Binary("-", x, name(n), NOWHERE) for x in limits[2:] if x != name(n)]
    for g in goals:
        out += [g, *rewritten(g, method, moving, types, steps)]
        for call in [x for x in inside(g) if isinstance(x, s.Call)]:             # f(いまの値) == f(始めの値)
            f = next(i for i in program.items if i.name == call.name)
            choices = [[name(n) for n in scope if types[n] == p.type] for p in f.params]
            if len(moving) and len(list(product(*choices))) <= 100:
                out += [compare(s.Call(call.name, list(args), NOWHERE), "==", call) for args in product(*choices) if list(args) != call.args]
    return out


def tidy(e):
    """a + 1 <= b + 1 を a <= b に。"""
    if isinstance(e, s.Compare) and all(isinstance(x, s.Binary) and x.op == "+" and isinstance(x.right, s.Num) and x.right.value == "1"
                                        for x in e.operands):
        return replace(e, operands=[x.left for x in e.operands])
    return e


def rewritten(goal, method, moving, types, steps):
    """結果の条件の、大きさや結果の名前を、いま動いている値に置きかえたもの。2回まで重ねる。"""
    def once(e):
        names = {x.name for x in inside(e) if isinstance(x, s.Name)}
        lengths = {x.array.name for x in inside(e) if isinstance(x, s.Length) and isinstance(x.array, s.Name)}
        numbers = [n for n in names if types.get(n) == "int"]
        old = [(lambda x, a=a: isinstance(x, s.Length) and isinstance(x.array, s.Name) and x.array.name == a) for a in lengths]
        old += [(lambda x, n=n: isinstance(x, s.Name) and x.name == n) for n in numbers]
        for match, new in product(old, steps):
            yield swap(e, lambda x: new if match(x) else None)                   # 全部
            for side in ("low", "high"):                                         # 範囲の片方だけ
                yield swap(e, lambda x: replace(x, **{side: swap(getattr(x, side), lambda y: new if match(y) else None)})
                           if isinstance(x, s.Range) else None)
        for a in [n for n in names if types.get(n, "").startswith("seq")]:
            for c in steps:                                                      # 配列の、もう見たところだけ
                cut = s.Slice(name(a), None, c, NOWHERE)
                yield swap(e, lambda x: replace(x, args=[cut if isinstance(y, s.Name) and y.name == a else y for y in x.args])
                           if isinstance(x, s.Call) else None)
            for b in [n for n in moving if types[n] == types[a] and n != a]:
                yield swap(e, lambda x: name(b) if isinstance(x, s.Name) and x.name == a else None)
    seen, layer = {unparse(goal): goal}, [goal]
    for _ in range(2):
        new = []
        for e in layer:
            for x in map(tidy, once(e)):
                key = unparse(x)
                if key not in seen and "+ 1 + 1" not in key and len(seen) < 3000:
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
            if self.block(st.body, env):
                return True


def watch(program, method, loops):
    """小さな引数で動かして集めた、くり返しごとの途中の値。"""
    r, states = random.Random(0), {}
    for size in contracts.SIZES[:2]:
        domains = [list(contracts.small(p.type, size)) for p in method.params]
        total = 1
        for d in domains:
            total *= len(d)
        choices = list(product(*domains)) if total <= 250 else [tuple(r.choice(d) for d in domains) for _ in range(250)]
        for args in choices:
            try:
                Watcher(program, {id(st) for st in loops}, states).call(method.name, args)
            except (Violation, Undefined, Budget, TypeError):
                continue
    out = {}
    for k, v in states.items():
        inner = set.intersection(*[set(env) for env in v])                       # くり返しの中で宣言した名前は、始めの回にはない
        out[k] = [{n: env[n] for n in env if n in inner} for env in r.sample(v, min(len(v), 300))]
    return out


def sift(program, found, states, moving, types):
    """途中でいつも成り立つ候補だけ。動く値をでたらめにしても成り立つもの（何も言っていない）と、同じことを言う候補の多すぎる分は捨てる。"""
    shaker = Modular(program, 0, types)
    shaken = []
    for env in states[:150]:
        for _ in range(2):
            new = dict(env)
            for n in moving:
                if new[n] is not None:
                    new[n] = shaker.near(env[n], new, types[n])
            shaken.append(new)

    def says(e):
        out = []
        for env in shaken:
            try:
                out.append(Evaluator(program, 3_000).value(e, env))
            except (Undefined, Budget, TypeError):
                out.append(None)
        return tuple(out)
    kept = {}
    for e in sorted(found, key=lambda e: (len(unparse(e)), unparse(e))):
        try:
            if not all(Evaluator(program, 3_000).holds([e], env) for env in states):
                continue
        except (Budget, TypeError, KeyError):                                    # KeyError: 範囲の変数を、範囲の外に出してしまった候補
            continue
        meaning = says(e)
        same = kept.setdefault(meaning, [])
        if not all(v is True for v in meaning) and len(same) < ALIKE:
            same.append(e)
    return [e for n in range(ALIKE) for same in kept.values() for e in same[n:n + 1]][:MOST]


# --- 3. 証明する ---

@dataclass
class Idea:
    loop: object              # くり返し（s.While）
    expr: object
    pos: Pos                  # 目印の位置（0行目。プログラムにはない）


def added(method, ideas):
    """案を書き足した手順。"""
    def change(node):
        if isinstance(node, s.While):
            new = [s.Clause("invariant", placed(i.expr, i.pos), i.pos) for i in ideas if i.loop is node]
            return replace(node, clauses=[*new, *node.clauses], body=swap(node.body, change))
        return None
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


def attempt(program, method, tries, table):
    """案の組（tries）ごとに、書き足した手順の写しを作り、まとめて1回で検証する。

    戻り値は、組ごとの (検証を通ったか, 証明できなかった案の位置)。Dafny を起動し直すより、1回で済ませるほうがずっと速い。"""
    copies = []
    for k, ideas in enumerate(tries):
        label = f"q'{k}"
        copy = swap(added(method, ideas), lambda x: replace(x, name=label, args=x.args) if isinstance(x, s.Call) and x.name == method.name else None)
        copies.append(replace(copy, name=label))
    result = to_dafny.translate(replace(program, items=program.items + copies), table)
    with tempfile.TemporaryDirectory() as folder:
        dfy = Path(folder) / "loop.dfy"
        dfy.write_text(result.text, encoding="utf-8")
        verdict = dafny.verify(dfy, ["--filter-symbol", "q'", "--cores", "4", "--verification-time-limit", "10"])
    if any(d.line is None for d in verdict.diagnostics):
        return [(False, set())] * len(tries)
    out = []
    for c in copies:
        first, last = result.spans[c.name]
        mine = [d for d in verdict.diagnostics if first <= d.line < last]
        out.append((not mine, {p for p in (result.source_pos(d.line, d.character) for d in mine) if p.line == 0}))
    return out


def suggest(program, method, types, table):
    """[(くり返し, 式)]。書き足すと method が検証を通る。見つからなければ None。"""
    loops = [x for x in inside(method.body) if isinstance(x, s.While)]
    states, ideas = watch(program, method, loops), []
    for st in loops:
        if id(st) not in states:
            continue
        scope = [n for n, v in states[id(st)][0].items() if v is not None]
        moving = sorted(n for n in assigned(st.body) if n in scope)
        found = {unparse(e): e for e in candidates(program, method, st, scope, types)}
        said = {unparse(c.expr) for c in st.clauses}
        for e in sift(program, [e for k, e in found.items() if k not in said], states[id(st)], moving, types):
            ideas.append(Idea(st, e, Pos(0, len(ideas) + 1)))
    ideas.sort(key=lambda i: any(isinstance(x, (s.Index, s.Slice)) for x in inside(i.expr)))    # 範囲を言うものを先に
    for _ in range(15):
        [(ok, bad)] = attempt(program, method, [ideas], table)
        if ok or not bad:
            break
        ideas = [i for i in ideas if i.pos not in bad]
    if not ok:
        return None
    ideas = fewer(program, method, ideas, table)
    return [(i.loop, i.expr) for i in ideas] if confirmed(program, method, ideas, table) else None


# --- 4. 減らす ---

def fewer(program, method, ideas, table):
    """なくても通る案を捨てる。"""
    size = max(len(ideas) // 2, 1)
    while ideas:
        cuts = [ideas[i:i + size] for i in range(0, len(ideas), size)][::-1]
        tries = [[i for i in ideas if i not in cut] for cut in cuts]
        done = next((t for t, (ok, _) in zip(tries, attempt(program, method, tries, table)) if ok), None)
        if done is not None:
            ideas = done
            size = min(size, max(len(ideas) // 2, 1))
        elif size == 1:
            break
        else:
            size = (size + 1) // 2
    return ideas
