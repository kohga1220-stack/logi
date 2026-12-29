"""証明の見込みを、証明器を起動せずに確かめる。

式を、関数の定義と、もう証明できた文で書きかえていき、両側が同じ形になるかを見る。自分で作った型の引数は、形ごとに場合を分け、
もっと小さい値で同じ文が成り立つこと（帰納法の仮定）も、書きかえの規則として使う。
ここで「できた」と出ても証明とはみなさない。使った文だけを添えて Dafny に尋ね、通ったものだけを使う（ここが間違っていても、嘘の証明はできない）。
"""

from dataclasses import dataclass, field
from functools import lru_cache

from . import kinds
from . import syntax as s

STEPS = 4000               # 1つの文にかける書きかえの回数
DEEP = 7                   # 場合分けの深さ
TRUE, FALSE = ("bool", True), ("bool", False)


class Tired(Exception):
    """書きかえの回数の上限に来た。"""


def term(e):
    """式 → 組（比べやすい形）。計算のしかたを知らない式は、("?", …) としてそのまま持つ。"""
    if isinstance(e, s.Name):
        return "var", e.name
    if isinstance(e, s.Bool):
        return TRUE if e.value else FALSE
    if isinstance(e, s.Call):
        return "call", e.name, *map(term, e.args)
    if isinstance(e, s.Make):
        return "make", e.form, *map(term, e.args)
    if isinstance(e, s.IfExpr):
        return "if", "", term(e.cond), term(e.then), term(e.other)
    if isinstance(e, s.Is):
        return "is", e.form, term(e.value)
    if isinstance(e, s.Part):
        return "part", e.name, term(e.value)
    if isinstance(e, s.Unary) and e.op == "!":
        return "not", "", term(e.operand)
    if isinstance(e, s.Binary):
        return "op", e.op, term(e.left), term(e.right)
    if isinstance(e, s.Compare) and len(e.ops) == 1:
        return "same" if e.ops[0][0] == "==" else "op", e.ops[0][0], term(e.operands[0]), term(e.operands[1])
    if isinstance(e, s.Num):
        return "num", e.value
    if isinstance(e, s.Length):
        return "size", "", term(e.array)
    if isinstance(e, s.Array):
        return "list", len(e.items), *map(term, e.items)
    raise KeyError(type(e).__name__)


def tree(t, pos):
    """組 → 式。"""
    kind, x, inner = t[0], t[1], [tree(y, pos) for y in t[2:]]
    make = {"var": lambda: s.Name(x, pos), "bool": lambda: s.Bool(x, pos), "call": lambda: s.Call(x, inner, pos), "make": lambda: s.Make(x, inner, pos),
            "if": lambda: s.IfExpr(*inner, pos), "is": lambda: s.Is(inner[0], x, pos), "part": lambda: s.Part(inner[0], x, pos), "not": lambda: s.Unary("!", inner[0], pos),
            "num": lambda: s.Num(x, pos), "size": lambda: s.Length(inner[0], pos), "list": lambda: s.Array(inner, pos)}
    if kind == "same" or kind == "op" and x in ("!=", "<", "<=", ">", ">="):
        return s.Compare(inner, [(x, pos)], pos)
    return s.Binary(x, *inner, pos) if kind == "op" else make[kind]()


@lru_cache(400_000)
def weight(t):
    return 1 + sum(map(weight, t[2:]))


def filled(t, by):
    if t[0] == "var":
        return by.get(t[1], t)
    return (*t[:2], *(filled(x, by) for x in t[2:])) if len(t) > 2 else t


def inner(t):
    """式と、その中の式の全部。大きいものから。"""
    yield t
    for x in t[2:]:
        yield from inner(x)


def exchanged(t, old, new):
    if t == old:
        return new
    return (*t[:2], *(exchanged(x, old, new) for x in t[2:])) if len(t) > 2 else t


def variables(t):
    return {t[1]} if t[0] == "var" else set().union(*map(variables, t[2:]))


def fits(shape, t, by, allowed):
    """shape の名前に、t の中の式を当てはめる。allowed: 名前 → そこに入れてよい式（書いてない名前は、何でもよい）。"""
    if shape[0] == "var" and shape[1] in by:
        return by[shape[1]] is None and t not in (None,) and _bind(shape[1], t, by, allowed) or by[shape[1]] == t
    return shape[:2] == t[:2] and len(shape) == len(t) and all(fits(a, b, by, allowed) for a, b in zip(shape[2:], t[2:]))


def _bind(name, t, by, allowed):
    if name in allowed and t not in allowed[name]:
        return False
    by[name] = t
    return True


ALSO = "also"
ME = "me"                  # 帰納法の仮定（証明しようとしている文そのもの）の印


class Rule:
    """left を right に書きかえる。when があれば、それが成り立つときだけ。
    tag と args: どの文を、どの引数で使ったことになるか（引数は、slots の名前の入った式）。"""

    def __init__(self, left, right, slots, tag=None, when=None, allowed=None, args=(), own=None):
        """own: 帰納法の仮定のとき、それぞれの名前の、いまの場合での値。"""
        self.left, self.right, self.slots, self.tag, self.when, self.allowed, self.args, self.own = left, right, slots, tag, when, allowed or {}, args, own
        self.shrinks = weight(left) > weight(right) and all(count_of(right, v) <= count_of(left, v) for v in slots)


def count_of(t, v):
    return int(t[1] == v) if t[0] == "var" else sum(count_of(x, v) for x in t[2:])


def rules(left, right, slots, tag=None, when=None, allowed=None, own=None):
    """左右どちら向きにも。名前が足りなくなる向きは除く。"""
    out, need, args = [], variables(when) if when else set(), tuple(("var", v) for v in slots)
    for a, b in ((right, left), (left, right)):
        if a[0] != "var" and a[0] != "bool" and (variables(b) | need) & set(slots) <= variables(a):
            out.append(Rule(a, b, slots, tag, when, allowed, args, own))
    return out


class Book:
    """関数の定義と、使ってよい文。"""

    def __init__(self, functions):
        self.functions = {}
        for f in functions.values():
            try:
                self.functions[f.name] = [p.name for p in f.params], term(f.body)
            except KeyError:                                                           # 計算のしかたを知らない式がある関数は、ひらかない
                continue
        self.rules = {}
        self.memo = {}

    def add(self, some):
        for r in oneway(self, some):
            self.rules.setdefault(r.left[:2], []).append(r)
        self.memo = {}

    def normal(self, t):
        """(もう書きかえられない形, 使った文と引数)"""
        try:
            return Run(self, []).normal(t)
        except (Tired, RecursionError):
            self.memo = {}
            return t, frozenset()


class Run:
    """1つの場合の中での書きかえ。extra: その場合だけで使ってよい規則（帰納法の仮定、場合分けの仮定）。"""

    def __init__(self, book, extra, budget=None, forced=None):
        """forced: 向きを決めて使う規則。ふだんは、短くなる（同じ長さなら、並びが前になる）向きにだけ書きかえる。"""
        self.book, self.extra, self.budget, self.forced = book, extra, budget or [STEPS], forced
        self.memos, self.asking = [book.memo if not extra and not forced else {}, {}, {}], 0         # 前提を確かめている間の答えは、分けて覚える（浅いところで止めるので）

    def normal(self, t):
        memo = self.memos[self.asking]
        if t in memo:
            return memo[t]
        memo[t] = t, frozenset()                                                  # 堂々めぐりになったら、そこで止める
        self.budget[0] -= 1
        if self.budget[0] < 0:
            raise Tired
        used, now = set(), t
        if len(t) > 2 and t[0] != "if":
            inner = []
            for x in t[2:]:
                y, more = self.normal(x)
                used |= more
                inner.append(y)
            now = (*t[:2], *inner)
        elif t[0] == "if":
            cond, more = self.normal(t[2])
            used |= more
            if cond[0] == "bool":
                now = t[3] if cond[1] else t[4]
            else:
                a, b = self.normal(t[3]), self.normal(t[4])
                now = ("if", "", cond, a[0], b[0]) if a[0] != b[0] else a[0]
                used |= a[1] | b[1]
        new = self.step(now)
        if new is None and now != t and t[0] == "if" and now[0] != "if":
            new = now, ()
        if new is not None:
            y, more = self.normal(new[0])
            now, used = y, used | set(new[1]) | more
        memo[t] = now, frozenset(used)
        return memo[t]

    def step(self, t):
        """いちばん外側を1回。(新しい式, 使った印) か None。"""
        new = simple(t)
        if new is not None:
            return new, ()
        if t[0] == "call" and t[1] in self.book.functions:
            params, body = self.book.functions[t[1]]
            opened = decided(filled(body, dict(zip(params, t[2:]))), self)
            if opened is not None:
                return opened
        for r in [*self.extra, *self.book.rules.get(t[:2], ())]:
            by = dict.fromkeys(r.slots)
            if r.left[:2] != t[:2] or not fits(r.left, t, by, r.allowed):
                continue
            new = filled(r.right, by)
            if self.forced and r.tag is self.forced.tag and r is not self.forced:
                continue
            if r is not self.forced and not r.shrinks and (weight(new), repr(new)) >= (weight(t), repr(t)) or new == t:
                continue
            tags = set() if r.tag is None else {(r.tag, tuple(filled(x, by) for x in r.args))}
            if r.when is not None:
                need = filled(r.when, by)
                if self.asking >= 2 or weight(need) > weight(t) + (12 if r.tag is ME else 4):                   # 前提を確かめるために、また前提を…と続くのを止める
                    continue
                self.asking += 1
                ok, more = self.normal(need)
                self.asking -= 1
                if ok != TRUE:
                    continue
                tags |= more
            return new, tags
        return None


def simple(t):
    """形を見れば決まる計算。"""
    kind = t[0]
    if kind == "is" and t[2][0] == "make":
        return TRUE if t[2][1] == t[1] else FALSE
    if kind == "part" and t[2][0] == "make":
        _, form = kinds.form(t[2][1])
        names = [p.name for p in form.params]
        return t[2][2 + names.index(t[1])] if t[1] in names else None
    if kind == "not" and t[2][0] == "bool":
        return FALSE if t[2][1] else TRUE
    if kind == "not" and t[2][0] == "not":
        return t[2][2]
    if kind == "op" and t[1] in ("&&", "||", "==>"):
        a, b = t[2:]
        if t[1] == "==>":
            return TRUE if a == FALSE or b == TRUE or a == b else b if a == TRUE else None
        for x, y in ((a, b), (b, a)):
            if x[0] == "bool":
                return y if x[1] == (t[1] == "&&") else x
        return a if a == b else None
    if kind == "same":
        a, b = t[2:]
        if a == b:
            return TRUE
        if a[0] == b[0] == "make":
            if a[1] != b[1]:
                return FALSE
            out = TRUE
            for x, y in reversed(list(zip(a[2:], b[2:]))):
                out = ("same", "==", x, y) if out == TRUE else ("op", "&&", ("same", "==", x, y), out)
            return out
        for x, y in ((a, b), (b, a)):
            if x[0] == "bool":
                return y if x[1] else ("not", "", y)
        return ("same", "==", b, a) if repr(b) < repr(a) else None
    return None


def decided(t, run):
    """関数の中身のうち、場合分けの条件が決まるところまで進めた式と、使った印。決まらなければ None。"""
    used = set()
    while t[0] == "if":
        cond, more = run.normal(t[2])
        if cond[0] != "bool" and cond[0] != "is" and t[4] == FALSE:                    # もし x なら y、でなければ 偽 = x かつ y
            return ("op", "&&", cond, t[3]), used | more
        if cond[0] != "bool" and cond[0] != "is" and t[3] == TRUE:
            return ("op", "||", cond, t[4]), used | more
        if cond[0] != "bool":
            return None
        used |= more
        t = t[3] if cond[1] else t[4]
    return t, used


# --- 場合分けと帰納法 ---

class Names:
    """場合分けで出てきた部分につける名前。何の部分かを覚えておく。"""

    def __init__(self):
        self.origin, self.stuck, self.deep = {}, None, 0

    def new(self, parent, form, params):
        out = [f"{len(self.origin) + i}'" for i in range(len(params))]
        self.origin.update({n: ("part", p.name, parent) for n, p in zip(out, params)})
        return out

    def plain(self, t):
        """覚えておいた名前を、「a.nete.nete」のような元の書き方に戻した式。"""
        if t[0] == "var":
            return self.plain(self.origin[t[1]]) if t[1] in self.origin else t
        t = (*t[:2], *map(self.plain, t[2:])) if len(t) > 2 else t
        if t[0] == "make" and len(t) > 2 and all(x[0] == "part" for x in t[2:]) and len({x[2] for x in t[2:]}) == 1:
            _, form = kinds.form(t[1])
            if [x[1] for x in t[2:]] == [p.name for p in form.params]:                 # konimo(a.pusi, a.nete) は a そのもの
                return t[2][2]
        return t


@dataclass
class Proof:
    """証明の木。calls: ここで使う [(文の印, 引数)]。印が ALSO なら、引数の2つが同じだという途中の式。ways: [(条件, その場合の Proof)]。"""
    calls: list
    ways: list = field(default_factory=list)

    def flat(self, names, path=()):
        """[(条件の一覧, 文の印, 引数)]"""
        here = [(list(path), tag, [names.plain(x) for x in args]) for tag, args in self.calls]
        return here + [x for cond, p in self.ways for x in p.flat(names, (*path, *([names.plain(cond)] if cond else [])))]


def prove(book, left, right, types, when=None, stuck=None, depths=(1, 3, DEEP)):
    """左右が同じになるか。types: 名前 → 型。使った文の [(条件の一覧, 印, 引数)]。できなければ None。
    stuck: 一覧を渡すと、行きづまったところの (左, 右, 前提, 名前 → 型) を足す。足りない補題の手がかりになる。"""
    start = [t for t in (when,) if t is not None]
    for deep in depths:
        for v in [None, *(v for v, t in types.items() if t[0] == "@" and kinds.recursive(t))]:
            names = Names()
            names.stuck, names.deep = stuck if deep < DEEP else None, deep
            try:
                got = first(book, left, right, types, when, start, v, names, deep)
            except (Tired, RecursionError):
                continue
            if got is not None:
                return got.flat(names)
    return None


def first(book, left, right, types, when, start, v, names, deep):
    """名前 v についての帰納法（None なら、場合分けだけ）。"""
    budget, ways, shapes = [STEPS], [], kinds.forms(types[v]) if v else []
    other = {n: ("var", f"~{n}") for n in types}                                       # 帰納法の仮定の中の名前は、いまの名前と混ざらないようにする
    names.goal = [filled(x, other) for x in dict.fromkeys(x for side in (left, right) for y in side[2:] for x in inner(y)) if x[0] == "call"]

    def note(by):
        """元の引数の、いまの場合での値を覚えておくだけの規則。"""
        return Rule(("note", ""), ("note", ""), [], own={f"~{n}": by.get(n, ("var", n)) for n in types})
    if v is None:
        return solve(book, left, right, start, [note({})], dict(types), set(), names, budget, deep)
    for form, parts in shapes:
        new = names.new(("var", v), form, form.params)
        by = {v: ("make", form.name, *(("var", n) for n in new))}
        small = {("var", n) for n, p in zip(new, parts) if p == types[v]}
        idea = smaller(book, left, right, when, types, v, by, small) if small else []
        got = solve(book, filled(left, by), filled(right, by), [filled(x, by) for x in start], [note(by), *idea], dict(types) | dict(zip(new, parts)), small, names, budget, deep)
        if got is None:
            return None
        ways.append((("is", form.name, ("var", v)) if len(shapes) > 1 else None, got))
    return Proof([], ways)


def smaller(book, left, right, when, types, v, by, small):
    """帰納法の仮定。左の式に出てこない引数は、いまの値のまま使う。"""
    out = []
    for a, b in ((right, left), (left, right)):
        if v not in variables(a) or a[0] in ("var", "bool"):
            continue
        now = {n: ("var", f"~{n}") if n in variables(a) else by.get(n, ("var", n)) for n in types}                 # ~ は、当てはめてよい名前の印
        out.append(Rule(filled(a, now), filled(b, now), [f"~{n}" for n in types if n in variables(a)], ME, when and filled(when, now), {f"~{v}": small},
                        tuple(now[n] for n in types), {f"~{n}": by.get(n, ("var", n)) for n in types}))
    return oneway(book, out)


def oneway(book, out):
    """f(x::xs) のように、ひらけば進む側があれば、そちらへ向けて使う。両方の向きを置くと、ひらく書きかえと行ったり来たりする。"""
    ways = [r for r in out if not starts(book, r.left)]
    if len(out) == 2 and len(ways) == 1:
        ways[0].shrinks = ways[0].shrinks or not starts(book, ways[0].left) and weight(ways[0].right) <= weight(ways[0].left)
        return ways
    return out


def starts(book, t):
    """関数を1回ひらくと、最初の場合分けが決まるか。"""
    if t[0] != "call" or t[1] not in book.functions:
        return False
    params, body = book.functions[t[1]]
    return body[0] == "if" and book.normal(filled(body[2], dict(zip(params, t[2:]))))[0][0] == "bool"


def solve(book, left, right, needs, extra, types, small, names, budget, deep):
    """Proof。だめなら None。"""
    run, used = Run(book, extra, budget), set()
    known = []
    todo = list(needs)
    while todo:                                                                        # 前提: 成り立たない場合は、もう済んでいる
        got, more = Run(book, [*extra, *[r for k in known for r in assumed(k)]], budget).normal(todo.pop(0))
        used |= more
        if got == FALSE:
            return Proof(sorted(used, key=repr))
        if got[:2] == ("op", "&&"):
            todo = [*got[2:], *todo]
        elif got != TRUE:
            known.append(got)
    here = [r for k in known for r in assumed(k)]
    plain = [r for r in extra if r.tag is not ME] + here
    for r in [r for r in extra if r.tag is ME and r.own]:                                              # 仮定を、いまの引数のまま使ったもの。この場合に分かっていることで計算しておく
        for low in sorted(small, key=repr):
            one = r.own | dict.fromkeys(r.allowed, low)
            (x, more), when = Run(book, plain, budget).normal(filled(r.left, one)), r.when and filled(r.when, one)
            if x[0] not in ("bool", "var") and x != filled(r.left, one):
                here.append(Rule(x, filled(r.right, one), [], ME, when, None, tuple(filled(y, one) for y in r.args)))
                used |= more
    if here:
        run = Run(book, [*extra, *here], budget)
    (a, more), (b, other) = run.normal(left), run.normal(right)
    used |= more | other
    if a == b:
        return Proof(sorted(used, key=repr) + also(book, plain, names, budget))
    bent = turned(book, run, a, b) if names.deep - deep < 3 else None
    if bent is not None:
        return Proof(sorted(used | bent, key=repr) + also(book, plain, names, budget))
    if names.stuck is not None and len(names.stuck) < 60:
        split = [r.left if r.right == TRUE else ("not", "", r.left) for r in extra if r.tag is None and r.right in (TRUE, FALSE)]            # 場合分けで置いた前提
        for r in [None, *(r for r in extra if r.tag is ME and r.allowed)]:             # 帰納法の仮定を、どちら向きに使ったところも見る
            one = Run(book, run.extra, [300], r)
            try:
                x, y = (a, b) if r is None else (one.normal(a)[0], one.normal(b)[0])
            except (Tired, RecursionError):
                continue
            if r is None or (x, y) != (a, b):
                names.stuck.append((x, y, [*known, *split], types, []))
        if deep >= 2:                                                                  # 帰納法の仮定そのものを、前提にした文も
            for r in [r for r in extra if r.tag is ME and r.own and r.right != ("note", "")]:
                for low in sorted(small, key=repr)[:2]:
                    one = r.own | dict.fromkeys(r.allowed, low)
                    x, y = filled(r.left, one), filled(r.right, one)
                    names.stuck.append((a, b, [*known, *split], types, [x if y == TRUE else ("same", "==", x, y)]))
    if not deep:
        return None
    found = list(dict.fromkeys(x for t in (a, b, *known) for x in blocked(t, run)))
    # 真か偽かの式、まだ分けていない名前、帰納法でもう小さくした名前、計算の途中の値、の順
    found.sort(key=lambda x: 0 if x[0] != "is" else 2 if x[2][0] != "var" else int(x[2] in small))
    for at in found[:2]:
        ways = parted(book, a, b, needs, extra, types, small, names, budget, deep, at)
        if ways is not None:
            return Proof(sorted(used, key=repr), ways)
    return None


def also(book, plain, names, budget):
    """この場合での、文の中の関数の値。証明器は、関数を何回もひらかないと分からないことに、自分では気づかないことがある。"""
    own, out = next(r.own for r in plain if r.left[0] == "note"), []
    for x in names.goal:
        now = filled(x, own)
        y = Run(book, plain, [300]).normal(now)[0]
        if y != now and y[0] in ("make", "bool", "call", "var"):
            out.append((ALSO, (now, y)))
    return out


def turned(book, run, a, b):
    """長さの変わらない規則（結び方を変えるものなど）の1つを、向きを決めて使えば同じになるか。使った印か None。"""
    tried = []
    for t in dict.fromkeys(x for side in (a, b) for x in inner(side)):
        for r in [*run.extra, *book.rules.get(t[:2], ())]:
            if r.shrinks or r in tried or len(tried) >= 5 or r.left[:2] != t[:2] or not fits(r.left, t, dict.fromkeys(r.slots), r.allowed):
                continue
            tried.append(r)
            try:
                one = Run(book, run.extra, [300], r)
                (x, more), (y, other) = one.normal(a), one.normal(b)
            except (Tired, RecursionError):
                continue
            if x == y:
                return more | other
    return None


def parted(book, a, b, needs, extra, types, small, names, budget, deep, at):
    """at で場合を分けて、それぞれを解く。[(条件, Proof)] か None。"""
    ways = []
    if at[0] == "is" and at[2][0] == "var":
        v = at[2][1]
        t = types[v]
        shapes = kinds.forms(t)
        for form, parts in shapes:
            new = names.new(("var", v), form, form.params)
            by = {v: ("make", form.name, *(("var", n) for n in new))}
            less = {filled(x, by) for x in small} | {("var", n) for n, p in zip(new, parts) if p == t and ("var", v) in small}
            here = []
            for r in extra:
                inner = {k: x for k, x in by.items() if k not in r.slots}
                here.append(Rule(filled(r.left, inner), filled(r.right, inner), r.slots, r.tag, r.when and filled(r.when, inner), {k: less for k in r.allowed}, tuple(filled(x, inner) for x in r.args),
                                 r.own and {k: filled(x, by) for k, x in r.own.items()}))
                if ("var", v) in small and r.allowed:                                  # 仮定に、いま分けた形を入れたもの。中を計算すると、そのままでは当てはまらない形になる
                    one = {k: by[v] for k in r.allowed}
                    left = Run(book, [], budget).normal(filled(r.left, one))[0]
                    slots = [k for k in r.slots if k not in one]
                    right, when = filled(r.right, one), r.when and filled(r.when, one)
                    if left[0] not in ("bool", "var") and set(slots) <= variables(left):
                        here.append(Rule(left, right, slots, r.tag, when, None, tuple(filled(x, one) for x in r.args)))
            got = solve(book, filled(a, by), filled(b, by), [filled(x, by) for x in needs], here, types | dict(zip(new, parts)), less, names, budget, deep - 1)
            if got is None:
                return None
            ways.append((("is", form.name, ("var", v)) if len(shapes) > 1 else None, got))
        return ways
    for cond in (at, ("not", "", at)):
        got = solve(book, a, b, needs, [*extra, *assumed(cond)], types, small, names, budget, deep - 1)
        if got is None:
            return None
        ways.append((cond, got))
    return ways


def assumed(t):
    """成り立つと分かっている式から、書きかえの規則。"""
    if t[0] == "op" and t[1] == "&&":
        return assumed(t[2]) + assumed(t[3])
    if t[0] == "not":
        return [Rule(t[2], FALSE, [])]
    if t[0] == "same":
        a, b = sorted(t[2:], key=lambda x: (weight(x), repr(x)))
        return [Rule(b, a, []), Rule(t, TRUE, [])]
    return [Rule(t, TRUE, [])]


def blocked(t, run):
    """先に進めないでいる場合分けの条件。外側のものから。"""
    if t[0] == "call" and t[1] in run.book.functions:
        params, body = run.book.functions[t[1]]
        body = filled(body, dict(zip(params, t[2:])))
        while body[0] == "if":
            cond, _ = run.normal(body[2])
            if cond[0] == "bool":
                body = body[3] if cond[1] else body[4]
                continue
            yield from leaf(cond, run)
            break
    elif t[0] == "if":
        yield from leaf(t[2], run)
    elif t[0] == "op" and t[1] in ("&&", "||", "==>"):
        for x in t[2:]:
            yield from leaf(x, run)
    for x in t[2:]:
        yield from blocked(x, run)


def leaf(cond, run):
    """条件の中の、決まらない部分。「その形か」は、中の計算が止まっている理由までたどる。"""
    if cond[0] == "not" or cond[0] == "op" and cond[1] in ("&&", "||", "==>"):
        for x in cond[2:]:
            yield from leaf(x, run)
    elif cond[0] == "is" and cond[2][0] != "var":
        yield from blocked(cond[2], run)
        yield cond
    elif cond[0] != "bool":
        yield cond
