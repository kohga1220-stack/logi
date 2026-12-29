"""条件を書く Logi の文の文法と、すべての読み方を数える構文解析。

文法は表（規則の一覧）で持つ。読み方が1つに決まるかは、規則から作れる木を全部作って数える（思い込みで決めない）。
DECIDED は、この試作で使う文法。UNDECIDED は、docs/grammar.md に結びつきの順番が書かれていないとおりに書いた文法で、比較用。

範囲は、`pote epule i inute 0..5, 文`（0..5 の中のすべての i について）と `i ta 文 alo inute 0..5`（〜である i が 0..5 の中にある）。

語はどれも辞書にある: no（否定）pio（です）moli（もっと）lase（大きい）sumole（小さい）tanute（より）seme … tote（〜と同じ）
e（と）o（または）pote（〜のために）epule（すべての）alo（ある）inute（〜の中に）ta（関係節）ipu（もし）onuli（だけ）tulue（本当の）lone（間違った）。計算の式は記号のまま、1つの名詞句として文に入れる。
"""

from dataclasses import replace
from functools import lru_cache

from .. import keywords
from .. import syntax as s
from ..errors import LogiError
from ..unparse import unparse

WORDS = {"no", "pio", "moli", "lase", "sumole", "tanute", "seme", "tote", "e", "o", "pote", "inute", "ta", "onuli"}
DIGITS = {w: n for n, w in enumerate(["ni", "pa", "to", "te", "ku", "pe", "so", "se", "wa", "ja"])}
UNITS = {"pulu": 10, "kupulu": 100, "mipulu": 1000}
RESERVED = WORDS | set(DIGITS) | set(UNITS)      # 文に出てくる名前（変数・引数・関数）には使えない


def _compare(op):
    def build(x, *rest):
        negated, y = "no" in rest, rest[-1]
        node = s.Compare([x, y], [(op, x.pos)], x.pos)
        return s.Unary("!", node, x.pos) if negated else node
    return build


def _truth(value):
    def build(x, *rest):
        return s.Unary("!", x, x.pos) if ("no" in rest) == value else x
    return build


def _join(op):
    return lambda a, _, b: s.Binary(op, a, b, a.pos)


CLAUSES = []
for no in ([], ["no"]):
    CLAUSES += [
        ("C", ["TERM", *no, "pio", "moli", "sumole", "tanute", "TERM"], _compare("<")),
        ("C", ["TERM", *no, "pio", "moli", "lase", "tanute", "TERM"], _compare(">")),
        ("C", ["TERM", *no, "pio", "seme", "tote", "TERM"], _compare("==")),
        ("C", ["TERM", *no, "pio", "tulue"], _truth(True)),
        ("C", ["TERM", *no, "pio", "lone"], _truth(False)),
        ("C", ["TERM", *no, "pio", "FORM"], lambda x, *rest: s.Unary("!", s.Is(x, rest[-1], x.pos), x.pos) if "no" in rest else s.Is(x, rest[-1], x.pos)),
    ]


def _range(kind, x, limits, body):
    if not isinstance(x, s.Name):
        raise LogiError("範囲の変数は、1つの名前で書きます", x.pos)
    return s.Quantifier(kind, [s.Range(x.name, *limits, x.pos)], body, x.pos)


SAME = lambda x: x      # noqa: E731
EVERY = lambda *p: _range("forall", p[2], p[4], p[6])      # noqa: E731
SOME = lambda *p: _range("exists", p[0], p[-1], p[2])      # noqa: E731
IF = lambda _, a, __, b: s.Binary("==>", a, b, a.pos)      # noqa: E731
# e は o より強く結ぶ。ipu A, B は、コンマの前と後ろの全体にかかる
ONLY_IF = lambda a, _, __, ___, ____, _____, b: s.Compare([a, b], [("==", a.pos)], a.pos)      # noqa: E731
DECIDED = CLAUSES + [
    # 「A, ipu e onuli ipu B」（A は、B のとき、そのときだけ）。左は1つの節だけ
    ("TEXT", ["C", ",", "ipu", "e", "onuli", "ipu", "TEXT"], ONLY_IF),
    ("TEXT", ["ipu", "OR", ",", "TEXT"], IF), ("TEXT", ["OR"], SAME),
    ("TEXT", ["pote", "epule", "TERM", "inute", "RANGE", ",", "TEXT"], EVERY),
    ("C", ["TERM", "ta", "OR", "alo", "inute", "RANGE"], SOME),
    # 「ある」の中身の終わりにだけ、「すべての」を1つ置ける。alo で閉じるので、どこまでかかるかは1通り
    ("C", ["TERM", "ta", "ALL", "alo", "inute", "RANGE"], SOME), ("C", ["TERM", "ta", "AND", "e", "ALL", "alo", "inute", "RANGE"], lambda x, ta, a, e, b, alo, inute, r: SOME(x, ta, _join("&&")(a, e, b), alo, inute, r)),
    ("ALL", ["pote", "epule", "TERM", "inute", "RANGE", ",", "OR"], EVERY), ("ALL", ["pote", "epule", "TERM", "inute", "RANGE", ",", "ALL"], EVERY),
    ("OR", ["OR", "o", "AND"], _join("||")), ("OR", ["AND"], SAME),
    ("AND", ["AND", "e", "C"], _join("&&")), ("AND", ["C"], SAME),
]


# --- 人がよく使う言い方（番号を使わない）---
# 「epule numa inute sa alo inute su」（sa の中のすべての数は、su の中にある）。述語は、いまの1つ（X）についての条件を作る関数で持つ
def _free(*terms):
    """式に出てこない、番号の仮の名前を2つ。本当の名前は、文を読み終えてから named が付ける。"""
    used = {x for t in terms for x in _names(t)}
    return [n for n in ("?0", "?1", "?2", "?3", "?4", "?5", "?6") if n not in used][:2]


def named(expr, taken):
    """仮の名前を、taken にも式にもない名前に置きかえる。"""
    taken, by = taken | set(_names(expr)), {}
    fresh = (n for n in (*("i", "u", "ila", "ulo", "ikilu", "umolo"), *(f"i_{k}" for k in ("pa", "to", "te", "ku", "pe", "so", "se", "wa", "ja"))) if n not in taken)

    def go(x):
        if isinstance(x, (list, tuple)):
            return type(x)(go(y) for y in x)
        if not hasattr(x, "__dataclass_fields__"):
            return x
        new = {f: go(getattr(x, f)) for f in x.__dataclass_fields__ if f != "pos"}
        if isinstance(x, (s.Name, s.Range)) and x.name.startswith("?"):
            if x.name not in by:
                by[x.name] = next(fresh)
            new["name"] = by[x.name]
        return replace(x, **new)
    return go(expr) if any(n.startswith("?") for n in _names(expr)) else expr


def _names(node):
    if isinstance(node, (s.Name, s.Range)):
        yield node.name
    for f in getattr(node, "__dataclass_fields__", ()):
        for x in (v if isinstance(v := getattr(node, f), (list, tuple)) else [v]):
            yield from _names(x)


def _span(a):
    """(配列, 番号の範囲)。a[..k] や a[k..] は、切り取らずに、元の配列の番号の範囲にする（証明しやすく、読みやすい）。"""
    if isinstance(a, s.Slice):
        return a.array, a.low or s.Num("0", a.pos), a.high or s.Length(a.array, a.pos)
    return a, s.Num("0", a.pos), s.Length(a, a.pos)


def _inside(x, b):
    """x が、配列 b の中にある。"""
    n, (whole, low, high) = _free(x, b)[0], _span(b)
    return s.Quantifier("exists", [s.Range(n, low, high, b.pos)], s.Compare([s.Index(whole, s.Name(n, b.pos), b.pos), x], [("==", b.pos)], b.pos), b.pos)


def _each(_, __, ___, a, holds):
    n, (whole, low, high) = _free(a, *holds.terms)[0], _span(a)
    return s.Quantifier("forall", [s.Range(n, low, high, a.pos)], holds.of(s.Index(whole, s.Name(n, a.pos), a.pos)), a.pos)


def _different(_, __, ___, a, *____):
    (i, u), (whole, low, high) = _free(a), _span(a)
    first, second = s.Name(i, a.pos), s.Name(u, a.pos)
    return s.Quantifier("forall", [s.Range(i, low, high, a.pos), s.Range(u, s.Binary("+", first, s.Num("1", a.pos), a.pos), high, a.pos)],
                        s.Compare([s.Index(whole, first, a.pos), s.Index(whole, second, a.pos)], [("!=", a.pos)], a.pos), a.pos)


class _Holds:
    """述語。of(x) は、x についての条件。"""

    def __init__(self, of, *terms):
        self.of, self.terms = of, terms


def _than_all(op):
    """〜は、a の中のすべての数より大きい（小さい）。"""
    return lambda *r: lambda x: _each(None, None, None, r[-1], _Holds(lambda one: _compare(op)(x, one), x))


def _both(a, b):
    return _Holds(lambda x: s.Binary("&&", _inside(x, a), _inside(x, b), x.pos), a, b)


def _not(of):
    return lambda x: s.Unary("!", of(x), x.pos)


def _is(name):
    return lambda x: s.Call(name.text, [x], name.pos)


def _each_such(every, name, thing, inute, a, holds):
    """epule 名前 numa inute a …（a の中の、〜な数はすべて…）。名前は、自分で作った、引数1つの条件。"""
    return _each(every, thing, inute, a, _Holds(lambda x: s.Binary("==>", _is(name)(x), holds.of(x), x.pos), *holds.terms))


EVERYDAY = [("C", ["epule", "MADE", "THING", "inute", "TERM", "HOLDS"], _each_such),
            ("C", ["TERM", "pio", "MADE"], lambda x, _, name: _is(name)(x)), ("C", ["TERM", "no", "pio", "MADE"], lambda x, *r: s.Unary("!", _is(r[-1])(x), x.pos)),
            ("HOLD", ["pio", "MADE"], lambda _, name: _Holds(_is(name))), ("HOLD", ["no", "pio", "MADE"], lambda *r: _Holds(_not(_is(r[-1])))),
            ("C", ["epule", "THING", "inute", "TERM", "HOLDS"], _each), ("C", ["epule", "THING", "inute", "TERM", "pio", "tipe"], _different),
            ("C", ["TERM", "alo", "inute", "TERM"], lambda x, _, __, b: _inside(x, b)), ("C", ["TERM", "no", "alo", "inute", "TERM"], lambda x, *r: s.Unary("!", _inside(x, r[-1]), x.pos)),
            ("HOLDS", ["HOLDS", "e", "HOLD"], lambda a, _, b: _Holds(lambda x: s.Binary("&&", a.of(x), b.of(x), x.pos), *a.terms, *b.terms)), ("HOLDS", ["HOLD"], SAME),
            ("C", ["TERM", "alo", "inute", "TERM", "e", "TERM"], lambda x, _, __, a, ___, b: _both(a, b).of(x)),      # 〜は、a と b の、両方の中にある
            ("HOLD", ["alo", "inute", "TERM", "e", "TERM"], lambda _, __, a, ___, b: _both(a, b)),
            ("HOLD", ["alo", "inute", "TERM"], lambda _, __, b: _Holds(lambda x: _inside(x, b), b)),
            ("HOLD", ["no", "alo", "inute", "TERM"], lambda *r: _Holds(_not(lambda x: _inside(x, r[-1])), r[-1]))]
for no in ([], ["no"]):
    for op, words in (("<", ["moli", "sumole", "tanute"]), (">", ["moli", "lase", "tanute"]), ("==", ["seme", "tote"])):
        EVERYDAY.append(("HOLD", [*no, "pio", *words, "TERM"], lambda *r, op=op: _Holds(lambda x: _compare(op)(x, *r), r[-1])))
EMPTY = lambda a: s.Compare([s.Length(a, a.pos), s.Num("0", a.pos)], [("==", a.pos)], a.pos)      # noqa: E731
for op, word in (("<", "sumole"), (">", "lase")):                                      # 否定（すべてより大きいのではない）は、2通りに取れるので読まない
    words = ["pio", "moli", word, "tanute", "epule", "THING", "inute", "TERM"]
    EVERYDAY += [("C", ["TERM", *words], lambda x, *r, op=op: _than_all(op)(*r)(x)), ("HOLD", words, lambda *r, op=op: _Holds(_than_all(op)(*r), r[-1]))]
for no in ([], ["no"]):
    for words, of in ((["pio", "ekoe", "tote", "TERM"], lambda y: lambda x: _compare("==")(x, y)), (["pio", "TERM"], lambda y: lambda x: _compare("==")(x, y)),
                      (["pio", "THING", "inute", "TERM"], lambda a: lambda x: _inside(x, a))):
        EVERYDAY += [("C", ["TERM", *no, *words], lambda x, *r, of=of: (_not(of(r[-1])) if "no" in r else of(r[-1]))(x)),
                     ("HOLD", [*no, *words], lambda *r, of=of: _Holds(_not(of(r[-1])) if "no" in r else of(r[-1]), r[-1]))]
    EVERYDAY.append(("C", ["TERM", *no, "pio", "eme"], lambda a, *r: s.Unary("!", EMPTY(a), a.pos) if "no" in r else EMPTY(a)))      # 配列が空
DECIDED = DECIDED + EVERYDAY
UNDECIDED = CLAUSES + [
    ("TEXT", ["S"], SAME), ("S", ["C"], SAME), ("S", ["ipu", "S", ",", "S"], IF),
    ("S", ["S", "e", "S"], _join("&&")), ("S", ["S", "o", "S"], _join("||")),
]


def readings(tokens, grammar, start="TEXT"):
    """tokens: [(種類, 値)]。start として読める木を、すべて返す。"""
    kinds = [k for k, _ in tokens]
    left = {lhs for lhs, _, _ in grammar}
    n = len(tokens)
    usable = {}                                     # この文に出てこない語を使う規則は、はじめから外す（速くするだけで、読み方は変わらない）
    for lhs, rhs, build in grammar:
        if all(x in left or x in kinds for x in rhs):
            usable.setdefault(lhs, []).append((tuple(rhs), build))

    @lru_cache(None)
    def trees(symbol, i, j):
        if symbol not in left:
            return (tokens[i][1],) if j == i + 1 and kinds[i] == symbol else ()
        return tuple(build(*parts) for rhs, build in usable.get(symbol, ()) for parts in split(rhs, i, j))

    @lru_cache(None)
    def split(rhs, i, j):
        if len(rhs) == 1:
            return tuple((t,) for t in trees(rhs[0], i, j))
        if j - i < len(rhs) or rhs[-1] not in left and kinds[j - 1] != rhs[-1] or rhs[0] not in left and kinds[i] != rhs[0]:
            return ()
        if rhs[0] not in left:
            return tuple((tokens[i][1], *rest) for rest in split(rhs[1:], i + 1, j))
        # 残りの記号は1つに1語以上いるので、最初の記号が取れるのは j - 残りの数 まで
        return tuple((t, *rest) for k in range(i + 1, j - len(rhs) + 2)
                     for t in trees(rhs[0], i, k) for rest in split(rhs[1:], k, j))

    return trees(start, 0, n) if n else ()


def numeral(words):
    """数詞の並び（docs/grammar.md §5）→ 数。並びが数にならなければ None。例: to mipulu ni kupulu to pulu pe = 2025"""
    total, last, i = 0, 10000, 0
    while i < len(words):
        if words[i] not in DIGITS:
            return None
        unit = UNITS.get(words[i + 1], 1) if i + 1 < len(words) else 1
        if unit >= last:
            return None
        total, last = total + DIGITS[words[i]] * unit, unit
        i += 1 if unit == 1 else 2
    return total


TABLE = keywords.load()
CONTENTS = TABLE["contents"]


class NotSayable(Exception):
    """この条件は、いまの文の文法では言えない。"""


def write_term(e, least=0):
    """計算の式を、記号のまま書く（必要な括弧だけつける）。"""
    level = {"+": 1, "-": 1, "*": 2, "/": 2, "%": 2}

    def go(e, least):
        if isinstance(e, s.Num):
            return e.value
        if isinstance(e, (s.Real, s.Char, s.Text)):
            return unparse(e)
        if isinstance(e, s.Convert):
            return f"{TABLE[e.type]}({go(e.value, 0)})"
        if isinstance(e, s.Name):
            return e.name
        if isinstance(e, s.Call):
            return f"{e.name}({', '.join(go(a, 0) for a in e.args)})"
        if isinstance(e, s.Make):
            return f"{e.form}({', '.join(go(a, 0) for a in e.args)})" if e.args else e.form
        if isinstance(e, s.Part):
            return f"{go(e.value, 4)}.{e.name}"
        if isinstance(e, s.Array):
            return f"[{', '.join(go(x, 0) for x in e.items)}]"
        if isinstance(e, s.Length):
            return f"|{go(e.array, 0)}|"
        if isinstance(e, s.Contents):
            return f"{CONTENTS}({go(e.array, 0)})"
        if isinstance(e, (s.Index, s.Slice, s.Update)):
            base = go(e.array, 4)
            if isinstance(e, s.Index):
                return f"{base}[{go(e.index, 0)}]"
            if isinstance(e, s.Update):
                return f"{base}[{go(e.index, 0)} := {go(e.value, 0)}]"
            return f"{base}[{go(e.low, 0) if e.low else ''}..{go(e.high, 0) if e.high else ''}]"
        if isinstance(e, s.Unary) and e.op == "-":
            return "-" + go(e.operand, 3)
        if isinstance(e, s.Binary) and e.op in level:
            k = level[e.op]
            text = f"{go(e.left, k)} {e.op} {go(e.right, k + 1)}"
            return text if k >= least else f"({text})"
        raise NotSayable("計算の式の中に、条件か、もし（ipu）がある")
    if least == 0 and isinstance(e, s.Num) and int(e.value) < 10:
        return next(w for w, n in DIGITS.items() if n == int(e.value))
    return go(e, least)


def write(e):
    """条件の式 → Logi の文（終わりの「.」は付けない）。"""
    phrase = {"<": "pio moli sumole tanute", ">": "pio moli lase tanute", "==": "pio seme tote",
              ">=": "no pio moli sumole tanute", "<=": "no pio moli lase tanute", "!=": "no pio seme tote"}

    def text(e):
        """0 = もし、1 = o、2 = e、3 = 1つの節。(強さ, 文)"""
        if isinstance(e, s.Compare):
            parts = [f"{write_term(a)} {phrase[op]} {write_term(b)}" for (op, _), a, b in zip(e.ops, e.operands, e.operands[1:])]
            return 3 if len(parts) == 1 else 2, " e ".join(parts)
        if isinstance(e, s.Binary) and e.op in ("&&", "||", "==>"):
            level = {"==>": 0, "||": 1, "&&": 2}[e.op]
            (la, a), (lb, b) = text(e.left), text(e.right)
            if e.op == "==>" and la > 0:
                return 0, f"ipu {a}, {b}"
            if e.op == "==>" or la < level or lb < level:
                raise NotSayable("文には括弧がないので、この順番では結べない")
            return level, f"{a} {'o' if e.op == '||' else 'e'} {b}"
        if isinstance(e, s.Unary) and e.op == "!":
            if isinstance(e.operand, (s.Name, s.Call, s.Index, s.Part)):
                return 3, f"{write_term(e.operand)} pio lone"
            if isinstance(e.operand, s.Is):
                return 3, f"{write_term(e.operand.value)} no pio {e.operand.form}"
            if isinstance(e.operand, s.Compare) and len(e.operand.ops) == 1:
                (op, pos), = e.operand.ops
                return text(s.Compare(e.operand.operands, [(FLIP[op], pos)], e.pos))
            raise NotSayable("節のまとまりを否定する言い方がない")
        if isinstance(e, (s.Name, s.Call, s.Index, s.Part)):
            return 3, f"{write_term(e)} pio tulue"
        if isinstance(e, s.Is):
            return 3, f"{write_term(e.value)} pio {e.form}"
        if isinstance(e, s.Quantifier):
            level, said = text(e.body) if e.kind == "forall" else inner(e.body)
            if e.kind == "exists" and level == 0:
                raise NotSayable("「ある」の中に、もし や、途中の すべての は入れられない")
            for r in reversed(e.ranges):
                limits = f"{write_term(r.low, 1)}..{write_term(r.high, 1)}"
                said = f"pote epule {r.name} inute {limits}, {said}" if e.kind == "forall" else f"{r.name} ta {said} alo inute {limits}"
            return 0 if e.kind == "forall" else 3, said
        raise NotSayable("真偽の値そのものは、文にならない")

    def inner(e):
        """「ある」の中身。終わりにだけ「すべての」を1つ置ける（その中に、もし は入れられない）。"""
        front, last = (e.left, e.right) if isinstance(e, s.Binary) and e.op == "&&" else (None, e)
        if not (isinstance(last, s.Quantifier) and last.kind == "forall"):
            return text(e)
        body = last.body
        while isinstance(body, s.Quantifier) and body.kind == "forall":
            body = body.body
        level, said = text(front) if front else (2, "")
        if level < 2 or text(body)[0] == 0:
            return 0, ""
        return 2, f"{said} e {text(last)[1]}" if front else text(last)[1]
    return text(e)[1]


FLIP = {"<": ">=", ">": "<=", "==": "!=", ">=": "<", "<=": ">", "!=": "=="}


def negated(e):
    """e の否定。否定を、いちばん内側の比較や真偽の値まで押しこむ。"""
    if isinstance(e, s.Unary) and e.op == "!":
        return e.operand
    if isinstance(e, s.Compare):
        found = [s.Compare([a, b], [(FLIP[op], pos)], e.pos) for (op, pos), a, b in zip(e.ops, e.operands, e.operands[1:])]
        out = found[0]
        for x in found[1:]:
            out = s.Binary("||", out, x, e.pos)
        return out
    if isinstance(e, s.Quantifier):
        return s.Quantifier("exists" if e.kind == "forall" else "forall", e.ranges, negated(e.body), e.pos)
    if isinstance(e, s.Binary) and e.op == "==>":
        return s.Binary("&&", e.left, negated(e.right), e.pos)
    if isinstance(e, s.Binary) and e.op in ("&&", "||"):
        return s.Binary("||" if e.op == "&&" else "&&", negated(e.left), negated(e.right), e.pos)
    if isinstance(e, s.Bool):
        return s.Bool(not e.value, e.pos)
    return s.Unary("!", e, e.pos)


def write_all(e):
    """条件の式 → 文の一覧。1文で言えない「真偽の値が、条件の結果と同じ」は、「本当なら〜」「間違いなら〜でない」の2文にする。
    「と」（&&）でつないだ条件も、1文で言えなければ、分けて言う。"""
    def pieces(e):
        if isinstance(e, s.Quantifier) and e.kind == "forall":
            return [s.Quantifier("forall", e.ranges, x, e.pos) for x in pieces(e.body)]
        if isinstance(e, s.Binary) and e.op == "&&":
            return pieces(e.left) + pieces(e.right)
        if isinstance(e, s.Compare) and len(e.ops) == 1 and e.ops[0][0] == "==":
            a, b = e.operands
            if isinstance(a, (s.Compare, s.Quantifier)) or isinstance(a, (s.Unary, s.Binary)) and a.op in ("!", "&&", "||", "==>"):
                a, b = b, a
            if isinstance(a, (s.Name, s.Call, s.Index)) and (isinstance(b, (s.Compare, s.Quantifier))
                                                              or isinstance(b, (s.Unary, s.Binary)) and b.op in ("!", "&&", "||", "==>")):
                return [s.Binary("==>", a, b, e.pos), s.Binary("==>", s.Unary("!", a, e.pos), negated(b), e.pos)]
        return [e]
    for way in (lambda: [e], lambda: pieces(e), lambda: sayable(e)):
        try:
            return [write(x) for x in way()]
        except NotSayable as problem:
            last = problem
    raise last


def is_condition(e):
    return isinstance(e, (s.Compare, s.Quantifier, s.Bool)) or isinstance(e, (s.Unary, s.Binary)) and e.op in ("!", "&&", "||", "==>")


def choice(e):
    """計算の式の中の、いちばん初めの「もし」。範囲の変数を使う「すべての」「ある」の中は見ない。"""
    if isinstance(e, s.IfExpr):
        return e
    if isinstance(e, s.Quantifier) or not hasattr(e, "__dataclass_fields__"):
        return None
    for f in e.__dataclass_fields__:
        x = getattr(e, f)
        for y in x if isinstance(x, list) else [x]:
            found = choice(y)
            if found is not None:
                return found
    return None


def partial(e):
    """値がないことのある式（配列の要素・切り出し・割り算）が入っているか。"""
    if isinstance(e, (s.Index, s.Slice, s.Update, s.Call)) or isinstance(e, s.Binary) and e.op in "/%":
        return True
    return any(partial(y) for f in getattr(e, "__dataclass_fields__", ()) for x in [getattr(e, f)]
               for y in (x if isinstance(x, list) else [x]) if hasattr(y, "__dataclass_fields__"))


def instead(e, old, new):
    if e is old:
        return new
    if isinstance(e, list):
        return [instead(x, old, new) for x in e]
    if hasattr(e, "__dataclass_fields__") and not hasattr(e, "line"):
        return type(e)(**{f: instead(getattr(e, f), old, new) for f in e.__dataclass_fields__})
    return e


def clauses(e, sign=True, most=24):
    """条件を、「または」でつないだ組の一覧（全部が成り立つ）に直す。組の中身は、比較・真偽の値・「すべての」・「ある」。sign が偽なら、e の否定。"""
    def both(a, b):
        return a + b

    def either(a, b):
        if len(a) * len(b) > most:
            raise NotSayable("文に分けると、多くなりすぎる")
        return [x + y for x in a for y in b]
    go = lambda x, keep=True: clauses(x, sign == keep, most)      # noqa: E731
    if isinstance(e, s.Unary) and e.op == "!":
        return go(e.operand, False)
    if isinstance(e, s.Binary) and e.op in ("&&", "||"):
        if (e.op == "&&") != sign:
            return either(go(e.left), go(e.right))
        right = go(e.right)
        if partial(e.right) and not partial(e.left):                         # 「a かつ b」の b が、a のときだけ意味をもつとき（番号の範囲など）
            right = either(go(e.left, False), right)
        return both(go(e.left), right)
    if isinstance(e, s.Binary) and e.op == "==>":
        return (either if sign else both)(go(e.left, False), go(e.right))
    if isinstance(e, s.IfExpr):
        return both(either(clauses(e.cond, False, most), go(e.then)), either(clauses(e.cond, True, most), go(e.other)))
    if isinstance(e, s.Bool):
        return [] if e.value == sign else [[]]
    if isinstance(e, s.Compare) and len(e.ops) > 1:
        out = s.Compare(e.operands[:2], e.ops[:1], e.pos)
        for op, a, b in zip(e.ops[1:], e.operands[1:], e.operands[2:]):
            out = s.Binary("&&", out, s.Compare([a, b], [op], e.pos), e.pos)
        return go(out)
    if isinstance(e, s.Compare) and e.ops[0][0] in ("==", "!=") and any(is_condition(x) for x in e.operands):       # 条件どうしが同じ
        a, b = e.operands
        same = sign == (e.ops[0][0] == "==")
        return both(either(clauses(a, False, most), clauses(b, same, most)), either(clauses(a, True, most), clauses(b, not same, most)))
    inner = choice(e)
    if inner is not None:                                                    # x == (もし c なら a、でなければ b) は、2つに分ける
        return both(either(clauses(inner.cond, False, most), go(instead(e, inner, inner.then))),
                    either(clauses(inner.cond, True, most), go(instead(e, inner, inner.other))))
    return [[e if sign else negated(e)]]


def joined(parts, op):
    out = parts[0]
    for x in parts[1:]:
        out = s.Binary(op, out, x, x.pos)
    return out


def sayable(e):
    """括弧がなくても言えるように、条件を分けて言い直したもの（全部合わせると、もとと同じ意味）。"""
    out = []
    for group in clauses(e):
        if not group:
            raise NotSayable("真偽の値そのものは、文にならない")
        every = [x for x in group if isinstance(x, s.Quantifier) and x.kind == "forall"]
        rest = [some(x) for x in group if not (isinstance(x, s.Quantifier) and x.kind == "forall")]
        if not every:
            out.append(joined(rest, "||"))
            continue
        if any(isinstance(x, s.Quantifier) for x in rest):
            raise NotSayable("「すべての」と「ある」を、または でつなぐ言い方がない")
        given = [some(negated(x)) for x in every[1:] + rest]
        for body in sayable(every[0].body):
            whole = s.Quantifier("forall", every[0].ranges, body, e.pos)
            out.append(s.Binary("==>", joined(given, "&&"), whole, e.pos) if given else whole)
    return out


def some(e):
    """「ある」の中身を、「と」の組を「または」でつないだ形に直す（この形なら、括弧がいらない）。"""
    if not (isinstance(e, s.Quantifier) and e.kind == "exists"):
        return e
    groups = [[some(negated(x)) for x in group] for group in clauses(e.body, False)]
    if any(isinstance(x, s.Quantifier) and x.kind == "forall" for g in groups for x in g) or not all(groups):
        raise NotSayable("「ある」の中に、もし や、途中の すべての は入れられない")
    return s.Quantifier("exists", e.ranges, joined([joined(g, "&&") for g in groups], "||"), e.pos)
