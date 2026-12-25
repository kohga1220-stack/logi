"""条件を書く Logi の文の文法と、すべての読み方を数える構文解析。

文法は表（規則の一覧）で持つ。読み方が1つに決まるかは、規則から作れる木を全部作って数える（思い込みで決めない）。
DECIDED は、この試作で使う文法。UNDECIDED は、docs/grammar.md に結びつきの順番が書かれていないとおりに書いた文法で、比較用。

範囲は、`pote epule i inute 0..5, 文`（0..5 の中のすべての i について）と `i ta 文 alo inute 0..5`（〜である i が 0..5 の中にある）。

語はどれも辞書にある: no（否定）pio（です）moli（もっと）lase（大きい）sumole（小さい）tanute（より）seme … tote（〜と同じ）
e（と）o（または）pote（〜のために）epule（すべての）alo（ある）inute（〜の中に）ta（関係節）ipu（もし）tulue（本当の）lone（間違った）。計算の式は記号のまま、1つの名詞句として文に入れる。
"""

from functools import lru_cache

from .. import keywords
from .. import syntax as s
from ..errors import LogiError

WORDS = {"no", "pio", "moli", "lase", "sumole", "tanute", "seme", "tote", "e", "o", "pote", "inute", "ta"}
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
DECIDED = CLAUSES + [
    ("TEXT", ["ipu", "OR", ",", "TEXT"], IF), ("TEXT", ["OR"], SAME),
    ("TEXT", ["pote", "epule", "TERM", "inute", "RANGE", ",", "TEXT"], EVERY),
    ("C", ["TERM", "ta", "OR", "alo", "inute", "RANGE"], SOME),
    ("OR", ["OR", "o", "AND"], _join("||")), ("OR", ["AND"], SAME),
    ("AND", ["AND", "e", "C"], _join("&&")), ("AND", ["C"], SAME),
]
UNDECIDED = CLAUSES + [
    ("TEXT", ["S"], SAME), ("S", ["C"], SAME), ("S", ["ipu", "S", ",", "S"], IF),
    ("S", ["S", "e", "S"], _join("&&")), ("S", ["S", "o", "S"], _join("||")),
]


def readings(tokens, grammar, start="TEXT"):
    """tokens: [(種類, 値)]。start として読める木を、すべて返す。"""
    kinds = [k for k, _ in tokens]
    left = {lhs for lhs, _, _ in grammar}
    n = len(tokens)

    @lru_cache(None)
    def trees(symbol, i, j):
        if symbol not in left:
            return (tokens[i][1],) if j == i + 1 and kinds[i] == symbol else ()
        return tuple(build(*parts) for lhs, rhs, build in grammar if lhs == symbol for parts in split(tuple(rhs), i, j))

    @lru_cache(None)
    def split(rhs, i, j):
        if len(rhs) == 1:
            return tuple((t,) for t in trees(rhs[0], i, j))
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


CONTENTS = keywords.load()["contents"]


class NotSayable(Exception):
    """この条件は、いまの文の文法では言えない。"""


def write_term(e, least=0):
    """計算の式を、記号のまま書く（必要な括弧だけつける）。"""
    level = {"+": 1, "-": 1, "*": 2, "/": 2, "%": 2}

    def go(e, least):
        if isinstance(e, s.Num):
            return e.value
        if isinstance(e, s.Name):
            return e.name
        if isinstance(e, s.Call):
            return f"{e.name}({', '.join(go(a, 0) for a in e.args)})"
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
            if isinstance(e.operand, (s.Name, s.Call, s.Index)):
                return 3, f"{write_term(e.operand)} pio lone"
            if isinstance(e.operand, s.Compare) and len(e.operand.ops) == 1:
                (op, pos), = e.operand.ops
                return text(s.Compare(e.operand.operands, [(FLIP[op], pos)], e.pos))
            raise NotSayable("節のまとまりを否定する言い方がない")
        if isinstance(e, (s.Name, s.Call, s.Index)):
            return 3, f"{write_term(e)} pio tulue"
        if isinstance(e, s.Quantifier):
            level, said = text(e.body)
            if e.kind == "exists" and level == 0:
                raise NotSayable("「ある」の中に、もし や すべての は入れられない")
            for r in reversed(e.ranges):
                limits = f"{write_term(r.low, 1)}..{write_term(r.high, 1)}"
                said = f"pote epule {r.name} inute {limits}, {said}" if e.kind == "forall" else f"{r.name} ta {said} alo inute {limits}"
            return 0 if e.kind == "forall" else 3, said
        raise NotSayable("真偽の値そのものは、文にならない")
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
    try:
        return [write(e)]
    except NotSayable:
        return [write(x) for x in pieces(e)]
