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

from . import check, contracts, dafny, keywords, kinds, proofs, rewrite, to_dafny
from . import syntax as s
from .errors import LogiError
from .evaluate import Budget, Evaluator, Undefined
from .invariants import NOWHERE, compare, late, name
from .proofs import names, put
from .unparse import unparse

ROWS = 48                  # 1つの式に入れてみる値の組の数
SIZE, MOST = 9, 2500       # 式の大きさ（出てくる名前の数）と、作る式の数の上限
BATCH = 24                 # 1度に尋ねる補題の数
SECONDS = 2                # 1つの証明にかける時間


def size(e):
    return 1 + (size(e.operand) if isinstance(e, s.Unary) else sum(map(size, below(e))))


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


@dataclass(eq=False)
class Fact:
    """見つけた文。when のとき、いつも left == right。"""
    left: object
    right: object
    vars: list                       # [(名前, 型)]
    size: int
    when: object = None              # 前提の式。いらなければ None
    method: object = None            # 証明できたときの補題
    needs: list = field(default_factory=list)
    hint: bool = False              # 行きづまりから作った案か
    near: bool = False              # 帰納法の仮定を前提にした案か（元の文に、いちばん近い）


class Explorer:
    def __init__(self, program, method, table):
        self.program, self.m, self.table = program, method, table
        self.functions = {f.name: f for f in program.items if isinstance(f, s.Function)}
        self.search = proofs.Search(program, method, {}, table)
        self.known, self.tried, self.cache, self.forms = [], {}, {}, {}
        self.vars, self.spare_vars = {}, {}                                            # 式を作るときの名前と、行きづまりから作る文の名前。どちらも 名前 → 型
        self.names = self.words(method.params[0].name[:2] if method.params else "pa")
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
        r = random.Random(1)
        for t in types:
            for _ in range(0 if t == "bool" else 3 if t[0] == "@" or t[:4] == "seq<" else 2):
                self.vars[next(self.names)] = t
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
        for g, a, b in sorted(found, key=lambda x: (sum(size(y) for y in x if y is not None), -len(names(x[2]) | names(x[1])), size(x[2]))):
            order = list(dict.fromkeys(y.name for x in (b, a, g) if x is not None for y in proofs.inside(x) if isinstance(y, s.Name)))
            spare = {t: iter([v for v, k in self.vars.items() if k == t]) for t in self.vars.values()}
            by = {v: next(spare[self.vars[v]]) for v in order}
            g, a, b = (x if x is None else put(x, {v: name(w) for v, w in by.items()}) for x in (g, a, b))
            key = g and unparse(g), unparse(a), unparse(b)
            if key in seen or not by or not any(isinstance(x, s.Call) for e in (a, b) for x in proofs.inside(e)):
                continue
            seen |= {key, (key[0], key[2], key[1])}
            fact = Fact(a, b, [(v, self.vars[v]) for v in by.values()], sum(size(x) for x in (g, a, b) if x is not None), g)
            if self.typed(self.goal(fact), dict(fact.vars)) and all(self.held(self.goal(fact), row) is True for row in self.more[:ROWS if g is None else None] if g is None or self.held(g, row) is True):
                out.append(fact)
        return out

    def typed(self, e, types):
        """条件の式として型が決まるか（空のリストだけの式のように、中の型が決まらないものは、書けない）。"""
        t = self.search.typer()
        t.vars = {v: (k, False) for v, k in types.items()}
        try:
            return t.type_of(e) == "bool"
        except LogiError:
            return False

    # --- もう分かっていることから出てくるものを除く ---
    def simple(self, e, steps=60):
        """関数の定義どおりに計算し、証明できた文を、長い側から短い側への書きかえとして当てはめた形。"""
        key, seen = (unparse(e), len(self.known)), set()
        if key not in self.forms:
            while steps:
                e = self.computed(e)
                new = self.once(e)
                if new is None or unparse(new) in seen:
                    break
                seen.add(unparse(new))
                e, steps = new, steps - 1
            self.forms[key] = e
        return self.forms[key]

    def computed(self, e, depth=12):
        """場合分けが、値を入れなくても決まるところまで、関数の定義をひらいた形。"""
        e = rebuilt(e, [self.computed(x, depth) for x in below(e)])
        if isinstance(e, s.Unary):
            return replace(e, operand=self.computed(e.operand, depth))
        f = self.functions.get(e.name) if isinstance(e, s.Call) else None
        if not f or not depth:
            return e
        body = reduced(f.body, dict(zip([p.name for p in f.params], e.args)))
        return e if any(isinstance(x, (s.IfExpr, s.Is, s.Part)) for x in proofs.inside(body)) else self.computed(body, depth - 1)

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
        return [[*self.anywhere(self.known), *d] for d in self.descents(m)[:4]]

    def told(self, m):
        return [self.anywhere(x) for x in self.sets() if x]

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

    def prove(self, tries, extra=None):
        """[(手順, 中身)] → 証明できたか。extra: 使ってよい補題（書いてなければ、証明できたもの全部）。"""
        items, extra = [i for i in self.program.items if i.name != self.m.name], [f.method for f in self.known] if extra is None else extra
        copies = []
        for n, (m, body) in enumerate(tries):
            me = f"q'{n}"
            copies.append(replace(m, name=me, body=proofs.renamed(body, m.name, me, proofs.count(1))))
        result = to_dafny.translate(replace(self.program, items=[*items, *extra, *copies]), self.table)
        with tempfile.TemporaryDirectory() as folder:
            dfy = Path(folder) / "lemmas.dfy"
            dfy.write_text(result.text, encoding="utf-8")
            verdict = dafny.verify(dfy, ["--filter-symbol", "q'", "--cores", "4", "--verification-time-limit", str(SECONDS), "--error-limit", "1"])
        bad = {d.line for d in verdict.diagnostics}
        fine = [not bad & set(range(*result.spans[f"q'{n}"])) for n in range(len(tries))]
        if None not in bad:
            return fine
        if all(fine) or not any(fine):
            return [False] * len(tries)
        rest = iter(self.prove([x for x, ok in zip(tries, fine) if ok], extra))          # 型の決まらない案が混ざると、全部が調べられない。除いてもう一度
        return [ok and next(rest) for ok in fine]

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
        self.first, self.free = [x for x, _ in self.steps(self.search)], self.words(self.m.name)
        return self.by_rewriting() if self.program.types else self.by_asking()

    # --- 書きかえで見込みをつけてから、Dafny に尋ねる ---
    def by_rewriting(self):
        """(足す補題, 中身) か None。自分で作った型のとき。見込みは1つ 0.01 秒ほどで分かるので、たくさんの案を試せる。"""
        self.guessed, self.book, self.stuck, self.turn, self.judged, self.tries = {}, rewrite.Book(self.functions), [], 0, {}, {}
        answer, waiting, last = self.closed(), None, {}
        if answer:
            return answer
        while not late():
            self.hints()
            f = self.next(waiting, last)
            if f is None and waiting is None:
                waiting = self.terms()                                                 # 行きづまりからの見当が尽きたら、小さい式から順に作ったものへ
                continue
            if f is None:
                if not self.asked(waiting):
                    return None
                continue
            depths = (1, 3) if f not in last else (1, 3, 5)                            # 初めは浅く。補題が増えても通らなければ、もう少し深く
            last[f] = len(self.known)
            self.tries[f] = self.tries.get(f, 0) + 1
            a, b, when = (x if x is None else rewrite.term(x) for x in (f.left, f.right, f.when))
            if when is None and self.book.normal(a)[0] == self.book.normal(b)[0]:       # もう分かっていることから出てくる
                self.dropped(f, waiting)
                continue
            got = rewrite.prove(self.book, a, b, dict(f.vars), when, self.stuck if f.hint else None, depths)
            if got is not None:
                self.dropped(f, waiting)
                self.learn(f, got)
                answer = self.closed()
                if answer:
                    return answer
        return None

    def next(self, waiting, last):
        """次に確かめる文。短い見当（補題が増えたら、もう一度）、まだ試していない見当、試した見当、まだ試していない式、試した式、の順。"""
        hints, now = sorted([f for f in self.guessed.values() if f.hint], key=lambda f: f.size + (-8 if f.near else 4 * (f.when is not None))), len(self.known)
        self.turn += 1
        ways = [(hints[:6], True), (hints[:80], False), (hints[:20], True), (waiting or [], False), (waiting or [], True)]
        if self.turn > 25 and self.turn % 4:                                           # 見当だけを追いかけて、同じ形を長くし続けることがあるので、交代で試す
            ways = ways[3:] + ways[:3]
            if waiting is None:
                return None
        for some, again in ways:
            new = next((f for f in some if (f in last and last[f] + max(1, 2 * self.tries[f] - 3) <= now if again else f not in last)), None)      # くり返し通らない見当は、補題がたまるまで待つ
            if new is not None:
                return new
        return None

    def dropped(self, f, waiting):
        f.hint = False
        if waiting:
            waiting[:] = [x for x in waiting if x is not f]

    def hints(self):
        """行きづまったところの左右を、そのまま、または共通の部分を名前に置きかえて、新しい文の案にする（Ireland & Bundy, 1996 の、失敗を手がかりにする考え方）。"""
        found, self.stuck = self.stuck, []
        for a, b, known, types, base in found if len(self.guessed) < 300 else []:
            shared = [x for x in dict.fromkeys(rewrite.inner(a)) if len(x) > 2 and x[0] != "make" and x in set(rewrite.inner(b))]
            ways = [(a, b, known)]
            for x in shared[:3]:
                ways.append(tuple(rewrite.exchanged(y, x, ("var", "'")) if not isinstance(y, list) else [rewrite.exchanged(k, x, ("var", "'")) for k in y] for y in (a, b, known)) + (x,))
            if base:                                                                   # 帰納法の仮定と共通の部分を名前にして、「〜のときは」の文にする
                whole = [x for y in (a, b) for x in rewrite.inner(y)]
                ways = [(rewrite.exchanged(a, x, ("var", "'")), rewrite.exchanged(b, x, ("var", "'")), [rewrite.exchanged(base[0], x, ("var", "'"))], x)
                        for x in dict.fromkeys(rewrite.inner(base[0])) if len(x) > 2 and x[0] == "call" and x in whole and x != base[0]][:3]
            for left, right, needs, *out in ways:
                for when in dict.fromkeys([(), *((n,) for n in needs[-3:]), tuple(needs)]):       # 前提は、要るものだけ
                    f = self.guess(left, right, when, types, *out)
                    if f is None:
                        continue
                    key = " ".join(unparse(x) for x in (f.left, f.right, f.when) if x is not None)
                    if key not in self.judged:                                         # 同じ案は、何度も出てくる
                        self.judged[key] = self.fair(f)
                        if self.judged[key]:
                            f = self.widened(f)
                            f = self.guessed.setdefault(" ".join(unparse(x) for x in (f.left, f.right, f.when) if x is not None), f)       # 前に出た案なら、そちらを使い続ける
                            f.near = f.near or bool(base) and f.when is not None
                            g = self.merged(f)
                            if g is not None:
                                self.guessed.setdefault(" ".join(unparse(x) for x in (g.left, g.right)), g).near = True
                    if self.judged[key]:
                        break

    def merged(self, f):
        """「g(a) == g(b) ならば P(a, b)」から、a と b を同じにして前提をなくした P(a, a) を作る。前提は、多くの場合これを使えば要らない。"""
        w = rewrite.term(f.when) if f.when is not None else ("",)
        if w[0] != "same":
            return None
        for one, two in [(x, y) for x, k in f.vars for y, z in f.vars if x < y and k == z]:
            left, right, *sides = (rewrite.exchanged(x, ("var", one), ("var", two)) for x in (rewrite.term(f.left), rewrite.term(f.right), *w[2:]))
            g = self.guess(left, right, (), dict(f.vars)) if left != right and sides[0] == sides[1] else None
            if g is not None and self.fair(g):
                g = self.widened(g)
                g.near = True
                return g
        return None

    def widened(self, f):
        """式の一部を名前に置きかえても成り立つなら、その広い文にする。長い式からためす。"""
        tries = 0
        while True:
            left, right, *when = (rewrite.term(x) for x in (f.left, f.right, f.when) if x is not None)
            some = [x for x in dict.fromkeys(x for y in (left, right, *when) for x in rewrite.inner(y)) if x[0] in ("make", "call") and x not in (left, right, *when)]
            for x in sorted(some, key=rewrite.weight, reverse=True):
                tries += 1
                if tries > 12:
                    return f
                now = [rewrite.exchanged(y, x, ("var", "'")) for y in (left, right, *when)]
                wide = self.guess(now[0], now[1], now[2:], dict(f.vars), x) if now[0] != now[1] else None
                if wide is not None and self.fair(wide):
                    f = wide
                    break
            else:
                return f

    def guess(self, left, right, needs, types, shared=None):
        """行きづまりの左右 → Fact。込み入ったものは None。"""
        while left[0] == right[0] == "make" and left[1] == right[1]:                   # 両側が同じ形なら、違うところだけを見る
            differ = [(x, y) for x, y in zip(left[2:], right[2:]) if x != y]
            if len(differ) != 1:
                break
            (left, right), = differ
        inside = [x for y in (left, right, *needs) for x in rewrite.inner(y)]
        needs = list(needs)
        if len(needs) > 2 or len(inside) > 22 or left in needs or right in needs or any(x[0] in ("part", "if") or x[0] == "is" and x[2][0] != "var" for x in inside):
            return None
        kinds_of, by = dict(types), {}
        if shared is not None:
            t = self.search.typer()
            t.vars = {v: (k, False) for v, k in types.items()}
            try:
                kinds_of["'"] = t.type_of(rewrite.tree(shared, NOWHERE))
            except LogiError:
                return None
        count = {}
        for x in (left, right, *needs):
            for y in rewrite.inner(x):
                if y[0] == "var" and y[1] not in by:
                    k = kinds_of[y[1]]
                    if "?" in k:
                        return None
                    count[k] = count.get(k, 0) + 1
                    same = [v for v, z in self.spare_vars.items() if z == k]
                    if len(same) < count[k]:
                        same.append(next(self.names))
                        self.spare_vars[same[-1]] = k
                    by[y[1]] = same[count[k] - 1]
        name_of = {v: ("var", w) for v, w in by.items()}
        a, b, *when = [rewrite.tree(rewrite.filled(x, name_of), NOWHERE) for x in (left, right, *needs)]
        if isinstance(b, s.Bool):
            a, b = b, a
        elif not isinstance(a, s.Bool) and size(a) > size(b):
            a, b = b, a
        f = Fact(a, b, [(w, self.spare_vars[w]) for w in by.values()], size(a) + size(b) + sum(map(size, when)), proofs.both(when), hint=True)
        if not f.vars or not self.typed(self.goal(f), dict(f.vars)):
            return None
        return f

    def fair(self, f):
        """小さい値で、いつも成り立つか。"""
        r, met = random.Random(2), 0
        for _ in range(150):
            row = {v: contracts.larger(k, r) for v, k in f.vars}
            if f.when is None or self.held(f.when, row) is True:
                met += 1
                if self.held(self.goal(f), row) is not True:
                    return False
        return met > 3

    def learn(self, f, needs):
        f.needs, f.method = needs, self.lemma(f, f.method.name if f.method else next(self.free))
        self.known.append(f)
        self.book.add(self.rule(f))

    def rule(self, f):
        a, b, when = (x if x is None else rewrite.term(x) for x in (f.left, f.right, f.when))
        return rewrite.rules(a, b, [v for v, _ in f.vars], f, when)

    def closed(self):
        """いま分かっていることで、元の文が証明できるか。できそうなら、使う補題と一緒に Dafny に確かめる。"""
        when = proofs.both(self.search.needs)
        used, types = [], {p.name: p.type for p in self.m.params}
        for g in [p for g in self.search.goals for p in proofs.parts(g)]:
            try:
                left, right = (map(rewrite.term, g.operands) if isinstance(g, s.Compare) and [o for o, _ in g.ops] == ["=="] else (rewrite.term(g), rewrite.TRUE))
                got = rewrite.prove(self.book, left, right, types, when and rewrite.term(when), self.stuck)
            except KeyError:
                return None
            if got is None:
                return None
            used += got
        order, todo = [], [f for _, f, _ in used if isinstance(f, Fact)]
        while todo:
            f = todo.pop()
            if f not in order:
                order.append(f)
                todo += [g for _, g, _ in f.needs if isinstance(g, Fact)]
        order.sort(key=self.known.index)
        jobs = [(f, f.method, f.needs) for f in order] + [(None, self.m, used)]
        tries = [(f, m, w) for f, m, needs in jobs for w in self.written(m, needs)]
        proven = {}
        for (f, m, w), ok in zip(tries, self.prove([(m, w) for _, m, w in tries], [f.method for f in order])):
            if ok and m.name not in proven:
                proven[m.name] = w
        if len(proven) < len(jobs):
            bad = [f for f, m, _ in jobs if f and m.name not in proven]                 # Dafny が認めなかったものは使わない。それに頼っていたものも
            if not bad:
                return None
            while more := [f for f in self.known if f not in bad and any(g in bad for _, g, _ in f.needs if isinstance(g, Fact))]:
                bad += more
            self.known = [f for f in self.known if f not in bad]
            self.book.rules, self.book.memo = {}, {}
            for f in self.known:
                self.book.add(self.rule(f))
            return self.closed()
        for f in order:
            f.method = replace(f.method, body=proven[f.method.name])
        return self.finished(proven[self.m.name], [f.method for f in order])

    def written(self, m, needs):
        """書きかえの記録 → 証明の中身の案。使った文を、使った引数で呼ぶもの、「どの値でも」で使うもの、の順。"""
        def body(some):
            out = []
            for path, f, args in some:
                guard = proofs.both([rewrite.tree(c, NOWHERE) for c in path])
                if f is rewrite.ALSO:
                    st = s.Assert(compare(rewrite.tree(args[0], NOWHERE), "==", rewrite.tree(args[1], NOWHERE)), NOWHERE)
                    if not self.typed(st.expr, {p.name: p.type for p in m.params}):
                        continue
                elif f is not rewrite.ME and not self.settled(m, f.method, args):
                    out += self.anywhere([f])
                    continue
                else:
                    st = s.CallStmt(s.Call(m.name if f is rewrite.ME else f.method.name, [rewrite.tree(a, NOWHERE) for a in args], NOWHERE), NOWHERE)
                last = out[-1] if out else None
                if guard is None:
                    out.append(st)
                elif isinstance(last, s.If) and unparse(last.cond) == unparse(guard):
                    last.then.append(st)
                else:
                    out.append(s.If(guard, [st], None, NOWHERE))
            return out
        calls = [x for x in needs if x[1] is not rewrite.ALSO]
        told = self.anywhere([f for f in dict.fromkeys(f for _, f, _ in calls) if f is not rewrite.ME])
        return [body(calls), told, [*told, *body(calls)], body(needs)] if needs else [[]]

    def settled(self, m, lemma, args):
        """引数から、補題の型が全部決まるか（空のリストだけでは、中の型が決まらない）。"""
        t = self.search.typer()
        t.vars = {p.name: (p.type, False) for p in m.params}
        try:
            found = t.args(s.Call(lemma.name, [rewrite.tree(a, NOWHERE) for a in args], NOWHERE), lemma)
        except LogiError:
            return False
        return not any("?" in str(x) for x in found.values()) and set(to_dafny.free_types([p.type for p in lemma.params])) <= set(found)

    def asked(self, waiting):
        """書きかえだけでは見込みの立たないものを、短い順に Dafny に尋ねる。1つでも通ったか。"""
        some = [f for f in waiting if id(f) not in self.tried][:BATCH]
        if not some:
            return False
        self.tried |= {id(f): 0 for f in some}
        for f, ok in zip(some, self.prove([(self.lemma(f, "q"), []) for f in some])):
            if ok:
                waiting[:] = [x for x in waiting if x is not f]
                self.learn(f, [])
        return True

    # --- 1つずつ Dafny に尋ねる ---
    def by_asking(self):
        """(足す補題, 中身) か None。配列や数の文のとき。"""
        pool, free = self.terms(), self.free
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
                self.forms.clear()
            self.known, pool = sure, late_ones + pool
            some += again
            if not some:
                return None
            before, new = len(self.known), {}
            for stage in (self.easy, self.told, self.hard):                                       # まず、Dafny に任せるだけで通るか。通らないものだけ、手をかける
                left = [f for f in some if id(f) not in new and (stage is not self.easy or id(f) not in self.tried)]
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

    def finished(self, body, some=None):
        """使わなくても証明できる補題を除く。残った補題の証明も、同じように短くする。"""
        methods = {m.name: m for m in (some if some is not None else [f.method for f in self.known])}
        goal = replace(self.m, body=self.shorter(self.m, body))
        todo, out = [goal], []
        while todo:
            for n in check.called(todo.pop(0).body):
                if n in methods and all(n != m.name for m in out):
                    methods[n] = replace(methods[n], body=self.shorter(methods[n], methods[n].body))
                    out.append(methods[n])
                    todo.append(methods[n])
        order = {n: i for i, n in enumerate(methods)}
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


def reduced(e, by):
    """by の名前を入れて、場合分けの条件が決まるところを決めた式。"""
    if isinstance(e, s.Name):
        return by.get(e.name, e)
    if isinstance(e, s.IfExpr):
        cond = reduced(e.cond, by)
        if isinstance(cond, s.Bool):
            return reduced(e.then if cond.value else e.other, by)
        return replace(e, cond=cond, then=reduced(e.then, by), other=reduced(e.other, by))
    if isinstance(e, s.Is):
        value = reduced(e.value, by)
        return s.Bool(value.form == e.form, e.pos) if isinstance(value, s.Make) else replace(e, value=value)
    if isinstance(e, s.Part):
        value = reduced(e.value, by)
        if isinstance(value, s.Make):
            _, form = kinds.form(value.form)
            return value.args[[p.name for p in form.params].index(e.name)]
        return replace(e, value=value)
    if isinstance(e, s.Unary) and e.op == "!":
        x = reduced(e.operand, by)
        return s.Bool(not x.value, e.pos) if isinstance(x, s.Bool) else replace(e, operand=x)
    if isinstance(e, s.Binary) and e.op in ("&&", "||"):
        a, b = reduced(e.left, by), reduced(e.right, by)
        for x, y in ((a, b), (b, a)):
            if isinstance(x, s.Bool):
                return y if x.value == (e.op == "&&") else x
        return replace(e, left=a, right=b)
    if below(e):
        return rebuilt(e, [reduced(x, by) for x in below(e)])
    return put(e, by)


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
    """proofs.Found。見つからなければ None。"""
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
    return proofs.Found(proofs.lines(found[1], table), lemmas=out)
