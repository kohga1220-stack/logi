"""契約の点検: 証明は通るが、中身のない契約を探す。

Dafny に、もとのプログラムに加えて、次の小さな問いを証明させる。「ゆるい」は、証明できなかっただけでは言わず、
小さな値を総当たりして、同じ引数で違う結果が2つとも条件を満たす具体的な例が見つかったときだけ言う。
  矛盾   前提条件だけから「偽」が証明できる → その手順は、決して呼べない（何を書いても証明が通る）
  空     結果の条件が、本体を見なくても証明できる → プログラムが何をしても成り立つ
  ゆるい 同じ引数で、条件を満たす結果が2つある → 結果が1つに決まらない（わざとゆるくすることもあるので、注意として出す）
  不明   結果が1つに決まることを証明できず、2つある例も見つからない → 何も分かっていない
"""

import copy
from dataclasses import dataclass, field, replace
from fractions import Fraction
from itertools import product
from pathlib import Path

from . import dafny, kinds, to_dafny
from . import syntax as s
from .errors import Pos
from .evaluate import Budget, Evaluator
from .unparse import escaped, unparse


@dataclass
class Finding:
    kind: str        # 矛盾 / 空 / ゆるい / 不明 / なし
    item: str
    pos: Pos
    message: str
    fix: list = field(default_factory=list)      # 足せば結果が1つに決まりそうな条件（式）。いまのプログラムの動きから作った案


SIZES = [(1, 2, 1), (3, 3, 1), (8, 3, 2)]      # 試す値: (整数の幅, 配列の長さ, 配列の要素の幅)。-幅〜幅 を全部


letters, fractions = ["a", "b", " "], [Fraction(0), Fraction(1), Fraction(-1), Fraction(1, 2)]      # 試す文字と分数。learn が、プログラムに出てくるものを前に足す


def learn(program):
    """プログラムに書かれた文字と分数（と、文字の隣）を、試す値に入れる。"""
    seen, numbers = [], []

    def walk(x):
        if isinstance(x, (s.Char, s.Text)):
            seen.extend(x.value)
        elif isinstance(x, s.Real):
            numbers.append(Fraction(x.value))
        for y in x if isinstance(x, (list, tuple)) else [getattr(x, f) for f in getattr(x, "__dataclass_fields__", ())]:
            if isinstance(y, (list, tuple)) or hasattr(y, "__dataclass_fields__"):
                walk(y)
    walk(program.items)
    kinds.register(program)
    beside = [chr(ord(c) + k) for c in seen for k in (1, -1) if 32 <= ord(c) + k < 127]
    letters[:] = dict.fromkeys([*seen, "a", "b", " ", *beside])
    fractions[:] = dict.fromkeys([Fraction(0), *numbers, Fraction(1), Fraction(-1), Fraction(1, 2), Fraction(2), *[n + k for n in numbers for k in (1, -1)]])


def small(type_, size):
    """型の小さな値を、すべて。"""
    width, length, inner = size
    type_ = known(type_)
    if type_ == "char":
        return letters[:width + 2]
    if type_ == "real":
        return fractions[:2 * width + 2]
    if type_ == "bool":
        return [False, True]
    if type_ == "int":
        return range(-width, width + 1)
    if type_[0] == "@":
        return kinds.small(type_, lambda t: small(t, (inner, 1, 1)), 1 + (width > 1))
    elements = small(type_[4:-1], (inner, 1 + (length == 3 and width == 3), 1))
    return [a for n in range(length + 1) for a in product(elements, repeat=n)]


def larger(type_, r, special=()):
    """もう少し大きい、でたらめな値。小さい値だけだと、たまたま成り立つ候補が残る。

    special: プログラムに書かれた大きな数（60 点、80 点など）と、その前後。境目に当たるように、ときどき混ぜる。"""
    type_ = known(type_)
    if type_ == "bool":
        return r.random() < 0.5
    if type_ == "char":
        return r.choice(letters)
    if type_ == "real":
        return r.choice(fractions) if r.random() < 0.5 else Fraction(r.randint(-12, 24), r.choice((1, 2, 4)))
    if special and r.random() < 0.5 and type_ == "int":
        return r.choice(special)
    if type_ == "int":
        return r.randint(-3, 12)
    if type_[0] == "@":
        return kinds.random_value(type_, r, lambda t: larger(t, r) if t != "int" else r.randint(-3, 3))
    inner = type_[4:-1]
    if inner[:4] == "seq<":
        return tuple(larger(inner, r)[:r.randint(0, 6)] for _ in range(r.randint(1, 4)))
    return tuple(larger(inner, r) if inner != "int" else r.choice(special) if special and r.random() < 0.6 else r.randint(-3, 3)
                 for _ in range(r.randint(1 if special else 4, 6)))


def known(type_):
    """「どの型でもよい」のところは、整数で試す。"""
    return type_ if type_ in ("int", "bool", "char", "real") or type_[:4] == "seq<" or type_[0] == "@" else "int"


def zero(type_):
    if type_[0] == "@":
        return kinds.small(type_, lambda t: [zero(t)], 0)[0]
    return {"int": 0, "bool": False, "char": "a", "real": Fraction(0)}.get(known(type_), ())


def show_value(v, table):
    """値を Logi の書き方で。"""
    if isinstance(v, kinds.Value):
        return v.form + (f"({', '.join(show_value(x, table) for x in v.parts)})" if v.parts else "")
    if isinstance(v, str):
        return f"'{escaped(v, chr(39))}'"
    if isinstance(v, Fraction):
        return f"{v.numerator // v.denominator}.0" if v.denominator == 1 else str(float(v)) if Fraction(str(float(v))) == v and "e" not in str(float(v)) else f"{v.numerator}.0 / {v.denominator}.0"
    if isinstance(v, tuple) and v and isinstance(v[0], str):
        return f'"{escaped("".join(v), chr(34))}"'
    if isinstance(v, tuple):
        return "[" + ", ".join(show_value(x, table) for x in v) + "]"
    return table[str(v).lower()] if isinstance(v, bool) else str(v)


def two_results(program, method):
    """同じ引数で、契約を満たす違う結果が2つある例を、小さな値から順に探す。

    戻り値は (例か None, 調べ終えた段階の数)。例は (引数, 結果, 結果)。"""
    learn(program)
    requires = [c.expr for c in method.clauses if c.kind == "requires"]
    ensures = [c.expr for c in method.clauses if c.kind == "ensures"]
    evaluator = Evaluator(program)

    def values(params, size):
        return product(*[small(p.type, size) for p in params])
    for done, size in enumerate(SIZES):
        try:
            for args in values(method.params, size):
                env = dict(zip([p.name for p in method.params], args))
                if not evaluator.holds(requires, env):
                    continue
                first = None
                for found in values(method.results, size):
                    if evaluator.holds(ensures, {**env, **dict(zip([p.name for p in method.results], found))}):
                        if first is not None and found != first:
                            return (args, first, found), done
                        first = found
        except Budget:
            return None, done
    return None, len(SIZES)


def rename(node, names):
    """名前を付け替えた写し。"""
    node = copy.deepcopy(node)

    def walk(x):
        if isinstance(x, s.Name) and x.name in names:
            x.name = names[x.name]
        if isinstance(x, (list, tuple)):
            for y in x:
                walk(y)
        elif hasattr(x, "__dataclass_fields__"):
            for f in x.__dataclass_fields__:
                walk(getattr(x, f))
    walk(node)
    return node


def questions(program, table):
    """(問いの手順, 証明できたら報告するか, 報告) の一覧。"""
    out = []

    def ask(params, clauses, goal, if_proved, finding):
        name = f"q'{len(out)}"      # ' は Logi の名前に使えないので、重ならない
        body = [s.Assert(goal, finding.pos)]
        out.append((s.Method(name, params, [], clauses, body, finding.pos, finding.pos), if_proved, finding))

    for item in program.items:
        requires = [c for c in item.clauses if c.kind == "requires"]
        if requires:
            ask(item.params, requires, s.Bool(False, item.pos), True,
                Finding("矛盾", item.name, requires[0].pos, f"「{item.name}」の前提条件は矛盾していて、決して成り立たない"))
        if isinstance(item, s.Function):
            continue
        ensures = [c for c in item.clauses if c.kind == "ensures"]
        for c in ensures:
            ask(item.params + item.results, requires, c.expr, True,
                Finding("空", item.name, c.pos, "この結果の条件は、プログラムが何をしても成り立つ（中身がない）"))
        if not item.results:
            continue
        if not ensures:
            out.append((None, None, Finding("なし", item.name, item.pos, f"「{item.name}」に結果の条件がない")))
            continue
        other = {r.name: r.name + "'" for r in item.results}
        both = requires + [s.Clause("requires", c.expr, c.pos) for c in ensures] \
            + [s.Clause("requires", rename(c.expr, other), c.pos) for c in ensures]
        twin = [s.Param(other[r.name], r.type, r.pos) for r in item.results]
        same = [s.Compare([s.Name(r.name, r.pos), s.Name(other[r.name], r.pos)], [("==", r.pos)], r.pos) for r in item.results]
        goal = same[0]
        for g in same[1:]:
            goal = s.Binary("&&", goal, g, item.pos)
        ask(item.params + item.results + twin, both, goal, False, Finding("不明", item.name, item.pos, ""))
    return out


def inspect(program, table, folder):
    """見つかったものの一覧。"""
    asked = questions(program, table)
    items = program.items + [m for m, _, _ in asked if m]
    result = to_dafny.translate(replace(program, items=items), table)
    dfy = Path(folder) / "contracts.dfy"
    dfy.write_text(result.text, encoding="utf-8")
    verdict = dafny.verify(dfy)
    lines = [d.line for d in verdict.diagnostics]
    if None in lines:
        raise RuntimeError("契約の点検ができませんでした:\n" + verdict.diagnostics[lines.index(None)].message)
    contradictory, out = set(), []
    for method, if_proved, finding in asked:
        if method:
            a, b = result.spans[method.name]
            proved = not any(a <= line < b for line in lines)
            if proved != if_proved:
                continue
        if finding.kind == "矛盾":
            contradictory.add(finding.item)
        elif finding.item in contradictory:
            continue                    # 矛盾した前提条件からは何でも証明できるので、続きの答えに意味がない
        if finding.kind == "不明":
            finding = explain(program, next(i for i in program.items if i.name == finding.item), finding, table)
        if finding.kind in ("ゆるい", "なし"):
            advise(program, next(i for i in program.items if i.name == finding.item), finding, table)
        out.append(finding)
    return out


def explain(program, method, finding, table):
    """結果が1つに決まると証明できなかった手順について、具体的な例を探す。"""
    example, done = two_results(program, method)
    if not example:
        reason = "証明も、反例も見つからない"
        if done:
            width, length, inner = SIZES[done - 1]
            types = {p.type for p in method.params + method.results}
            tried = [f"整数 {-width}〜{width}"] * ("int" in types)
            if any(t[:4] == "seq<" for t in types):
                tried.append(f"長さ {length} までの配列" + f"（要素 {-inner}〜{inner}）" * ("seq<int>" in types))
            reason += "。" + ("、".join(tried) or "真偽値") + "をすべて試した範囲では、1つに決まった"
        return Finding("不明", method.name, method.pos, f"「{method.name}」の結果が1つに決まるかは分からない（{reason}）")

    def show(params, values):
        return ", ".join(f"{p.name} = {show_value(v, table)}" for p, v in zip(params, values))
    args, one, two = example
    return Finding("ゆるい", method.name, method.pos, f"「{method.name}」の契約だけでは、結果が1つに決まらない。"
                   f"例: {show(method.params, args) or '引数なし'} のとき、{show(method.results, one)} も {show(method.results, two)} も契約を満たす")


def advise(program, method, finding, table):
    """何を足せば結果が1つに決まるか。足しても決まらないなら、何も言わない（途中までの案は、かえって紛らわしい）。"""
    from . import missing                               # missing も、この点検の小さな値を使う
    _, chosen, left = missing.suggest(program, method, [c.expr for c in method.clauses if c.kind == "ensures"])
    if chosen and not left:
        finding.fix = [e for _, e in chosen]
        finding.message += ("。次の条件を足すと、1つに決まりそう（いまのプログラムの動きから作った案なので、意図に合うかは人が決める）: "
                            + "、".join(f"{table['ensures']} {unparse(e, table)}" for e in finding.fix))
