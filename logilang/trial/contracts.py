"""契約の点検: 証明は通るが、中身のない契約を探す。

Dafny に、もとのプログラムに加えて、次の小さな問いを証明させる。
  矛盾   前提条件だけから「偽」が証明できる → その手順は、決して呼べない（何を書いても証明が通る）
  空     結果の条件が、本体を見なくても証明できる → プログラムが何をしても成り立つ
  ゆるい 同じ引数で条件を満たす結果が2つあるとき、その2つが同じだと証明できない → 結果が1つに決まらない
         （わざとゆるくすることもある。証明器の力が足りずに出ることもあるので、誤りではなく注意として出す）
"""

import copy
from dataclasses import dataclass
from pathlib import Path

from .. import dafny
from .. import syntax as s
from ..errors import Pos
from . import check


@dataclass
class Finding:
    kind: str        # 矛盾 / 空 / ゆるい / なし
    item: str
    pos: Pos
    message: str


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
        for r in item.results:
            goal = s.Compare([s.Name(r.name, r.pos), s.Name(other[r.name], r.pos)], [("==", r.pos)], r.pos)
            ask(item.params + item.results + twin, both, goal, False,
                Finding("ゆるい", item.name, r.pos, f"「{item.name}」の結果 {r.name} は、契約だけでは1つに決まらない"))
    return out


def inspect(program, table, folder):
    """見つかったものの一覧。"""
    asked = questions(program, table)
    items = program.items + [m for m, _, _ in asked if m]
    translator = check.Translator(s.Program(items), table)
    dfy = Path(folder) / "contracts.dfy"
    dfy.write_text(translator.translate().text, encoding="utf-8")
    verdict = dafny.verify(dfy)
    lines = [d.line for d in verdict.diagnostics]
    if None in lines:
        raise RuntimeError("契約の点検ができませんでした:\n" + verdict.diagnostics[lines.index(None)].message)
    contradictory, out = set(), []
    for method, if_proved, finding in asked:
        if method:
            a, b = translator.spans[method.name]
            proved = not any(a <= line < b for line in lines)
            if proved != if_proved:
                continue
        if finding.kind == "矛盾":
            contradictory.add(finding.item)
        elif finding.item in contradictory:
            continue                    # 矛盾した前提条件からは何でも証明できるので、続きの答えに意味がない
        out.append(finding)
    return out
