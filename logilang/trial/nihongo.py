"""条件を、日本語で読み返す。書いた条件が、言いたかったことかを、Logi の文も式も読まずに確かめるためのもの。

翻訳機は使わない。式の形から、決まった言い方で組み立てる。ちがう意味の条件が、同じ日本語になることがないように、まとまりは「」で囲む。
番号は、この言語と同じで 0 から数える。
"""

import csv
import re
from pathlib import Path

from .. import syntax as s
from ..kinds import spell
from ..to_dafny import used_names
from ..unparse import unparse
from .parser import names

DICTIONARY = Path(__file__).resolve().parents[2] / "dictionary" / "final.csv"

LESS = {"<": "より小さい", ">": "より大きい", "<=": "以下", ">=": "以上"}
LEVELS = {"+": 1, "-": 1, "*": 2, "/": 2, "%": 2}
LINK = {"<": "より小さく", ">": "より大きく", "<=": "以下で", ">=": "以上で", "==": "と同じで", "!=": "と違い"}


def amount(e, least=0, divided=False):
    """計算の式。長さ・中身・型を変えるところは言葉にし、ほかは式のまま。least: 0 = そのまま、1 = 足し算の中、2 = 掛け算の中、3 = 掛け算の右や符号の中。
    整数を小数にする wusaka(…) は、割り算の中でだけ残す（整数の割り算は、切り捨てるので、値が違う）。"""
    if isinstance(e, (s.Length, s.Contents)):
        text = f"{amount(e.array)} の{'長さ' if isinstance(e, s.Length) else '中身'}"
        return f"({text})" if least else text
    if isinstance(e, s.Convert) and e.type == "real" and not divided:
        return amount(e.value, least)
    if isinstance(e, s.Unary) and e.op == "-":
        return f"-{amount(e.operand, 3, divided)}"
    if isinstance(e, s.Binary) and e.op in LEVELS:
        level = LEVELS[e.op]
        divided = divided or e.op == "/"
        text = f"{amount(e.left, level, divided)} {e.op} {amount(e.right, level + 1, divided)}"
        return text if level >= least else f"({text})"
    if isinstance(e, s.Call) and not any(map(truth, e.args)):
        return f"{e.name}({', '.join(map(amount, e.args))})"
    return unparse(e)


def truth(e):
    """条件か（値としての真偽ではなく、文にできる形か）。"""
    return isinstance(e, (s.Compare, s.Quantifier, s.Is)) or isinstance(e, (s.Unary, s.Binary)) and e.op in ("!", "&&", "||", "==>")


def zero(e):
    return isinstance(e, s.Num) and int(e.value) == 0


def whole(r, array):
    """範囲 r が、配列 array の全部の番号か。"""
    return zero(r.low) and isinstance(r.high, s.Length) and unparse(r.high.array) == unparse(array)


def member(e):
    """「x は a の中にある」なら (x, a, 範囲)。"""
    if not (isinstance(e, s.Quantifier) and e.kind == "exists" and len(e.ranges) == 1 and isinstance(e.body, s.Compare) and [op for op, _ in e.body.ops] == ["=="]):
        return None
    [r] = e.ranges
    for cell, value in (e.body.operands, e.body.operands[::-1]):
        if isinstance(cell, s.Index) and isinstance(cell.index, s.Name) and cell.index.name == r.name and r.name not in used_names(value) and r.name not in used_names(cell.array):
            return value, cell.array, r
    return None


def part(array, r):
    """配列の、範囲 r のところ。"""
    if whole(r, array):
        return amount(array)
    low = "はじめから" if zero(r.low) else f"番号 {amount(r.low)} から"
    high = "終わりまで" if isinstance(r.high, s.Length) and unparse(r.high.array) == unparse(array) else f"番号 {amount(r.high)} の手前まで"
    return f"{amount(array)} の{low}{high}"


def cells(e, name):
    """式の中で、名前 name が a[name] の形でだけ使われているときの、その配列。ほかの使い方があれば None。"""
    found, loose = {}, []

    def go(x):
        if isinstance(x, s.Index) and isinstance(x.index, s.Name) and x.index.name == name and name not in used_names(x.array):
            found[unparse(x.array)] = x.array
            return
        if isinstance(x, s.Name) and x.name == name:
            loose.append(x)
        for f in getattr(x, "__dataclass_fields__", ()):
            for y in (v if isinstance(v := getattr(x, f), (list, tuple)) else [v]):
                go(y)
    go(e)
    return next(iter(found.values())) if len(found) == 1 and not loose else None


def called(e, name, array, new):
    """a[name] を、名前 new に置きかえる。"""
    from dataclasses import replace

    def go(x):
        if isinstance(x, (list, tuple)):
            return type(x)(go(y) for y in x)
        if not hasattr(x, "__dataclass_fields__"):
            return x
        if isinstance(x, s.Index) and isinstance(x.index, s.Name) and x.index.name == name and unparse(x.array) == unparse(array):
            return s.Name(new, x.pos)
        return replace(x, **{f: go(getattr(x, f)) for f in x.__dataclass_fields__ if f != "pos"})
    return go(e)


def close(text):
    """日本語の字どうしの間の空白を詰める。名前や式との間は、そのまま残す。"""
    return re.sub(r"(?<=[ぁ-ん一-龠」]) (?=[ぁ-ん一-龠])", "", text)


def box(e, taken):
    """ほかの条件の中に入れる形。まとまりは「」で囲む。"""
    text = say(e, taken)
    simple = isinstance(e, s.Compare) and len(e.ops) == 1 and not any(map(truth, e.operands)) or not truth(e) or member(e)
    return text if simple else f"「{text}」"


def say(e, taken=frozenset()):
    """条件 → 日本語の文（終わりの「。」はつけない）。"""
    return close(said(e, taken))


def said(e, taken):
    if isinstance(e, s.Bool):
        return "いつも成り立つ" if e.value else "決して成り立たない"
    if isinstance(e, s.Compare):
        return compared(e, taken)
    if isinstance(e, s.Is):
        return f"{amount(e.value)} は {e.form} の形"
    if isinstance(e, s.Unary) and e.op == "!":
        x = e.operand
        if (m := member(x)) is not None:
            return f"{amount(m[0])} は、{part(m[1], m[2])} の中にない"
        if isinstance(x, s.Is):
            return f"{amount(x.value)} は {x.form} の形ではない"
        if one(x):
            return f"{amount(x.args[0])} は {x.name} ではない"
        return f"「{say(x, taken)}」ではない" if truth(x) else f"{amount(x)} は偽"
    if isinstance(e, s.Binary) and e.op in ("&&", "||"):
        return ("、かつ、" if e.op == "&&" else "、または、").join(box(x, taken) for x in flat(e, e.op))
    if isinstance(e, s.Binary) and e.op == "==>":
        left = box(e.left, taken)
        return f"{left}{' ' * left[-1].isascii()}ならば、{box(e.right, taken)}"
    if isinstance(e, s.Quantifier):
        return ranged(e, taken)
    return f"{amount(e.args[0])} は {e.name}" if one(e) else f"{amount(e)} は真"


def one(e):
    """自分で作った条件を、1つの値について使ったものか（「x は sutape」と言える）。"""
    return isinstance(e, s.Call) and len(e.args) == 1 and not truth(e.args[0])


def flat(e, op):
    return flat(e.left, op) + flat(e.right, op) if isinstance(e, s.Binary) and e.op == op else [e]


def compared(e, taken):
    if len(e.ops) == 1:
        (op, _), (a, b) = e.ops[0], e.operands
        if isinstance(a, s.Num) and not isinstance(b, s.Num):                          # 0 <= i は「i は 0 以上」
            a, b, op = b, a, {"<": ">", ">": "<", "<=": ">=", ">=": "<="}.get(op, op)
        if op in ("==", "!=") and (truth(a) or truth(b)):
            if truth(a) and not truth(b):
                a, b = b, a
            same = f"{box(a, taken) if truth(a) else amount(a) + ' が真'}なのは、「{say(b, taken)}」のとき、そのときだけ"
            return same if op == "==" else f"「{same}」ではない"
        if op in ("==", "!=") and isinstance(a, s.Contents) and isinstance(b, s.Contents):
            return f"{amount(a.array)} と {amount(b.array)} は、順番を見なければ、中身が{'同じ' if op == '==' else '違う'}"
        if op in ("==", "!=") and isinstance(a, s.Length) and zero(b):
            return f"{amount(a.array)} は空" + ("" if op == "==" else "ではない")
        if op == ">" and isinstance(a, s.Length) and zero(b):
            return f"{amount(a.array)} は空ではない"
        return f"{amount(a)} は {amount(b)} " + {"==": "と同じ", "!=": "と違う"}.get(op, LESS.get(op, ""))
    ops, xs = [op for op, _ in e.ops], e.operands
    if len(ops) == 2 and all(op in ("<", "<=") for op in ops):                         # 0 <= i < n
        low, high = {"<": ">", "<=": ">="}[ops[0]], ops[1]
        return f"{amount(xs[1])} は、{amount(xs[0])} {LINK[low]}、{amount(xs[2])} {LESS[high]}"
    return "、かつ、".join(compared(s.Compare([a, b], [o], e.pos), taken) for o, a, b in zip(e.ops, xs, xs[1:]))


def ranged(e, taken):
    if (m := member(e)) is not None:
        return f"{amount(m[0])} は、{part(m[1], m[2])} の中にある"
    if (known := pattern(e)) is not None:
        return known
    [r, *rest] = e.ranges
    body = s.Quantifier(e.kind, rest, e.body, e.pos) if rest else e.body
    array = cells(body, r.name)
    if array is not None and r.name not in used_names(array):                          # 番号を、値の名前に置きかえられる
        new = next(n for n in ("x", "y", "z", "w", *(f"x{k}" for k in range(1, 99))) if n not in taken)
        inside = say(called(body, r.name, array, new), taken | {new})
        return f"{part(array, r)} の中の" + (f"どの値 {new} についても、{inside}" if e.kind == "forall" else f"ある値 {new} について、{inside}")
    where = f"{amount(r.low)} 以上 {amount(r.high)} 未満の" + (f"どの番号 {r.name} についても、" if e.kind == "forall" else f"ある番号 {r.name} について、")
    return where + say(body, taken)


def pattern(e):
    """よくある形: 並んでいる、すべて違う。"""
    if e.kind != "forall" or not (isinstance(e.body, s.Compare) and len(e.body.ops) == 1):
        return None
    (op, _), (a, b) = e.body.ops[0], e.body.operands
    if not (isinstance(a, s.Index) and isinstance(b, s.Index) and unparse(a.array) == unparse(b.array)):
        return None
    if len(e.ranges) == 2 and isinstance(a.index, s.Name) and isinstance(b.index, s.Name):
        i, u = e.ranges
        later = isinstance(u.low, s.Name) and u.low.name == i.name or unparse(u.low) == f"{i.name} + 1"
        strict = unparse(u.low) == f"{i.name} + 1"
        if [a.index.name, b.index.name] == [i.name, u.name] and later and unparse(i.high) == unparse(u.high) and i.name not in used_names(a.array) and u.name not in used_names(a.array):
            words = {"<=": "小さい順に並んでいる（同じ値が続いてもよい）", ">=": "大きい順に並んでいる（同じ値が続いてもよい）"}
            if strict:
                words |= {"<": "小さい順に並んでいて、同じ値はない", ">": "大きい順に並んでいて、同じ値はない", "!=": "すべて違う値"}
            if op in words:
                return f"{part(a.array, i)} は、{words[op]}"
    return None


SURE = {"proven": "証明済み", "assumed": "仮定", "unchecked": "証明できていない"}
KINDS = {"int": "数", "real": "小数のある数", "bool": "真偽", "char": "文字"}


def kind(type_, table):
    return KINDS.get(type_) or (f"{kind(type_[4:-1], table)}の表" if type_.startswith("seq<") else spell(type_, table))


def contract(program, table, status=None):
    """手順ごとの、日本語の約束。status: 条件 → 確かさ（証明済みなど）の言葉。"""
    out = []
    for m in [i for i in program.items if isinstance(i, s.Method)]:
        needs, wants = ([c for c in m.clauses if c.kind == k] for k in ("requires", "ensures"))
        if not m.clauses:
            continue
        takes = "、".join(f"{p.name}（{kind(p.type, table)}）" for p in m.params) or "なし"
        gives = "、".join(f"{p.name}（{kind(p.type, table)}）" for p in m.results) or "なし"
        out += [f"{m.name}: 受け取るもの = {takes}、返すもの = {gives}"]
        out += [f"  前もって要ること: {say(c.expr)}。" for c in needs]
        out += [f"  約束: {say(c.expr)}。" + (f"［{status(c)}］" if status else "") for c in wants]
    return "\n".join(out)


def meanings(program):
    """[(語, 辞書の意味)]。手順・関数・値の名前に使われた、辞書の語（4文字以上のもの。短い名前は、語でないことが多い）。辞書がなければ、空。"""
    if not DICTIONARY.exists():
        return []
    with DICTIONARY.open(encoding="utf-8", newline="") as f:
        known = {r["regenerated"]: r["meaning_ja"] for r in csv.DictReader(f) if r["status"] == "active"}
    parts = [part for name in [*(i.name for i in program.items), *(n for n, _ in names(program))] for part in name.split("_")]
    return [(w, known[w]) for w in dict.fromkeys(parts) if len(w) >= 4 and w in known]
