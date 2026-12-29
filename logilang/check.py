"""検証器の結果から、条件ごとに確かさの印を決める。

印は、書き手の言い分ではなく、いつもここで決める。決まりは1つ: **疑わしければ「証明済み」にしない**。

  証明済み（proven）  その手順と、そこから呼ぶ手順・関数（間接も）のすべてで、報告が1つもなく、仮定も使っていない
  仮定（assumed）     前提条件。または、書き手が仮定と書いた条件と、それに依るかもしれない条件
  未確認（unchecked） それ以外。証明できない、時間切れ、検証器が動かない、矛盾した前提で通っただけ、など

条件ごとではなく手順ごとに落とすのは、Dafny が、証明に失敗した条件をその先では成り立つものとして扱うため。
失敗した条件のあとの条件は、報告がなくても、証明されたとは言えない。

決して動かない場所の条件は、何を書いても「証明」される。そこで、条件ごとに「ここには来ない」（偽）を証明できるかも
尋ねる（探り）。証明できてしまったら、中身のない証明なので未確認にする。
"""

import copy
import random
import re
import tempfile
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from pathlib import Path

from . import dafny, evaluate, to_dafny
from . import syntax as s


def with_probes(program):
    """探りを入れた写し。確認する条件の前、ループの前、手順を終える場所すべてに入れる。

    関数には場所がないので、同じ前提条件の手順を作って、呼べることがあるかを尋ねる。"""
    program = copy.deepcopy(program)

    def walk(body, ending):
        out = []
        for st in body:
            if isinstance(st, s.Assert):
                out.append(s.Probe([st.pos], st.pos))
            elif isinstance(st, s.While):
                out.append(s.Probe([c.pos for c in st.clauses if c.kind == "invariant"], st.pos))
                st.body = walk(st.body, ending)
            elif isinstance(st, s.If):
                st.then = walk(st.then, ending)
                st.other = st.other and walk(st.other, ending)
            elif isinstance(st, s.Return):
                out.append(s.Probe(ending, st.pos))
            out.append(st)
        return out
    for m in list(program.items):
        if isinstance(m, s.Function):
            ending = [c.pos for c in m.clauses if c.kind == "ensures"]
            needs = [c for c in m.clauses if c.kind == "requires"]
            program.items.append(s.Method(f"q'{m.name}", m.params, [], needs, [s.Probe(ending, m.pos)], m.pos, m.pos))
        else:
            ending = [c.pos for c in m.clauses if c.kind == "ensures"]
            m.body = walk(m.body, ending)
            if not (m.body and isinstance(m.body[-1], s.Return)):
                m.body.append(s.Probe(ending, m.end))
    return program


def reached(program, table):
    """そこに来ることがある、と確かめられた条件の位置。"""
    probed = with_probes(program)
    result = to_dafny.translate(probed, table)
    lines, asked = set(), [line for line, targets in result.probes if targets]
    with tempfile.TemporaryDirectory() as folder:
        dfy, text = Path(folder) / "probes.dfy", result.text.split("\n")
        for options in ([], ["--isolate-assertions"]):          # まとめて尋ねると、難しい計算のある手順では、報告が途中で切れることがある。残りは1つずつ
            dfy.write_text("\n".join(text), encoding="utf-8")
            verdict = dafny.verify(dfy, ["--error-limit", "0", *options])
            lines |= {d.line for d in verdict.diagnostics if "assertion might not hold" in d.message}
            left = [line for line in asked if line not in lines]
            if not left:
                break
            for first, last in result.spans.values():            # もう答えの出た手順は、2回目には調べない
                if not any(first <= line < last for line in left):
                    text[first - 1] = re.sub(r"^(method|lemma|function) ", r"\1 {:verify false} ", text[first - 1])
    found = {pos for line, targets in result.probes if line in lines for pos in targets}
    missing = [name for name, (first, last) in result.spans.items() if any(first <= line < last for line in left)]
    return found | visited(probed, missing) if missing else found


def visited(probed, names):
    """探りを入れた手順を、小さな引数で実際に動かし、通った場所の条件の位置。動いて通ったのなら、そこに来ることがあるのは確か。

    証明器が（難しい計算のために）来るとも来ないとも言えなかった場所のために使う。"""
    from . import contracts, diagnose                         # この2つも check を使うので、ここで読み込む
    contracts.learn(probed)
    r, out = random.Random(0), set()
    for m in [m for m in probed.items if m.name in names and isinstance(m, s.Method)]:
        for _ in range(300):
            args = diagnose.filled(probed, m, tuple(contracts.larger(p.type, r) for p in m.params))
            runner = evaluate.Runner(probed, 20_000)
            try:
                runner.call(m.name, args)
            except (evaluate.Violation, evaluate.Undefined, evaluate.Budget, TypeError):
                pass
            out |= runner.visited
    return out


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
    conditions: list
    statuses: list            # conditions と同じ順の印
    result: object            # 変換した Dafny
    verdict: object
    unreached: list           # 報告はなかったが、決して来ない場所にあった条件
    dfy: Path

    @property
    def lies(self):
        """書き手が「証明済み」と書いたのに、そうではない条件。"""
        return [(c, st) for c, st in zip(self.conditions, self.statuses) if c.claim == "proven" and st != "proven"]

    @property
    def assumed(self):
        """証明の代わりに仮定した条件（前提条件は除く）。"""
        return [c for c, st in zip(self.conditions, self.statuses) if st == "assumed" and c.kind != "requires"]

    @property
    def clean(self):
        """動かしてよいか。検証に通り、すべて証明済みで（前提条件は除く）、印の偽りもないとき。"""
        return (self.verdict.ok and not self.lies
                and all(st == "proven" or c.kind == "requires" for c, st in zip(self.conditions, self.statuses)))


def judge(program, spans, verdict):
    """条件ごとの印。verdict は dafny.verify の結果。"""
    reach = reachable(program)
    located = [d for d in verdict.diagnostics if d.line is not None]
    broken = {name for name, (a, b) in spans.items() if any(a <= d.line < b for d in located)}
    everywhere = not verdict.ok and (len(located) < len(verdict.diagnostics) or not broken
                                     or any(not any(a <= d.line < b for a, b in spans.values()) for d in located))
    assuming = {c.item for c in program.conditions if c.kind == "assert" and c.claim == "assumed"}
    out = []
    for c in program.conditions:
        if c.kind == "requires" or (c.kind == "assert" and c.claim == "assumed"):
            out.append("assumed")
        elif everywhere or reach[c.item] & broken:
            out.append("unchecked")
        elif reach[c.item] & assuming:
            out.append("assumed")
        else:
            out.append("proven")
    return out


def check(program, result, table, folder):
    """result（program を変換した Dafny）を folder に書いて検証し、条件ごとの印を決める。"""
    dfy = Path(folder) / "program.dfy"
    dfy.write_text(result.text, encoding="utf-8")
    with ThreadPoolExecutor(2) as pool:
        verdict = pool.submit(dafny.verify, dfy)
        arrived = pool.submit(reached, program, table) if program.conditions else None
        verdict, arrived = verdict.result(), arrived.result() if arrived else set()
    statuses = judge(program, result.spans, verdict)
    unreached = [c for c, st in zip(program.conditions, statuses) if st == "proven" and c.pos not in arrived]
    statuses = ["unchecked" if c in unreached else st for c, st in zip(program.conditions, statuses)]
    return Outcome(program.conditions, statuses, result, verdict, unreached, dfy)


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
