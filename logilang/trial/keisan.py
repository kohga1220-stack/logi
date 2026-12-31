"""値を言う式（tanomi.py が日本語から作る）と、それを Logi の関数に書き出すところ。

式は V（型・種類・部品）で持つ。同じ式は、いつも同じ1つの V になる。型は logilang と同じ書き方（int, bool, char, seq<int> …）。
計算は2つの道で行う。
  value   Python で計算する（読み方を、例と突き合わせて選ぶときに、たくさん使う）
  program Logi のプログラムに書き出す（証明して動かすのは、こちら）
2つの答えが同じことは、選んだあとに、例と作った値で確かめる（tanomi.agree）。
"""

from functools import lru_cache
from math import gcd, lcm

from .. import keywords
from ..unparse import unparse  # noqa: F401  （書き出した文字を読み直すときの確認に使う）

TABLE = keywords.load()
DIGITS = ["ni", "pa", "to", "te", "ku", "pe", "so", "se", "wa", "ja"]


class V:
    """値を言う式。make だけが作る。"""
    __slots__ = ("type", "op", "args", "level", "size")
    known = {}

    def __repr__(self):
        return f"{self.op}({', '.join(map(str, self.args))})" if self.op not in ("var", "num", "char", "text", "bool") else str(self.args[0])


def make(type_, op, *args):
    if None in args or type_ is None or op in ("&&", "||", "==>", "not") and any(a.type != "bool" for a in args):
        raise TypeError                                          # 型の合わない組み合わせ。読む側（tanomi）が、その読み方を捨てる
    key = (type_, op, args)
    if (found := V.known.get(key)) is None:
        found = V.known[key] = V()
        found.type, found.op, found.args = type_, op, args
        inner = [a for a in args if isinstance(a, V)]
        found.level = max([a.level for a in inner] + [args[0] if op in ("cell", "at") else args[1] if op == "comp" else 0])
        found.size = 1 + sum(a.size for a in inner)
    return found


num = lambda n: make("int", "num", n)                      # noqa: E731
var = lambda name, type_: make(type_, "var", name)         # noqa: E731
text = lambda t: make("seq<char>", "text", t)              # noqa: E731
char = lambda c: make("char", "char", c)                   # noqa: E731
TRUE, FALSE = make("bool", "bool", True), make("bool", "bool", False)
inner = lambda t: t[4:-1] if t.startswith("seq<") else None      # noqa: E731


def both(a, b):
    return b if a is TRUE else a if b is TRUE else make("bool", "&&", a, b)


def either(a, b):
    return make("bool", "||", a, b)


def no(a):
    if a.op == "not":
        return a.args[0]
    return FALSE if a is TRUE else TRUE if a is FALSE else make("bool", "not", a)


def compare(op, a, b):
    if a.type != b.type:
        one = {"char", "seq<char>"}
        if {a.type, b.type} != one:
            return None
        a, b = (make("seq<char>", "list", x) if x.type == "char" else x for x in (a, b))
    if op not in ("==", "!=") and a.type not in ("int", "char"):
        return None
    return make("bool", op, a, b)


def math(op, a, b):
    if a.type == b.type == "int":
        return make("int", op, a, b)
    if op == "+" and a.type == b.type and inner(a.type):
        return make(a.type, "+", a, b)
    return None


def length(a):
    return make("int", "len", a) if inner(a.type) else None


def index(a, i):
    return make(inner(a.type), "idx", a, i)


def choose(c, a, b):
    return make(a.type, "if", c, a, b) if a.type == b.type else None


def comp(source, cond=None, item=None):
    """source の値を順に見て、cond(値, 番号) が真のものの item(値, 番号) を並べる。cond と item は None を返してよい（型が合わない）。"""
    if not (kind := inner(source.type)):
        return None
    cond, item = cond or (lambda x, i: TRUE), item or (lambda x, i: x)
    level = 0
    for _ in range(2):                                           # 1度目は、中で使われる番号を知るため
        x, i = make(kind, "cell", level), make("int", "at", level)
        c, m = cond(x, i), item(x, i)
        if c is None or m is None:
            return None
        if level:
            break
        level = 1 + max(source.level, c.level, m.level)
    if c is TRUE and m is x:
        return source
    return make(f"seq<{m.type}>", "comp", source, level, c, m)


def every(source, cond):
    c = comp(source, None, cond)
    return c and make("bool", "every", c)


def some(source, cond):
    c = comp(source, None, cond)
    return c and make("bool", "some", c)


def span(low, high):
    """low 以上 high 未満の整数。"""
    return make("seq<int>", "span", low, high)


def call(name, *args):
    """LIBRARY の関数。型が合わなければ None。"""
    if any(a is None for a in args):
        return None
    result = LIBRARY[name][0](*[a.type for a in args])
    return result and make(result, "call", name, *args)


# ---- 使う関数。名前 → (型を決める関数, Python, 要る関数, 前もって要ること, Logi) ----
ints = lambda result: lambda *t: result if all(x == "int" for x in t) else None      # noqa: E731
same = lambda *t: t[0] if inner(t[0]) else None                                      # noqa: E731
ordered = lambda *t: t[0] if t[0] in ("seq<int>", "seq<char>") else None             # noqa: E731
of = lambda want, result: lambda *t: result if list(t) == want.split() else None     # noqa: E731


def product(a):
    out = 1
    for x in a:
        out *= x
    return out


def digits(n, base=10):
    out = []
    while True:
        out.append(n % base)
        n //= base
        if n == 0:
            return tuple(out[::-1])


def words(t):
    return tuple(tuple(w) for w in "".join(t).split(" ") if w)


def fibonacci(n):
    a, b = 0, 1
    for _ in range(n):
        a, b = b, a + b
    return a


def factors(n):
    out, d = [], 2
    while n > 1:
        while n % d == 0:
            out.append(d)
            n //= d
        d += 1 if d * d <= n else max(1, n - d)
    return tuple(out)


def number(t):
    s = "".join(t)
    return int(s)


NOTHING = lambda *a: TRUE                                       # noqa: E731
LIBRARY = {
    "sum": (of("seq<int>", "int"), sum, [], NOTHING, """lunaja totala(sa: semuna<numa>): numa
  tekupo |sa|
{ ipu |sa| == 0 { 0 } otepi { sa[0] + totala(sa[1..]) } }"""),
    "product": (of("seq<int>", "int"), product, [], NOTHING, """lunaja totala_kopi(sa: semuna<numa>): numa
  tekupo |sa|
{ ipu |sa| == 0 { 1 } otepi { sa[0] * totala_kopi(sa[1..]) } }"""),
    "max": (lambda t: inner(t) if ordered(t) else None, max, [], lambda a: compare(">", length(a), num(0)), """lunaja lase_TA(sa: semuna<TA>): TA
  nijo |sa| > 0
  tekupo |sa|
{ ipu |sa| == 1 { sa[0] } otepi { ipu sa[0] >= lase_TA(sa[1..]) { sa[0] } otepi { lase_TA(sa[1..]) } } }"""),
    "min": (lambda t: inner(t) if ordered(t) else None, min, [], lambda a: compare(">", length(a), num(0)), """lunaja sumole_TA(sa: semuna<TA>): TA
  nijo |sa| > 0
  tekupo |sa|
{ ipu |sa| == 1 { sa[0] } otepi { ipu sa[0] <= sumole_TA(sa[1..]) { sa[0] } otepi { sumole_TA(sa[1..]) } } }"""),
    "sort": (ordered, lambda a: tuple(sorted(a)), [], NOTHING, """lunaja inute_apano_TA(ele: TA, sa: semuna<TA>): semuna<TA>
  tekupo |sa|
{ ipu |sa| == 0 { [ele] } otepi { ipu ele <= sa[0] { [ele] + sa } otepi { [sa[0]] + inute_apano_TA(ele, sa[1..]) } } }

lunaja apano_TA(sa: semuna<TA>): semuna<TA>
  tekupo |sa|
{ ipu |sa| == 0 { [] } otepi { inute_apano_TA(sa[0], apano_TA(sa[1..])) } }"""),
    "reverse": (same, lambda a: a[::-1], [], NOTHING, """lunaja ojosa_TA(sa: semuna<TA>): semuna<TA>
  tekupo |sa|
{ ipu |sa| == 0 { [] } otepi { ojosa_TA(sa[1..]) + [sa[0]] } }"""),
    "join": (lambda t: inner(t) if inner(t) and inner(inner(t)) else None, lambda a: tuple(x for one in a for x in one), [], NOTHING, """lunaja konimo_TA(sa: semuna<TA>): TA
  tekupo |sa|
{ ipu |sa| == 0 { [] } otepi { sa[0] + konimo_TA(sa[1..]) } }"""),
    "gcd": (ints("int"), lambda a, b: gcd(a, b), [], NOTHING, """lunaja suposo_lase(ila: numa, nipa: numa): numa
  tekupo ipu nipa < 0 { -nipa } otepi { nipa }
{ ipu nipa == 0 { ipu ila < 0 { -ila } otepi { ila } } otepi { suposo_lase(nipa, ila % nipa) } }"""),
    "power": (ints("int"), lambda a, b: a ** b, [], lambda a, b: compare(">=", b, num(0)), """lunaja kopi_kopi(ila: numa, nipa: numa): numa
  nijo nipa >= 0
  tekupo nipa
{ ipu nipa == 0 { 1 } otepi { ila * kopi_kopi(ila, nipa - 1) } }"""),
    "gcd all": (of("seq<int>", "int"), lambda a: gcd(*a), ["gcd"], NOTHING, """lunaja suposo_lase_nu(sa: semuna<numa>): numa
  tekupo |sa|
{ ipu |sa| == 0 { 0 } otepi { suposo_lase(sa[0], suposo_lase_nu(sa[1..])) } }"""),
    "lcm all": (of("seq<int>", "int"), lambda a: lcm(*a), ["gcd"], NOTHING, """lunaja kopi_sumole(ila: numa, nipa: numa): numa
{ ipu suposo_lase(ila, nipa) == 0 { 0 } otepi { (ipu ila * nipa < 0 { -(ila * nipa) } otepi { ila * nipa }) / suposo_lase(ila, nipa) } }

lunaja kopi_sumole_nu(sa: semuna<numa>): numa
  tekupo |sa|
{ ipu |sa| == 0 { 1 } otepi { kopi_sumole(sa[0], kopi_sumole_nu(sa[1..])) } }"""),
    "xor": (ints("int"), lambda a, b: a ^ b, [], lambda a, b: both(compare(">=", a, num(0)), compare(">=", b, num(0))), """lunaja wasuka(ila: numa, nipa: numa): numa
  nijo ila >= 0 && nipa >= 0
  tekupo ila + nipa
{ ipu ila + nipa == 0 { 0 } otepi { (ipu ila % 2 == nipa % 2 { 0 } otepi { 1 }) + 2 * wasuka(ila / 2, nipa / 2) } }"""),
    "digits": (ints("seq<int>"), lambda n, b: digits(n, b), [], lambda n, b: both(compare(">=", n, num(0)), compare(">", b, num(1))), """lunaja numa_salaka(ila: numa, nipa: numa): semuna<numa>
  nijo ila >= 0 && nipa > 1
  tekupo ila
{ ipu ila < nipa || ila / nipa >= ila { [ila] } otepi { numa_salaka(ila / nipa, nipa) + [ila % nipa] } }"""),
    "written": (ints("seq<char>"), lambda n, b: tuple(("-" if n < 0 else "") + "".join("0123456789abcdefghijklmnopqrstuvwxyz"[d] for d in digits(abs(n), b))), [], lambda n, b: both(compare(">", b, num(1)), compare("<=", b, num(36))), """lunaja no_sekene(ila: numa, nipa: numa): semuna<salaka>
  nijo ila >= 0 && nipa > 1 && nipa <= 36
  tekupo ila
{ (ipu ila < nipa || ila / nipa >= ila { [] } otepi { no_sekene(ila / nipa, nipa) }) + ["0123456789abcdefghijklmnopqrstuvwxyz"[ila % nipa]] }

lunaja sekene(ila: numa, nipa: numa): semuna<salaka>
  nijo nipa > 1 && nipa <= 36
{ ipu ila < 0 { "-" + no_sekene(-ila, nipa) } otepi { no_sekene(ila, nipa) } }"""),
    "read": (of("seq<char>", "int"), number, [], lambda t: both(compare(">", length(t), num(0)), every(t, lambda c, i: both(compare("<=", char("0"), c), compare("<=", c, char("9"))))), """lunaja leno_numa(sa: semuna<salaka>): numa
  tekupo |sa|
{ ipu |sa| == 0 { 0 } otepi { leno_numa(sa[..|sa| - 1]) * 10 + numa(sa[|sa| - 1]) - 48 } }"""),
    "words": (of("seq<char>", "seq<seq<char>>"), words, [], NOTHING, """lunaja suposo_kala(sa: semuna<salaka>, su: semuna<salaka>): semuna<semuna<salaka>>
  tekupo |sa|
{
  ipu |sa| == 0 { ipu |su| == 0 { [] } otepi { [su] } }
  otepi { ipu sa[0] == ' ' { (ipu |su| == 0 { [] } otepi { [su] }) + suposo_kala(sa[1..], "") } otepi { suposo_kala(sa[1..], su + [sa[0]]) } }
}

lunaja kala_nu(sa: semuna<salaka>): semuna<semuna<salaka>> { suposo_kala(sa, "") }"""),
    "fibonacci": (ints("int"), fibonacci, [], lambda n: compare(">=", n, num(0)), """lunaja to_totala(ila: numa): numa
  nijo ila >= 0
  tekupo ila
{ ipu ila < 2 { ila } otepi { to_totala(ila - 1) + to_totala(ila - 2) } }"""),
    "factors": (ints("seq<int>"), factors, [], lambda n: compare(">", n, num(0)), """lunaja suposo_nu(ila: numa, nipa: numa): semuna<numa>
  nijo ila > 0 && nipa > 1
  tekupo ila, ipu ila > nipa { ila - nipa } otepi { 0 }
{
  ipu ila == 1 || ila / nipa >= ila { [] }
  otepi { ipu ila % nipa == 0 && ila / nipa > 0 { [nipa] + suposo_nu(ila / nipa, nipa) } otepi { ipu nipa >= ila { [ila] } otepi { suposo_nu(ila, nipa + 1) } } }
}

lunaja suposo_epule(ila: numa): semuna<numa>
  nijo ila > 0
{ suposo_nu(ila, 2) }"""),
    "upper": (of("char", "char"), lambda c: c.upper() if c.isascii() else c, [], NOTHING, """lunaja lase_salaka(ele: salaka): salaka { ipu 'a' <= ele <= 'z' { salaka(numa(ele) - 32) } otepi { ele } }"""),
    "lower": (of("char", "char"), lambda c: c.lower() if c.isascii() else c, [], NOTHING, """lunaja sumole_salaka(ele: salaka): salaka { ipu 'A' <= ele <= 'Z' { salaka(numa(ele) + 32) } otepi { ele } }"""),
    "code": (of("char", "int"), ord, [], NOTHING, None),
}


class Stop(Exception):
    """値が決まらない（空の最大値、範囲の外など）か、計算が多すぎる。"""


BUDGET = [0]


def value(e, env):
    """Python で計算する。env: 名前 → 値（配列は組、文字は長さ1の str）。"""
    BUDGET[0] -= 1
    if BUDGET[0] < 0:
        raise Stop
    op, a = e.op, e.args
    if op in ("var", "cell", "at"):
        return env[a[0] if op == "var" else (op, a[0])]
    if op in ("num", "bool", "char"):
        return a[0]
    if op == "text":
        return tuple(a[0])
    if op == "&&":
        return value(a[0], env) and value(a[1], env)
    if op == "||":
        return value(a[0], env) or value(a[1], env)
    if op == "if":
        return value(a[1] if value(a[0], env) else a[2], env)
    if op == "comp":
        source, level, cond, item = value(a[0], env), *a[1:]
        out, here = [], dict(env)
        for i, x in enumerate(source):
            here["cell", level], here["at", level] = x, i
            if cond is TRUE or value(cond, here):
                out.append(value(item, here))
        return tuple(out)
    if op in ("every", "some"):
        source, level, _, item = value(a[0].args[0], env), *a[0].args[1:]
        here = dict(env)
        for i, x in enumerate(source):
            here["cell", level], here["at", level] = x, i
            if value(item, here) == (op == "some"):
                return op == "some"
        return op == "every"
    if op == "call":
        given = [value(x, env) for x in a[1:]]
        needs = LIBRARY[a[0]][3](*a[1:])
        if needs is not TRUE and not value(needs, env) or a[0] == "power" and (given[1] > 400 or abs(given[0]) > 10 ** 9) or a[0] == "factors" and given[0] > 10 ** 12:
            raise Stop
        return LIBRARY[a[0]][1](*given)
    v = [value(x, env) for x in a]
    if op == "not":
        return not v[0]
    if op == "neg":
        return -v[0]
    if op == "len":
        return len(v[0])
    if op == "list":
        return tuple(v)
    if op == "idx":
        if not 0 <= v[1] < len(v[0]):
            raise Stop
        return v[0][v[1]]
    if op == "cut":
        if not 0 <= v[1] <= v[2] <= len(v[0]):
            raise Stop
        return v[0][v[1]:v[2]]
    if op == "span":
        if v[1] - v[0] > 100_000:
            raise Stop
        return tuple(range(v[0], v[1]))
    x, y = v
    if op in "/%":
        if y == 0:
            raise Stop
        rest = x % abs(y)
        return rest if op == "%" else (x - rest) // y
    return {"+": lambda: x + y, "-": lambda: x - y, "*": lambda: x * y, "==": lambda: x == y, "!=": lambda: x != y,
            "<": lambda: x < y, "<=": lambda: x <= y, ">": lambda: x > y, ">=": lambda: x >= y}[op]()


def run(e, env, budget=200_000):
    BUDGET[0] = budget
    return value(e, env)


# ---- Logi に書き出す ----
def spell(type_):
    for old, new in (("seq", "semuna"), ("int", "numa"), ("bool", "pemija"), ("char", "salaka")):
        type_ = type_.replace(old, new)
    return type_


def kind_name(type_):
    """関数の名前の後ろに付ける、型の名前。"""
    return spell(type_).replace("<", "_").replace(">", "")


def free(e, found=None):
    """外から渡す必要がある名前（引数と、外側の繰り返しの値）。{V: 型}。"""
    @lru_cache(None)
    def look(e):
        if e.op in ("var", "cell", "at"):
            return (e,)
        out = [x for a in e.args if isinstance(a, V) for x in look(a)]
        if e.op == "comp":
            level = e.args[1]
            out = [x for x in look(e.args[0])] + [x for a in e.args[2:] for x in look(a) if not (x.op in ("cell", "at") and x.args[0] == level)]
        return tuple(dict.fromkeys(out))
    return look(e)


class Writer:
    def __init__(self):
        self.functions, self.made = [], {}

    def name(self, e):
        n = e.args[0]
        return n if e.op == "var" else {"cell": "e_", "at": "i_"}[e.op] + "_".join(DIGITS[int(d)] for d in str(n))

    def library(self, name, type_):
        """使う関数を1度だけ足して、その名前を返す。"""
        body = LIBRARY[name][4]
        last = body.split("lunaja ")[-1].split("(")[0]
        mark = kind_name(type_)
        for other in LIBRARY[name][2]:
            self.library(other, type_)
        body = body.replace("_TA", "_" + mark).replace("TA", spell(type_))
        if body not in self.functions:
            self.functions.append(body)
        return last.replace("_TA", "_" + mark)

    def loop(self, e):
        """comp → 関数の呼び出し。"""
        source, level, cond, item = e.args
        cell, at = make(inner(source.type), "cell", level), make("int", "at", level)
        given = [x for x in dict.fromkeys([*free(cond), *free(item)]) if x not in (cell, at)]
        if e not in self.made:
            words_ = "tuso" if item is cell else "jako"                                  # 選ぶ / 変える
            self.made[e] = f"{words_}_" + "_".join(DIGITS[int(d)] for d in str(len(self.made) + 1))
            me, i, a, over = self.made[e], "koto", "sasa", source.op == "span"
            more = "".join(f", {self.name(x)}: {spell(x.type)}" for x in given)
            pass_on = "".join(f", {self.name(x)}" for x in given)
            here = {cell: i if over else f"{a}[{i}]", at: i}
            one, test = f"[{self.write(item, here)}]", self.write(cond, here)
            step = f"{me}({i} + 1, {a}{pass_on})" if over else f"{me}({a}, {i} + 1{pass_on})"
            body = f"{one} + {step}" if cond is TRUE else f"ipu {test} {{ {one} + {step} }} otepi {{ {step} }}"
            needs = [x for x in needed(cond) + [x if cond is TRUE else make("bool", "==>", cond, x) for x in needed(item)] if not obvious(x)]
            if needs:                                                                        # 途中の計算に要ることは、呼ぶ側の前提（needed）が言う。関数の中では、確かめてから計算する
                body = f"ipu {' && '.join(self.write(x, here) for x in needs)} {{ {body} }} otepi {{ [] }}"
            head = f"{i}: numa, {a}: numa" if over else f"{a}: {spell(source.type)}, {i}: numa"
            limits = f"  tekupo ipu {a} > {i} {{ {a} - {i} }} otepi {{ 0 }}\n" if over else f"  tekupo |{a}| - {i}\n"
            first = "" if over else f"\n  nijo 0 <= {i} <= |{a}|"
            done = f"{i} >= {a}" if over else f"{i} == |{a}|"
            self.functions.append(f"lunaja {me}({head}{more}): {spell(e.type)}{first}\n{limits}{{ ipu {done} {{ [] }} otepi {{ {body} }} }}")
        else:
            over = source.op == "span"

        def called(swap):
            start = f"{self.write(source.args[0], swap)}, {self.write(source.args[1], swap)}" if over else f"{self.write(source, swap)}, 0"
            return f"{self.made[e]}({start}" + "".join(f", {self.write(x, swap)}" for x in given) + ")"
        return called

    def write(self, e, swap=None):
        swap = swap or {}
        w = lambda x: self.write(x, swap)      # noqa: E731
        op, a = e.op, e.args
        if e in swap:
            return swap[e]
        if op in ("var", "cell", "at"):
            return self.name(e)
        if op == "num":
            return str(a[0]) if a[0] >= 0 else f"({a[0]})"
        if op == "bool":
            return "tulue" if a[0] else "lone"
        if op == "char":
            return quoted(a[0], "'")
        if op == "text":
            return '"' + "".join(quoted(c, '"')[1:-1] for c in a[0]) + '"'
        if op == "not":
            return f"!({w(a[0])})"
        if op == "neg":
            return f"-({w(a[0])})"
        if op == "len":
            return f"|{w(a[0])}|"
        if op == "list":
            return "[" + ", ".join(map(w, a)) + "]"
        if op == "idx":
            return f"{w(a[0])}[{w(a[1])}]"
        if op == "cut":
            return f"{w(a[0])}[{w(a[1])}..{w(a[2])}]"
        if op == "if":
            return f"(ipu {w(a[0])} {{ {w(a[1])} }} otepi {{ {w(a[2])} }})"
        if op == "comp":
            return self.loop(e)(swap)
        if op in ("every", "some"):
            source, level, _, item = a[0].args if a[0].op == "comp" else (a[0], 1 + a[0].level, TRUE, make("bool", "cell", 1 + a[0].level))
            i = self.name(make("int", "at", level))
            where = w(source)
            low, high = (w(source.args[0]), w(source.args[1])) if source.op == "span" else ("0", f"|{where}|")
            cell = i if source.op == "span" else f"{where}[{i}]"
            inside = {**swap, make(inner(source.type), "cell", level): cell, make("int", "at", level): i if source.op != "span" else f"({i} - {low})"}
            body = "".join(f"{self.write(x, inside)} && " for x in needed(item) if not obvious(x)) + self.write(item, inside)
            return f"({'epule' if op == 'every' else 'alo'} {i}: {low}..{high} {{ {body} }})"
        if op == "span":
            if "lana" not in self.made:
                self.made["lana"] = "lana"
                self.functions.append("lunaja lana(ila: numa, nipa: numa): semuna<numa>\n  tekupo ipu nipa > ila { nipa - ila } otepi { 0 }\n{ ipu ila >= nipa { [] } otepi { [ila] + lana(ila + 1, nipa) } }")
            return f"lana({w(a[0])}, {w(a[1])})"
        if op == "call":
            if a[0] == "code":
                return f"numa({w(a[1])})"
            kind = e.type if a[0] == "join" else inner(a[1].type) or a[1].type
            return f"{self.library(a[0], kind)}({', '.join(map(w, a[1:]))})"
        return f"({w(a[0])} {op} {w(a[1])})"


def quoted(c, mark):
    return mark + {"\n": "\\n", "\t": "\\t", "\\": "\\\\", mark: "\\" + mark}.get(c, c) + mark


def needed(e):
    """e の値が決まるために、前もって要ること（bool の V の一覧）。繰り返しの中のことは、loop が関数の前提にする。"""
    op, a = e.op, e.args
    if op in ("&&", "if"):
        first, rest = needed(a[0]), [make("bool", "==>", a[0], x) for x in needed(a[1])]
        return first + rest + ([make("bool", "==>", no(a[0]), x) for x in needed(a[2])] if op == "if" else [])
    if op == "||":
        return needed(a[0]) + [make("bool", "==>", no(a[0]), x) for x in needed(a[1])]
    if op == "comp":
        source, level, cond, item = a
        inside = needed(cond) + [x if cond is TRUE else make("bool", "==>", cond, x) for x in needed(item)]
        return needed(source) + [make("bool", "every", make("seq<bool>", "comp", source, level, TRUE, x)) for x in inside]
    if op in ("every", "some"):
        return needed(a[0])
    out = [x for y in a if isinstance(y, V) for x in needed(y)]
    if op == "idx":
        out += [compare("<=", num(0), a[1]), compare("<", a[1], length(a[0]))]
    elif op == "cut":
        out += [compare("<=", num(0), a[1]), compare("<=", a[1], a[2]), compare("<=", a[2], length(a[0]))]
    elif op in "/%":
        out += [] if a[1].op == "num" and a[1].args[0] else [compare("!=", a[1], num(0))]
    elif op == "call" and (n := LIBRARY[a[0]][3](*a[1:])) is not TRUE:
        out.append(n)
    return list(dict.fromkeys(out))


def obvious(e, source=None):
    """証明するまでもない前提。source: いま見ている繰り返しの、もとの並び。"""
    if e.op == "==>":
        return obvious(e.args[1], source)
    if e.op == "&&":
        return all(obvious(x, source) for x in e.args)
    if e.op == "every":
        return obvious(e.args[0].args[3], e.args[0].args[0])
    if e.op in ("<=", "<", ">", ">=", "!=") and all(x.op == "num" for x in e.args):
        return run(e, {})
    if source is not None and source.op == "span" and source.args[0].op == "num" and e.args[0].op == "cell" and e.args[1].op == "num":      # low 以上の数
        low, n = source.args[0].args[0], e.args[1].args[0]
        return e.op == "!=" and low > n or e.op == ">" and low > n or e.op == ">=" and low >= n
    if e.op in ("<=", "<") and e.args[0].op == "at" and e.args[1].op == "len" and e.args[1].args[0] is source:
        return True
    return e.op == "<=" and e.args[0] is num(0) and e.args[1].op in ("len", "at")


def program(name, params, e, leave=()):
    """leave は、書かない前提（いつも成り立ちそうなもの。なくてよいかは、証明器が確かめる）。

    e を返す関数 name と、使う関数を、Logi で書く。params: [(名前, 型)]"""
    w = Writer()
    body = w.write(e)
    asks = [w.write(x) for x in needed(e) if not obvious(x) and x not in leave]
    head = f"lunaja {name}({', '.join(f'{n}: {spell(t)}' for n, t in params)}): {spell(e.type)}" + "".join(f"\n  nijo {x}" for x in dict.fromkeys(asks))
    if body.startswith("(") and body.endswith(")") and balanced(body[1:-1]):
        body = body[1:-1]
    return "\n\n".join([*w.functions, f"{head}\n{{ {body} }}"]) + "\n"


def balanced(t):
    depth = 0
    for c in t:
        depth += (c == "(") - (c == ")")
        if depth < 0:
            return False
    return depth == 0
