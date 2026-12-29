"""補題（証明のためだけの手順）の、証明の中身を探す。

補題は「どの値でも、この式が成り立つ」という文で、証明の中身がいる。人が書く証明は、だいたい次の部品でできている。
  帰納法     もっと小さい値で、自分自身を呼ぶ。どう小さくするかは、文に出てくる関数の定義が、自分をどう呼ぶかに合わせる
  同じ列     (sa + su)[1..] == sa[1..] + su のように、形は違うが同じ配列。証明器は、言われないと気づかないことが多い
  前の補題   先に書いた補題を、文の中の式に当てはめて呼ぶ
どの部品も、小さい値で動かして合うものだけを残し、「もし…」で囲んで足す。間違った部品は証明できないだけなので、
間違ったことが証明できるようにはならない（自分を呼ぶときに値が小さくなっているかは、Dafny が確かめる）。
"""

import random
import tempfile
from dataclasses import dataclass, field, replace
from itertools import count, islice, product
from pathlib import Path

from . import check, contracts, dafny, diagnose, kinds, to_dafny
from . import syntax as s
from .errors import LogiError, Pos
from .evaluate import Budget, Evaluator, Undefined
from .invariants import NOWHERE, compare, inside, late, name, number, parts, placed, swap
from .unparse import unparse

BOOK = 60                  # 1度に尋ねる証明の数の上限


def put(e, by):
    """名前を式に置きかえる。"""
    return swap(e, lambda x: by.get(x.name) if isinstance(x, s.Name) else None)


EXPRESSIONS = (s.Num, s.Real, s.Char, s.Text, s.Convert, s.Name, s.Call, s.Make, s.Is, s.Part, s.Unary, s.Binary, s.Compare, s.IfExpr, s.Array, s.Index,
               s.Slice, s.Update, s.Length, s.Contents)


def pieces(e):
    """式の中の、値を持つ式の全部。"""
    return [x for x in inside(e) if isinstance(x, EXPRESSIONS)]


def names(e):
    return {x.name for x in inside(e) if isinstance(x, s.Name)}


def both(conditions):
    """&& でつなぐ。同じものは1つに。なければ None。"""
    out, seen = None, set()
    for c in conditions:
        for p in parts(c) if not isinstance(c, s.Bool) else []:
            if unparse(p) not in seen:
                seen.add(unparse(p))
                out = p if out is None else s.Binary("&&", out, p, NOWHERE)
    return out


def no(e):
    if isinstance(e, s.Unary) and e.op == "!":
        return e.operand
    if isinstance(e, s.Compare) and len(e.ops) == 1:
        return replace(e, ops=[({"==": "!=", "!=": "==", "<": ">=", ">=": "<", ">": "<=", "<=": ">"}[e.ops[0][0]], NOWHERE)])
    return s.Unary("!", e, NOWHERE)


def calls_with_path(e, target, path=()):
    """式の中の、関数 target の呼び出しと、そこに来る条件。[(呼び出し, [条件])]"""
    if isinstance(e, s.IfExpr):
        return calls_with_path(e.cond, target, path) + calls_with_path(e.then, target, (*path, e.cond)) + calls_with_path(e.other, target, (*path, no(e.cond)))
    if isinstance(e, s.Binary) and e.op in ("&&", "||", "==>"):
        return calls_with_path(e.left, target, path) + calls_with_path(e.right, target, (*path, no(e.left) if e.op == "||" else e.left))
    out = [(e, list(path))] if isinstance(e, s.Call) and e.name == target else []
    if isinstance(e, s.Quantifier):
        return out
    for f in getattr(e, "__dataclass_fields__", ()):
        for x in (v if isinstance(v := getattr(e, f), (list, tuple)) else [v]):
            if hasattr(x, "__dataclass_fields__"):
                out += calls_with_path(x, target, path)
    return out


class Search:
    def __init__(self, program, method, types, table):
        self.program, self.m, self.types, self.table = program, method, types, table
        self.params = {p.name: p.type for p in method.params}
        self.functions = {f.name: f for f in program.items if isinstance(f, s.Function)}
        self.needs = [c.expr for c in method.clauses if c.kind == "requires"]
        self.goals = [c.expr for c in method.clauses if c.kind == "ensures"]
        proofs, uses = to_dafny.lemmas(program, table["main"]), check.reachable(program)         # この補題を使って証明するものは、使えない（堂々めぐりになる）
        self.lemmas = [m for m in program.items if m.name in proofs and method.name not in uses[m.name]]
        self.rows = self.samples()
        self.seen = {}

    # --- 動かして確かめる ---
    def samples(self):
        """前提条件を守る引数。小さい値と、少し大きいでたらめな値。"""
        contracts.learn(self.program)
        r, out = random.Random(0), []
        twins = [(e.operands[0].array.name, e.operands[1].array.name) for c in self.needs for e in parts(c) if isinstance(e, s.Compare) and e.ops[0][0] == "=="
                 and all(isinstance(x, s.Contents) and isinstance(x.array, s.Name) for x in e.operands)]
        choices = [list(contracts.small(t, contracts.SIZES[1]))[:60] for t in self.params.values()]
        small = [tuple(r.choice(c) for c in choices) for _ in range(400)] if len(choices) else [()]
        big = [tuple(contracts.larger(t, r) for t in self.params.values()) for _ in range(400)]
        least = [tuple(c[0] if i == j or r.random() < 0.3 else contracts.larger(t, r) for j, (c, t) in enumerate(zip(choices, self.params.values())))
                 for i in range(len(choices)) for _ in range(20)]                       # どれか1つだけが、いちばん小さい値（空の配列など）
        for args in dict.fromkeys([*least, *islice(product(*[c[:3] for c in choices]), 60), *small[:60], *big, *small]):
            env = dict(zip(self.params, diagnose.filled(self.program, self.m, args)))
            for a, b in twins:                                                         # 内容が同じ、という前提条件: 並べ替えて作る
                env[b] = tuple(r.sample(env[a], len(env[a])))
            try:
                if Evaluator(self.program, 20_000).holds(self.needs, env):
                    out.append(env)
            except Budget:
                continue
            if len(out) >= 200:
                break
        r.shuffle(out)
        return out

    def value(self, e, i):
        """i 番目の引数での値。決まらなければ None。"""
        key = unparse(e), i
        if key not in self.seen:
            try:
                self.seen[key] = Evaluator(self.program, 20_000).value(e, self.rows[i])
            except (Undefined, Budget, TypeError, KeyError, RecursionError):
                self.seen[key] = None
        return self.seen[key]

    def when(self, guard):
        """条件が成り立つ引数の番号。"""
        return [i for i in range(len(self.rows)) if guard is None or self.value(guard, i) is True]

    # --- 帰納法 ---
    def related(self):
        """文に出てくる関数と、その定義の中の関数。近い順。"""
        out = list(dict.fromkeys(x.name for e in self.goals + self.needs for x in inside(e) if isinstance(x, s.Call) and x.name in self.functions))
        for f in out:
            out += [x.name for x in inside(self.functions[f].body) if isinstance(x, s.Call) and x.name not in out]
        return list(dict.fromkeys(out))

    def used(self, f):
        """文の中での、f の呼び出し。"""
        calls = [x for e in self.goals + self.needs for x in inside(e) if isinstance(x, s.Call) and x.name == f and names(x) <= set(self.params)]
        return list({unparse(c): c for c in calls}.values())

    def steps(self):
        """[(条件の一覧, 引数の名前 → 小さくした式, 減る値の一覧)]。関数が自分を呼ぶ形に合わせる。"""
        out = []
        for f in self.related():
            f = self.functions[f]
            for call in self.used(f.name) or []:
                given = dict(zip([p.name for p in f.params], call.args))
                falls = [put(c.expr, given) for c in f.clauses if c.kind == "decreases"]
                for inner, path in calls_with_path(f.body, f.name):
                    change = {a.name: put(b, given) for a, b in zip(call.args, inner.args) if isinstance(a, s.Name) and a.name in self.params}
                    change = {k: v for k, v in change.items() if unparse(v) != k}
                    if change:
                        out.append(([put(c, given) for c in path], change, falls))
        for p, t in self.params.items():                                              # 関数に合わせられないときのための、ふつうの帰納法
            me = name(p)
            if t == "int":
                out += [([compare(me, ">", number(0))], {p: s.Binary("-", me, number(1), NOWHERE)}, [])]
                out += [([compare(me, ">", number(1))], {p: s.Binary("-", me, number(2), NOWHERE)}, []), ([compare(me, ">", number(1))], {p: s.Binary("/", me, number(2), NOWHERE)}, [])]
            elif t[:4] == "seq<":
                size = s.Length(me, NOWHERE)
                out += [([compare(size, ">", number(0))], {p: s.Slice(me, number(1), None, NOWHERE)}, []),
                        ([compare(size, ">", number(0))], {p: s.Slice(me, None, s.Binary("-", size, number(1), NOWHERE), NOWHERE)}, [])]
            elif t[0] == "@" and kinds.split(t)[0] in kinds.known:
                many = len(kinds.forms(t)) > 1
                out += [([s.Is(me, form, NOWHERE)] if many else [], {p: s.Part(me, part, NOWHERE)}, []) for form, part in kinds.recursive(t)]
        pairs = []
        for i, (c, a, d) in enumerate(out):                                           # 2つの引数を、いっしょに小さくする
            for c2, a2, d2 in out[i + 1:]:
                if not set(a) & set(a2) or all(unparse(a[k]) == unparse(a2[k]) for k in set(a) & set(a2)):
                    pairs.append((c + c2, a | a2, d or d2))
        found, seen = [], set()
        for c, a, d in out + pairs:
            args = [a.get(p, name(p)) for p in self.params]
            guard = both([*c, *[put(e, dict(zip(self.params, args))) for e in self.needs]])
            key = tuple(map(unparse, args))
            if key in seen or not self.when(guard):
                continue
            seen.add(key)
            found.append((guard, a, d))
        return found

    # --- 配列の、形の違う同じ値 ---
    def typer(self):
        t = to_dafny.Translator(self.program, self.table)
        t.items = {i.name: i for i in self.program.items}
        t.vars = {p: (k, False) for p, k in self.params.items()}
        return t

    def type_of(self, e):
        try:
            return self.typer().type_of(e)
        except LogiError:                                                              # 型の合わない案は、ただ使わない
            return None

    def fits(self, method, args):
        """補題の引数に、型が合うか。"""
        try:
            return self.typer().args(s.Call(method.name, args, NOWHERE), method) is not None
        except LogiError:
            return False

    def lists(self, change):
        """文に出てくる配列の式と、それを関数が切った式。もう一方は、小さくした引数で組み立てた式。"""
        found, cut = {}, {}
        for e in self.goals + self.needs:
            for x in inside(e):
                if isinstance(x, (s.Binary, s.Slice, s.Array, s.Update, s.Call, s.Name)) and names(x) <= set(self.params) and (self.type_of(x) or "").startswith("seq"):
                    found[unparse(x)] = x
        for f in self.related():
            f = self.functions[f]
            for call in self.used(f.name):
                given = dict(zip([p.name for p in f.params], call.args))
                for inner, _ in calls_with_path(f.body, f.name):
                    for a, b in zip(call.args, inner.args):
                        if not isinstance(a, s.Name) and (self.type_of(put(b, given)) or "").startswith("seq"):
                            cut[unparse(put(b, given))] = put(b, given)
        built = {k: v for x in found.values() for v in [x, put(x, change)] for k in [unparse(v)]}
        for x in list(found.values()):                                                 # 片方の名前だけを小さくしたもの
            for k, v in change.items():
                built.setdefault(unparse(put(x, {k: v})), put(x, {k: v}))
        for p, t in self.params.items():
            if t[:4] == "seq<" and p in change:                                       # 小さくする引数なら、空ではない
                me, size = name(p), s.Length(name(p), NOWHERE)
                last = s.Binary("-", size, number(1), NOWHERE)
                for x in (s.Binary("+", s.Array([s.Index(me, number(0), NOWHERE)], NOWHERE), s.Slice(me, number(1), None, NOWHERE), NOWHERE),
                          s.Binary("+", s.Slice(me, None, last, NOWHERE), s.Array([s.Index(me, last, NOWHERE)], NOWHERE), NOWHERE)):
                    built[unparse(x)] = x
                cut.setdefault(p, me)
        if not change:                                                                 # 帰納法の始めでは、文の中の配列そのものが、もっと簡単な形になる
            cut = {k: x for k, x in found.items() if not isinstance(x, (s.Name, s.Array))} | cut
        return list(cut.values()), list(built.values())

    def same(self, guard, change):
        """同じ値になる、形の違う配列の組。"""
        rows, out = self.when(guard), []
        cut, built = self.lists(change)
        for a in cut:
            for b in built:
                if unparse(a) != unparse(b) and rows and all(self.value(a, i) is not None and self.value(a, i) == self.value(b, i) for i in rows[:120]) and len({self.value(a, i) for i in rows[:120]}) > 1:
                    out.append(compare(a, "==", b))
        return self.useful(out)[:12]

    def opened(self, call, rows):
        """関数の呼び出しを、定義の中の、この場合に当たる側に置きかえたもの。どちらになるか決まらなければ None。"""
        f = self.functions.get(call.name)
        e = f and put(f.body, dict(zip([p.name for p in f.params], call.args)))
        while isinstance(e, s.IfExpr):
            ways = {self.value(e.cond, i) for i in rows}
            if len(ways) != 1 or None in ways:
                return None
            e = e.then if ways.pop() else e.other
        return e

    def useful(self, facts):
        """重なりと、証明したい文そのものを除く。"""
        goal = {unparse(replace(p, operands=o)) for g in self.goals for p in parts(g) if isinstance(p, s.Compare) for o in (p.operands, p.operands[::-1])}
        out, seen = [], set(goal)
        for f in facts:
            if unparse(f) not in seen:
                seen |= {unparse(f), unparse(replace(f, operands=f.operands[::-1]))}
                out.append(f)
        return out

    def regrouped(self, guard):
        """つないだ配列の、括弧の付け方を変えたもの。関数を1回ひらくと、付け方が変わることが多い。"""
        rows, out = self.when(guard)[:120], []
        for e in {unparse(x): x for g in self.goals for x in pieces(g) if isinstance(x, s.Binary) and x.op == "+" and names(x) <= set(self.params)}.values():
            if not (self.type_of(e) or "").startswith("seq") or not rows:
                continue
            opened = swap(e, lambda x: self.opened(x, rows) if isinstance(x, s.Call) else None)
            items = joined_parts(opened)
            ways = [e, opened] + [tied([tied(items[:k]), tied(items[k:])]) for k in range(1, len(items))] + [tied([x for x in items if any(self.value(x, i) != () for i in rows)] or items)]
            ways = list({unparse(w): w for w in ways}.values())
            out += [compare(ways[0], "==", w) for w in ways[1:] if all(self.value(w, i) is not None and self.value(w, i) == self.value(ways[0], i) for i in rows)]
            out += [compare(a, "==", b) for a, b in zip(ways[1:], ways[2:]) if all(self.value(a, i) is not None and self.value(a, i) == self.value(b, i) for i in rows)]
        return self.useful(out)[:10]

    # --- 前の補題 ---
    def earlier(self, change, inside_of=None):
        """前の補題の呼び出し。文の中の式と、小さくした引数での文の中の式に、補題の文を重ねてみる。"""
        terms = {unparse(x): x for g in self.goals + self.needs for e in (g, put(g, change)) for x in pieces(e) if names(x) <= set(self.params)}
        for x in list(terms.values()):                                                 # 関数を1回ひらいた中の式
            if isinstance(x, s.Call) and x.name in self.functions:
                f = self.functions[x.name]
                for y in pieces(put(f.body, dict(zip([p.name for p in f.params], x.args)))):
                    if isinstance(y, (s.Call, s.Part, s.Slice, s.Index, s.Make, s.Binary)) and names(y) <= set(self.params):
                        terms.setdefault(unparse(y), y)
        for v in change.values():
            terms.setdefault(unparse(v), v)
        out, seen = [], set()
        typed = {}
        for x in list(terms.values())[:120]:
            t = self.type_of(x)
            if t:
                typed.setdefault(t, []).append(x)
        for k in self.lemmas:
            slots = [p.name for p in k.params]
            shapes = [x for c in k.clauses if c.kind == "ensures" for x in inside(c.expr) if isinstance(x, (s.Call, s.Binary)) and names(x) & set(slots)]
            fits = []
            for shape in sorted(shapes, key=lambda x: -len(names(x))):
                for x in list(terms.values())[:120]:
                    by = {}
                    if match(shape, x, set(slots), by) and by:
                        fits.append(by)
            ways = []
            for by in fits[:40]:
                rest = [[by[p.name]] if p.name in by else typed.get(p.type, [])[:6] or [None] for p in k.params]
                ways += [w for w in list(product(*rest))[:8] if None not in w]
            ways += list(product(*[typed.get(p.type, [])[:5] for p in k.params]))[:25]
            n = 0
            for args in ways:
                key = k.name, tuple(map(unparse, args))
                if key in seen or n >= 14 or not self.fits(k, list(args)):
                    continue
                seen.add(key)
                guard = both([put(c.expr, dict(zip(slots, args))) for c in k.clauses if c.kind == "requires"])
                rows = self.when(both([inside_of, guard]) if inside_of is not None and guard is not None else guard if inside_of is None else inside_of)
                if rows and all(self.value(a, i) is not None for a in args for i in rows):
                    out.append((guard, k.name, list(args)))
                    n += 1
        return out

    # --- 組み立てて尋ねる ---
    def bodies(self):
        """[(中身, 減る値)]。見込みのある順。"""
        steps = self.steps()

        def call(who, guard, args):
            st = s.CallStmt(s.Call(who, args, NOWHERE), NOWHERE)
            return s.If(guard, [st], None, NOWHERE) if guard is not None else st

        def itself(change):
            return [change.get(p, name(p)) for p in self.params]

        def told(guard, facts):
            return [s.If(guard, [s.Assert(f, NOWHERE) for f in facts], None, NOWHERE)] if facts and guard is not None else [s.Assert(f, NOWHERE) for f in facts]
        out = [([], [])]
        single = []
        for guard, change, falls in steps:
            facts, me = self.same(guard, change) + self.regrouped(guard), call(self.m.name, guard, itself(change))
            base = told(no(guard), self.same(no(guard), {}) + self.regrouped(no(guard))) if guard is not None else []           # 帰納法の始め（空の配列など）
            single.append((guard, change, falls, [*base, *told(guard, facts)], me))
            out += [([me], falls)] + ([([*single[-1][3], me], falls)] if single[-1][3] else [])
        together = [x for x in single if not x[2]]
        if len(together) > 1:
            out.append(([x[4] for x in together[:6]], []))
            out.append(([y for x in together[:6] for y in (*x[3], x[4])], []))
        plain = self.same(None, {})
        if plain:
            out.append(([s.Assert(f, NOWHERE) for f in plain], []))
        if self.lemmas:
            before = [call(k, g, a) for g, k, a in self.earlier({})]
            out += [(before, [])] + [([b], []) for b in before[:10]]
            for guard, change, falls, facts, me in single[:12]:
                helps = [call(k, g, a) for g, k, a in self.earlier(change, guard)]
                near = [s.If(guard, helps, None, NOWHERE)] if guard is not None and helps else helps
                out += [([*facts, me, *near], falls)] + [([*x, me, h if guard is None else s.If(guard, [h], None, NOWHERE)], falls) for h in helps[:8] for x in ([], facts)]
        kept, seen = [], set()
        for body, falls in out:
            key = "\n".join(lines(body, self.table)), tuple(map(unparse, falls))
            if key not in seen:
                seen.add(key)
                kept.append((body, falls))
        return kept

    def ask(self, tries, limit=10):
        """それぞれの中身で、証明できたか。できなければ、証明できなかった「確認する」（jejo）を除いて、もう一度尋ねる。[通った中身か None]"""
        out, left = [None] * len(tries), dict(enumerate(tries))
        for _ in range(3):
            if not left or late():
                break
            for (n, t), (ok, wrong) in zip(list(left.items()), self.verify(list(left.values()), limit)):
                less = without(t[0], wrong)
                del left[n]
                if ok:
                    out[n] = t
                elif wrong and less:
                    left[n] = less, t[1]
        return out

    def verify(self, tries, limit):
        """[(証明できたか, 証明できなかった「確認する」の番号)]。番号は、前から数えて。"""
        items = [i for i in self.program.items if i.name != self.m.name]
        for n, (body, falls) in enumerate(tries):
            me = f"q'{n}"
            clauses = [c for c in self.m.clauses if c.kind != "decreases" or not falls] + [s.Clause("decreases", e, NOWHERE) for e in falls]
            items.append(s.Method(me, self.m.params, [], clauses, renamed(body, self.m.name, me, count(1)), NOWHERE, NOWHERE))
        result = to_dafny.translate(replace(self.program, items=items), self.table)
        with tempfile.TemporaryDirectory() as folder:
            dfy = Path(folder) / "proof.dfy"
            dfy.write_text(result.text, encoding="utf-8")
            verdict = dafny.verify(dfy, ["--filter-symbol", "q'", "--cores", "4", "--verification-time-limit", str(limit), "--error-limit", "0"])
        bad = verdict.diagnostics
        if any(d.line is None for d in bad):
            return [(False, set())] * len(tries)
        out = []
        for n in range(len(tries)):
            a, b = result.spans[f"q'{n}"]
            mine = [d for d in bad if a <= d.line < b]
            out.append((not mine, {p.col for p in (result.source_pos(d.line, d.character) for d in mine) if p.line == 0} - {0}))
        return out

    def run(self):
        """(中身, 減る値)。見つからなければ None。"""
        if not self.rows:                                                              # 前提条件を守る値が見つからない
            return None
        for g in self.goals:                                                           # 間違った文は、探しても証明できない
            if any(self.value(g, i) is False for i in range(len(self.rows))):
                return None
        tries = self.bodies()
        for at in range(0, len(tries), BOOK):
            if late():
                return None
            some = tries[at:at + BOOK]
            good = [t for t in self.ask(some) if t]
            if good:
                return self.shorter(min(good, key=lambda t: len(lines(t[0], self.table))))
        return None

    def shorter(self, found):
        """なくても証明できる行を除く。1行ずつ除いて通るものを集め、前からまとめて除けるところまで除く。"""
        body, falls = found
        if falls and self.verify([(body, [])], 10)[0][0]:
            falls = []
        while (n := leaves(body)) and not late():
            single = [i for i, (ok, _) in enumerate(self.verify([(kept(body, {i}), falls) for i in range(n)], 10)) if ok]
            if not single:
                break
            groups = [set(single[:k]) for k in range(len(single), 0, -1)][:40]
            body = next((kept(body, g) for g, (ok, _) in zip(groups, self.verify([(kept(body, g), falls) for g in groups], 10)) if ok), kept(body, {single[0]}))
        return body, falls


def joined_parts(e):
    return joined_parts(e.left) + joined_parts(e.right) if isinstance(e, s.Binary) and e.op == "+" else [e]


def tied(items):
    out = items[0]
    for x in items[1:]:
        out = s.Binary("+", out, x, NOWHERE)
    return out


def match(shape, x, slots, by):
    """補題の式 shape の名前 slots に、x の中の式を当てはめる。"""
    if isinstance(shape, s.Name) and shape.name in slots:
        if shape.name in by:
            return unparse(by[shape.name]) == unparse(x)
        by[shape.name] = x
        return True
    if type(shape) is not type(x):
        return False
    for f in getattr(shape, "__dataclass_fields__", ()):
        a, b = getattr(shape, f), getattr(x, f)
        if f in ("pos", "ops"):
            if f == "ops" and [o for o, _ in a] != [o for o, _ in b]:
                return False
            continue
        if isinstance(a, list):
            if len(a) != len(b) or not all(match(p, q, slots, by) for p, q in zip(a, b)):
                return False
        elif hasattr(a, "__dataclass_fields__"):
            if not match(a, b, slots, by):
                return False
        elif a != b:
            return False
    return True


def renamed(body, old, new, numbers):
    """自分を呼ぶところを、写しの名前に。「確認する」には、前から番号をつける（位置の桁に入れる）。"""
    out = []
    for st in body:
        if isinstance(st, s.CallStmt) and st.call.name == old:
            st = replace(st, call=replace(st.call, name=new))
        elif isinstance(st, s.If):
            st = replace(st, then=renamed(st.then, old, new, numbers))
        elif isinstance(st, s.Assert):
            here = Pos(0, next(numbers))
            st = s.Assert(placed(st.expr, here), here)
        out.append(st)
    return out


def without(body, wrong, numbers=None):
    """番号が wrong にある「確認する」を除いた中身。"""
    numbers, out = numbers or count(1), []
    for st in body:
        if isinstance(st, s.Assert) and next(numbers) in wrong:
            continue
        if isinstance(st, s.If):
            st = replace(st, then=without(st.then, wrong, numbers))
            if not st.then:
                continue
        out.append(st)
    return out


def leaves(body):
    """「もし」の中も数えた、文の数。"""
    return sum(leaves(st.then) if isinstance(st, s.If) else 1 for st in body)


def kept(body, gone, numbers=None):
    """番号（leaves の数え方）が gone にある文を除いた中身。"""
    numbers, out = numbers or count(0), []
    for st in body:
        if isinstance(st, s.If):
            st = replace(st, then=kept(st.then, gone, numbers))
            if st.then:
                out.append(st)
        elif next(numbers) not in gone:
            out.append(st)
    return out


def lines(body, table):
    """文の一覧 → ソースの行。"""
    out = []
    for st in body:
        if isinstance(st, s.If):
            out += [f"{table['if']} {unparse(st.cond, table)} {{", *["  " + x for x in lines(st.then, table)], "}"]
        elif isinstance(st, s.CallStmt):
            out.append(unparse(st.call, table) + ";")
        else:
            out.append(f"{table['assert']} {unparse(st.expr, table)};")
    return out


@dataclass
class Found:
    """見つけた証明。どれも、足す行の一覧。"""
    body: list
    falls: list = field(default_factory=list)      # 減る値
    lemmas: list = field(default_factory=list)     # 前に足す補題


def suggest(program, method, types, table):
    """Found。見つからなければ None。"""
    found = Search(program, method, types, table).run()
    return found and Found(lines(found[0], table), [f"{table['decreases']} {', '.join(unparse(e, table) for e in found[1])}"] if found[1] else [])
