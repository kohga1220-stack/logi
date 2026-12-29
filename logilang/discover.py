"""足りない補題を、自分で考える。

「逆順の逆順は元に戻る」の証明には、「つないだものを逆順にすると…」という、もう1つの補題がいる。人は証明に行きづまってから、それを思いつく。
ここでは、逆の順にする。文に出てくる関数を組み合わせた式を、小さいものから順に作り、値を入れて動かして、いつも同じ値になる2つを「等しいらしい」とする。
短いものから証明し、証明できたものだけを補題として使えるようにして、次のもの、そして元の文に戻る。
（この考え方は、Claessen ら, 2013 の HipSpec と同じ。式を減らすやり方は、その中の QuickSpec にならった。）
"""

import random
import tempfile
from dataclasses import dataclass, field, replace
from itertools import permutations, product
from pathlib import Path

from . import check, contracts, dafny, keywords, kinds, proofs, to_dafny
from . import syntax as s
from .errors import LogiError
from .evaluate import Budget, Evaluator, Undefined
from .invariants import NOWHERE, compare, late, name
from .proofs import names, put
from .unparse import unparse

ROWS = 48                  # 1つの式に入れてみる値の組の数
SIZE, MOST = 9, 2500       # 式の大きさ（出てくる名前の数）と、作る式の数の上限
BATCH = 24                 # 1度に尋ねる補題の数
SECONDS = 4                # 1つの証明にかける時間


def size(e):
    return 1 + sum(map(size, below(e)))


def below(e):
    """すぐ下の式。"""
    if isinstance(e, (s.Call, s.Make)):
        return e.args
    if isinstance(e, s.Binary):
        return [e.left, e.right]
    if isinstance(e, s.Array):
        return e.items
    if isinstance(e, s.Length):
        return [e.array]
    return []


@dataclass
class Fact:
    """見つけた文。when のとき、いつも left == right。"""
    left: object
    right: object
    vars: list                       # [(名前, 型)]
    size: int
    when: object = None              # 前提の式。いらなければ None
    method: object = None            # 証明できたときの補題
    needs: list = field(default_factory=list)


class Explorer:
    def __init__(self, program, method, table):
        self.program, self.m, self.table = program, method, table
        self.functions = {f.name: f for f in program.items if isinstance(f, s.Function)}
        self.search = proofs.Search(program, method, {}, table)
        self.known, self.tried, self.cache, self.symbols = [], {}, {}, []
        self.used = {i.name for i in program.items} | set(table.values()) | set(keywords.load_marks().values())
        self.used |= {d.name for d in program.types} | {g for d in program.types for g in d.generic} | set(to_dafny.free_types([p.type for i in program.items for p in i.params]))
        self.used |= {p.name for i in program.items for p in i.params} | {f.name for d in program.types for f in d.forms} | {p.name for d in program.types for f in d.forms for p in f.params}

    # --- 式を作る ---
    def signature(self):
        """式の部品。[(作り方, 引数の型, 結果の型)]"""
        generic = to_dafny.free_types([p.type for p in self.m.params])
        one = generic[0] if generic else None
        todo, out = [n for n in self.search.related() if not any(c.kind == "requires" for c in self.functions[n].clauses)], []
        types = []

        def seen(t):
            if t not in types and "?" not in t:
                types.append(t)
        for n in todo:
            f = self.functions[n]
            held = to_dafny.free_types([p.type for p in f.params] + [f.result])
            inner = [one or "int"] * len(held)
            args, result = [kinds.filled(p.type, dict(zip(held, inner))) for p in f.params], kinds.filled(f.result, dict(zip(held, inner)))
            out.append((lambda a, n=n: s.Call(n, a, NOWHERE), args, result))
            for t in (*args, result):
                seen(t)
        for p in self.m.params:
            seen(p.type)
        for t in types:
            if t[0] == "@":
                for form, parts in kinds.forms(t):
                    out.append((lambda a, n=form.name: s.Make(n, a, NOWHERE), parts, t))
                    for x in parts:
                        seen(x)
            elif t[:4] == "seq<":
                out += [(lambda a: s.Array([], NOWHERE), [], t), (lambda a: s.Array(a, NOWHERE), [t[4:-1]], t), (lambda a: s.Binary("+", *a, NOWHERE), [t, t], t)]
                seen(t[4:-1])
                if any(r == "int" or "int" in a for _, a, r in out[:len(todo)]):
                    out.append((lambda a: s.Length(a[0], NOWHERE), [t], "int"))
            elif t == "int":
                out += [(lambda a: s.Num("0", NOWHERE), [], t), (lambda a: s.Num("1", NOWHERE), [], t), (lambda a: s.Binary("+", *a, NOWHERE), [t, t], t)]
        return out, types

    def terms(self):
        """[Fact]。いつも同じ値になる式の組を、短い順に。"""
        symbols, types = self.signature()
        r, free = random.Random(1), self.words(self.m.params[0].name[:2] if self.m.params else "pa")
        self.vars = {}
        for t in types:
            for _ in range(0 if t == "bool" else 3 if t[0] == "@" or t[:4] == "seq<" else 2):
                self.vars[next(free)] = t
        rows = [{v: contracts.larger(t, r) for v, t in self.vars.items()} for _ in range(ROWS)]
        self.more = [{v: contracts.larger(t, r) for v, t in self.vars.items()} for _ in range(ROWS * 4)]           # 見つけた文を、もう一度確かめる値
        machine = Evaluator(self.program, 20_000)

        def done():
            texts = [(None, a, b) for a, b in found]
            return self.facts(texts + self.guarded(reps))

        def value(e, i, parts):
            """部分の値が分かっている式の値。"""
            try:
                key = (type(e), getattr(e, "name", getattr(e, "form", getattr(e, "op", None))), *(p[i] for p in parts))
                if key not in self.cache:
                    marks = [f"x'{k}" for k in range(len(parts))]
                    self.cache[key] = machine.value(rebuilt(e, [name(m) for m in marks]), dict(zip(marks, (p[i] for p in parts))))
                    machine.budget = 20_000
                return self.cache[key]
            except (Undefined, Budget, TypeError, KeyError, RecursionError):
                return None
        reps, by, found, total = {}, {}, [], 0
        for t in types + ["bool"] * ("bool" not in types):
            by[t] = {1: []}
        for v, t in self.vars.items():
            vals = tuple(row[v] for row in rows)
            reps[t, vals] = name(v)
            by[t][1].append((name(v), vals))
        for truth in (True, False):
            reps["bool", (truth,) * ROWS] = s.Bool(truth, NOWHERE)
        for n in range(1, SIZE + 1):
            for make, args, result in symbols:
                if len(args) > n - 1 or not args and n > 1:
                    continue
                for shares in split(n - 1, len(args)):
                    for picks in product(*[by.get(t, {}).get(k, []) for t, k in zip(args, shares)]):
                        if total > MOST or late():
                            return done()
                        e, parts = make([p[0] for p in picks]), [p[1] for p in picks]
                        vals = tuple(value(e, i, parts) for i in range(ROWS))
                        if None in vals:
                            continue
                        total += 1
                        old = reps.setdefault((result, vals), e)
                        if old is not e:
                            found.append((old, e))
                        elif result != "bool":
                            by[result].setdefault(n, []).append((e, vals))
        return done()

    def words(self, base):
        """まだ使っていない名前。base のあとに音を足したもの。"""
        for tail in ("".join(p) for k in (1, 2) for p in product(["".join(q) for q in product("ptkmnslw", "aeiou")], repeat=k)):
            w = base + tail
            if w not in self.used and keywords.NAME.fullmatch(w):
                self.used.add(w)
                yield w

    def guarded(self, reps):
        """「〜のときは、いつも同じ値」。前提は、文に出てくる「はい・いいえ」の関数の式と、その反対。"""
        bools = [(vals, e) for (t, vals), e in reps.items() if t == "bool" and isinstance(e, s.Call) and size(e) <= 4]
        if not bools:
            return []
        said = {x.name for g in self.search.goals + self.search.needs for x in proofs.inside(g) if isinstance(x, s.Call)}
        guards = [(e, vals) for vals, e in bools if e.name in said or self.functions[e.name].result == "bool"][:24]
        guards = [(e, frozenset(i for i in range(ROWS) if vals[i])) for e, vals in guards] + [(s.Unary("!", e, NOWHERE), frozenset(i for i in range(ROWS) if not vals[i])) for e, vals in guards]
        out = []
        for guard, on in guards:
            if len(on) < 8:
                continue
            seen, here = {}, []
            for (t, vals), e in reps.items():
                if size(e) > (5 if t != "bool" else 6):
                    continue
                key = t, tuple(vals[i] for i in on)
                old = seen.setdefault(key, e)
                if old is not e and names(guard) <= names(old) | names(e) and unparse(e) not in unparse(guard):
                    here.append((guard, old, e))
            out += sorted(here, key=lambda x: size(x[1]) + size(x[2]))[:12]
        return out

    def held(self, e, row):
        try:
            return Evaluator(self.program, 20_000).value(e, row)
        except (Undefined, Budget, TypeError, KeyError, RecursionError):
            return None

    def facts(self, found):
        """名前の付けかえで同じになるものを除き、短い順に並べる。"""
        out, seen = [], set()
        for g, a, b in sorted(found, key=lambda x: (sum(size(y) for y in x if y is not None), size(x[2]))):
            order = list(dict.fromkeys(y.name for x in (b, a, g) if x is not None for y in proofs.inside(x) if isinstance(y, s.Name)))
            spare = {t: iter([v for v, k in self.vars.items() if k == t]) for t in self.vars.values()}
            by = {v: next(spare[self.vars[v]]) for v in order}
            g, a, b = (x if x is None else put(x, {v: name(w) for v, w in by.items()}) for x in (g, a, b))
            key = g and unparse(g), unparse(a), unparse(b)
            if key in seen or not by or not any(isinstance(x, s.Call) for e in (a, b) for x in proofs.inside(e)):
                continue
            seen |= {key, (key[0], key[2], key[1])}
            fact = Fact(a, b, [(v, self.vars[v]) for v in by.values()], sum(size(x) for x in (g, a, b) if x is not None), g)
            if self.typed(fact) and all(self.held(self.goal(fact), row) is True for row in self.more[:ROWS if g is None else None] if g is None or self.held(g, row) is True):
                out.append(fact)
        return out

    def typed(self, fact):
        """型が決まるか（空のリストだけの式のように、中の型が決まらないものは、書けない）。"""
        t = self.search.typer()
        t.vars = {v: (k, False) for v, k in fact.vars}
        try:
            return t.type_of(self.goal(fact)) == "bool"
        except LogiError:
            return False

    # --- もう分かっていることから出てくるものを除く ---
    def simple(self, e, steps=60):
        """証明できた文を、長い側から短い側への書きかえとして当てはめた形。"""
        while steps:
            new = self.once(e)
            if new is None:
                return e
            e, steps = new, steps - 1
        return e

    def once(self, e):
        for fact in [f for f in self.known if f.when is None]:
            slots = {v for v, _ in fact.vars}
            for a, b in ((fact.right, fact.left), (fact.left, fact.right)):
                by = {}
                if isinstance(a, s.Name) or not names(b) <= names(a) or not proofs.match(a, e, slots, by):
                    continue
                new = put(b, by)
                if (size(new), unparse(new)) < (size(e), unparse(e)):
                    return new
        inner = below(e)
        for i, x in enumerate(inner):
            new = self.once(x)
            if new is not None:
                return rebuilt(e, [*inner[:i], new, *inner[i + 1:]])
        return None

    def spare(self, fact):
        """もう分かっていることから、書きかえだけで出てくるか。"""
        if any(f.when is None and unparse(f.right) == unparse(fact.right) and unparse(f.left) == unparse(fact.left) for f in self.known):
            return True
        return unparse(self.simple(fact.left)) == unparse(self.simple(fact.right))

    # --- 証明する ---
    def goal(self, fact):
        if isinstance(fact.left, s.Bool):
            return fact.right if fact.left.value else s.Unary("!", fact.right, NOWHERE)
        return compare(fact.right, "==", fact.left)

    def lemma(self, fact, me):
        needs = [s.Clause("requires", fact.when, NOWHERE)] if fact.when is not None else []
        return s.Method(me, [s.Param(v, t, NOWHERE) for v, t in fact.vars], [], [*needs, s.Clause("ensures", self.goal(fact), NOWHERE)], [], NOWHERE, NOWHERE)

    def anywhere(self, facts):
        """補題を、どの値でも使う文。"""
        return [s.CallStmt(s.Call(f.method.name, [s.Any(p.type if to_dafny.free_types([p.type]) else None, NOWHERE) for p in f.method.params], NOWHERE), NOWHERE) for f in facts]

    def sets(self):
        """使う補題の組。全部と、入れかえるだけのもの（証明器が同じ所を回りやすい）を除いたもの。"""
        if not self.known:
            return [[]]
        calm = [f for f in self.known if not turning(f)]
        return [x for x in ([], self.known, calm if len(calm) < len(self.known) else None) if x is not None]

    def easy(self, m):
        return [[]]

    def hard(self, m):
        return [*[self.anywhere(x) for x in self.sets() if x], *[[*self.anywhere(self.known), *d] for d in self.descents(m)[:4]]]

    def descents(self, m):
        """自分で作った型の引数を、1つ、または2つ小さくして自分を呼ぶ文。"""
        ways = []
        for p in m.params:
            if p.type[0] == "@":
                many = len(kinds.forms(p.type)) > 1
                ways.append([(p.name, s.Is(name(p.name), form, NOWHERE) if many else None, s.Part(name(p.name), part, NOWHERE)) for form, part in kinds.recursive(p.type)])
            elif p.type[:4] == "seq<":
                ways.append([(p.name, compare(s.Length(name(p.name), NOWHERE), ">", s.Num("0", NOWHERE)), s.Slice(name(p.name), s.Num("1", NOWHERE), None, NOWHERE))])
        out = []
        for group in ways:
            if group:
                out.append([self.again(m, [w]) for w in group])
        out += [[self.again(m, [a, b]) for a, b in zip(x, y)] for i, x in enumerate(ways) for y in ways[i + 1:] if x and y]
        return out

    def again(self, m, ways):
        change = {p: e for p, _, e in ways}
        guard = proofs.both([g for _, g, _ in ways if g is not None])
        st = s.CallStmt(s.Call(m.name, [change.get(p.name, name(p.name)) for p in m.params], NOWHERE), NOWHERE)
        return s.If(guard, [st], None, NOWHERE) if guard is not None else st

    def prove(self, tries):
        """[(手順, 中身)] → 証明できたか。"""
        items, extra = [i for i in self.program.items if i.name != self.m.name], [f.method for f in self.known]
        copies = []
        for n, (m, body) in enumerate(tries):
            me = f"q'{n}"
            copies.append(replace(m, name=me, body=proofs.renamed(body, m.name, me, proofs.count(1))))
        result = to_dafny.translate(replace(self.program, items=[*items, *extra, *copies]), self.table)
        with tempfile.TemporaryDirectory() as folder:
            dfy = Path(folder) / "lemmas.dfy"
            dfy.write_text(result.text, encoding="utf-8")
            verdict = dafny.verify(dfy, ["--filter-symbol", "q'", "--cores", "4", "--verification-time-limit", str(SECONDS), "--error-limit", "1"])
        if any(d.line is None for d in verdict.diagnostics):
            return [False] * len(tries)
        bad = {d.line for d in verdict.diagnostics}
        return [not bad & set(range(*result.spans[f"q'{n}"])) for n in range(len(tries))]

    def goals(self):
        """元の文の、証明の中身の案。"""
        steps = [[call] for call in self.first] if self.first else []
        out = []
        for some in self.sets():
            if some or not self.known:
                told = self.anywhere(some)
                out += [told] + [[*told, *x] for x in steps]
        return out

    def run(self):
        """(足す補題, 中身)。見つからなければ None。"""
        if not self.search.rows or any(self.search.value(g, i) is False for g in self.search.goals for i in range(len(self.search.rows))):
            return None
        self.first = [x for x, _ in self.steps(self.search)]
        pool, free = self.terms(), self.words(self.m.name)
        waiting = []
        while (pool or waiting) and not late():
            some, late_ones, sure = [], [], self.known
            again = [f for f in waiting if self.tried.get(id(f)) != len(self.known) and not self.spare(f)][:BATCH if not pool else BATCH // 3]
            waiting = [f for f in waiting if all(f is not x for x in again)]           # 前に証明できなかったものを、増えた補題でもう一度
            while pool and len(some) + len(again) < BATCH:                                          # いま尋ねるものから出てくるものは、その答えを見てから
                f = pool.pop(0)
                self.known = sure
                if self.spare(f):
                    continue
                self.known = sure + some
                (late_ones if self.spare(f) else some).append(f)
            self.known, pool = sure, late_ones + pool
            some += again
            if not some:
                return None
            before, new = len(self.known), {}
            for stage in (self.easy, self.hard):                                       # まず、Dafny に任せるだけで通るか。通らないものだけ、手をかける
                left = [f for f in some if id(f) not in new and (stage is self.hard or id(f) not in self.tried)]
                tries = [(f, m, w) for f in left for m in [self.lemma(f, "q")] for w in stage(m)]
                for (f, m, w), ok in zip(tries, self.prove([(m, w) for _, m, w in tries]) if tries else []):
                    if ok and id(f) not in new:
                        new[id(f)] = w
                if len(new) > 2:                                                       # 使える補題が増えたら、先にそれで進む
                    break
            for f in some:
                if id(f) not in new:
                    self.tried[id(f)] = before
                    waiting.append(f)
                elif not self.spare(f):
                    me = next(free)
                    f.method = replace(self.lemma(f, me), body=proofs.renamed(new[id(f)], "q", me, proofs.count(1)))
                    self.known.append(f)
            if len(self.known) > before:
                bodies = self.goals()
                good = [b for b, ok in zip(bodies, self.prove([(self.m, b) for b in bodies])) if ok]
                if good:
                    return self.finished(min(good, key=len))
        return None

    def steps(self, search):
        """元の文で、自分を呼ぶ形。"""
        out = []
        for guard, change, falls in search.steps():
            if not falls:
                st = s.CallStmt(s.Call(self.m.name, [change.get(p, name(p)) for p in search.params], NOWHERE), NOWHERE)
                out.append((s.If(guard, [st], None, NOWHERE) if guard is not None else st, falls))
        return out[:12]

    def finished(self, body):
        """使わなくても証明できる補題を除く。残った補題の証明も、同じように短くする。"""
        methods = {f.method.name: f.method for f in self.known}
        goal = replace(self.m, body=self.shorter(self.m, body))
        todo, out = [goal], []
        while todo:
            for n in check.called(todo.pop(0).body):
                if n in methods and all(n != m.name for m in out):
                    methods[n] = replace(methods[n], body=self.shorter(methods[n], methods[n].body))
                    out.append(methods[n])
                    todo.append(methods[n])
        order = {f.method.name: i for i, f in enumerate(self.known)}
        return sorted(out, key=lambda m: order[m.name]), goal.body

    def shorter(self, m, body):
        while (n := proofs.leaves(body)) and not late():
            ways = [proofs.kept(body, set(range(n)) - {i}) for i in range(n)] if n > 2 else []           # まず、1つだけ残してみる
            ways = [[], *ways, *[proofs.kept(body, {i}) for i in range(n)]]
            good = next((w for w, ok in zip(ways, self.prove([(m, w) for w in ways])) if ok), None)
            if good is None:
                break
            body = good
        return body


def rebuilt(e, inner):
    if isinstance(e, (s.Call, s.Make)):
        return replace(e, args=list(inner))
    if isinstance(e, s.Binary):
        return replace(e, left=inner[0], right=inner[1])
    if isinstance(e, s.Array):
        return replace(e, items=list(inner))
    if isinstance(e, s.Length):
        return replace(e, array=inner[0])
    return e


def split(n, k):
    """n を、1以上の k 個に分ける。"""
    if k == 0:
        return [()] if n == 0 else []
    if k == 1:
        return [(n,)] if n >= 1 else []
    return [(a, *rest) for a in range(1, n - k + 2) for rest in split(n - a, k - 1)]


def turning(fact):
    """両側が、名前の付けかえで同じになる文（足す順を入れかえる、など）か。"""
    vars_ = [v for v, _ in fact.vars]
    here = unparse(fact.right)
    return size(fact.left) == size(fact.right) and len(vars_) <= 3 and any(unparse(put(fact.left, {a: name(b) for a, b in zip(vars_, p)})) == here for p in permutations(vars_))


def suggest(program, method, table):
    """(足す補題の行, 中身の行)。見つからなければ None。"""
    try:
        found = Explorer(program, method, table).run()
    except LogiError:
        return None
    if not found:
        return None
    out = []
    for m in found[0]:
        generic = to_dafny.free_types([p.type for p in m.params])
        params = ", ".join(f"{p.name}: {kinds.spell(p.type, table)}" for p in m.params)
        out += [f"{table['method']} {m.name}" + (f"<{', '.join(generic)}>" if generic else "") + f"({params})",
                *[f"  {table[c.kind]} {unparse(c.expr, table)}" for c in m.clauses], "{", *["  " + x for x in proofs.lines(m.body, table)], "}", ""]
    return out, proofs.lines(found[1], table)
