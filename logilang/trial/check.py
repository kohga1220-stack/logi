"""検証器の結果から、条件ごとに確かさの印を決める。

印は、書き手の言い分ではなく、いつもここで決める。決まりは1つ: **疑わしければ「証明済み」にしない**。

  証明済み（proven）  その手順と、そこから呼ぶ手順・関数（間接も）のすべてで、報告が1つもなく、仮定も使っていない
  仮定（assumed）     前提条件。または、書き手が仮定と書いた条件と、それに依るかもしれない条件
  未確認（unchecked） それ以外。証明できない、時間切れ、検証器が動かない、矛盾した前提で通っただけ、など

条件ごとではなく手順ごとに落とすのは、Dafny が、証明に失敗した条件をその先では成り立つものとして扱うため。
失敗した条件のあとの条件は、報告がなくても、証明されたとは言えない。
"""

from dataclasses import dataclass
from pathlib import Path

from .. import dafny, to_dafny
from .. import syntax as s
from . import parser

OPTIONS = ["--warn-contradictory-assumptions"]      # 矛盾した前提条件で「証明」されたものを報告させる


class Translator(to_dafny.Translator):
    def translate(self):
        self.spans = {}
        return super().translate()

    def method(self, m):
        start = self.line
        super().method(m)
        self.spans[m.name] = (start, self.line)

    def function(self, f):
        start = self.line
        super().function(f)
        self.spans[f.name] = (start, self.line)

    def statement(self, st, indent):
        if isinstance(st, parser.Assume):
            self.want(st.expr, "bool", "仮定する条件")
            self.put("assume {:axiom} ", st.pos)
            self.expr(st.expr)
            self.put(";\n", st.pos)
        else:
            super().statement(st, indent)


def called(node):
    """この節の中で呼ばれている名前。"""
    if isinstance(node, s.Call):
        yield node.name
    if isinstance(node, (list, tuple)):
        for x in node:
            yield from called(x)
    elif hasattr(node, "__dataclass_fields__"):
        for f in node.__dataclass_fields__:
            yield from called(getattr(node, f))


def reachable(program):
    """手順・関数 → そこから（間接に）使うものすべて（自分も含む）。"""
    direct = {item.name: set(called(item)) for item in program.items}
    out = {}
    for name in direct:
        seen, todo = {name}, [name]
        while todo:
            for x in direct.get(todo.pop(), ()):
                if x not in seen:
                    seen.add(x)
                    todo.append(x)
        out[name] = seen
    return out


@dataclass
class Outcome:
    program: object
    conditions: list
    statuses: list            # conditions と同じ順の印
    result: object            # 変換した Dafny
    verdict: object

    @property
    def lies(self):
        """書き手が「証明済み」と書いたのに、そうではない条件。"""
        return [(c, st) for c, st in zip(self.conditions, self.statuses) if c.claim == "proven" and st != "proven"]

    @property
    def runnable(self):
        """動かしてよいのは、検証に通り、仮定した条件が1つもなく、印の偽りもないとき。"""
        return (self.verdict.ok and not self.lies and self.result.has_main
                and all(st == "proven" or c.kind == "requires" for c, st in zip(self.conditions, self.statuses)))


def judge(program, conditions, spans, verdict):
    """条件ごとの印。verdict は dafny.verify の結果。"""
    reach = reachable(program)
    located = [d for d in verdict.diagnostics if d.line is not None]
    broken = {name for name, (a, b) in spans.items() if any(a <= d.line < b for d in located)}
    everywhere = not verdict.ok and (len(located) < len(verdict.diagnostics) or not broken
                                     or any(not any(a <= d.line < b for a, b in spans.values()) for d in located))
    assuming = {c.item for c in conditions if c.kind == "assert" and c.claim == "assumed"}
    out = []
    for c in conditions:
        if c.kind == "requires" or (c.kind == "assert" and c.claim == "assumed"):
            out.append("assumed")
        elif everywhere or reach[c.item] & broken:
            out.append("unchecked")
        elif reach[c.item] & assuming:
            out.append("assumed")
        else:
            out.append("proven")
    return out


def check(source, table, folder):
    program, conditions = parser.parse(source, table)
    translator = Translator(program, table)
    result = translator.translate()
    dfy = Path(folder) / "program.dfy"
    dfy.write_text(result.text, encoding="utf-8")
    verdict = dafny.verify(dfy, OPTIONS)
    return Outcome(program, conditions, judge(program, conditions, translator.spans, verdict), result, verdict)


def write_marks(source, conditions, statuses, words):
    """印を、いまの検証の結果に書き直したソース。"""
    lines = source.splitlines(keepends=True)
    for c, st in sorted(zip(conditions, statuses), key=lambda x: (x[0].end.line, x[0].end.col), reverse=True):
        if c.claim_pos:
            i, a = c.claim_pos.line - 1, c.claim_pos.col - 1
            lines[i] = lines[i][:a] + words[st] + lines[i][a + len(words[c.claim]):]
        else:
            i, a = c.end.line - 1, c.end.col - 1
            lines[i] = lines[i][:a] + " " + words[st] + lines[i][a:]
    return "".join(lines)
