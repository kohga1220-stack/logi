"""手順の中身と文章から、契約と不変条件の入ったプログラムを作る（試作）。

文章の「仮定」（asumu）のうち、引数だけの話は前提条件（nijo）に、証明できた文は結果の条件（kuawo）に、くり返しに要る
不変条件（aloi）は道具が探して足す。間違っている文は足さない。できたプログラムは、最後に全体を検証してから出す。
"""

import tempfile
import time
from concurrent.futures import ThreadPoolExecutor

from .. import check, contracts, diagnose, discover, facts, invariants, proofs, to_dafny
from .. import syntax as s
from ..errors import Pos
from ..unparse import unparse
from . import sentence, speech
from .parser import parse

LONGEST = 600              # 手がかりを探すのは、ここまで（秒）。間違ったプログラムでは、案をいくら試しても通らない


def insert(source, lines):
    """lines: [(位置, 行の一覧, 後ろか)]。位置の「{」や条件の前に、行を足す。後ろなら、位置の括弧のすぐ後に足す。"""
    text, places = source.split("\n"), {}
    for pos, new, behind in [x for x in lines if x[1]]:                                                          # 同じ場所に足すものは、渡した順に並べる
        places.setdefault((pos.line, pos.col, behind), (pos, [], behind))[1].extend(new)
    for pos, new, behind in [places[k] for k in sorted(places, reverse=True)]:              # 後ろから足すと、前の位置がずれない
        cut = pos.col - 1 + behind
        before, after = text[pos.line - 1][:cut], text[pos.line - 1][cut:]
        margin = before[:len(before) - len(before.lstrip())] or ""
        if behind:
            deeper = margin + "  " * before.endswith("{")
            text[pos.line - 1:pos.line] = [before, *[deeper + x for x in new], *([deeper + after.strip()] if after.strip() else [])]
            continue
        if before.strip():                                                                  # 行の途中の「{」
            text[pos.line - 1:pos.line] = [before.rstrip(), *[f"{margin}  {x}" for x in new], margin + after]
        else:
            text[pos.line - 1:pos.line] = [*[f"{margin}  {x}" if after.startswith("{") else margin + x for x in new], before + after]
    return "\n".join(text)


def before(source, m, table):
    """手順の見出しの始まり（m.pos は名前の位置）。"""
    text = source.split("\n")
    n = next(n for n in range(m.pos.line, 0, -1) if table["method"] in text[n - 1][:m.pos.col - 1 if n == m.pos.line else None])
    return Pos(n, text[n - 1][:m.pos.col - 1 if n == m.pos.line else None].rindex(table["method"]) + 1)


def complete(source, prose, table, words):
    """(できたソース, 文ごとの結果, 検証の結果)。"""
    invariants.until = time.monotonic() + LONGEST
    try:
        return made(source, prose, table, words)
    finally:
        invariants.until = None


def made(source, prose, table, words):
    program = parse(source, table)
    forbidden, spoken = speech.pronouns(), speech.split(prose, words)
    lines = []
    for m in [i for i in program.items if isinstance(i, s.Method)]:
        known, params = {unparse(c.expr, table) for c in m.clauses if c.kind == "requires"}, {p.name for p in m.params}
        needs = []
        for x in spoken:
            if x.method == m.name and x.claim == "assumed":
                speech.link(x, prose, program, table, forbidden)
                if x.expr is not None and free(x.expr) <= params | {i.name for i in program.items} and unparse(speech.plain(x.expr), table) not in known:
                    needs.append(f"{table['requires']} {unparse(speech.plain(x.expr), table)}")
        if needs:
            first = min((c.pos for c in m.clauses), key=lambda p: (p.line, p.col), default=m.start)
            lines.append((first, needs, False))
    source = insert(source, lines)
    ends = invariants.ending(parse(source, table), table)            # 自分を呼び出す関数が止まる理由
    source = insert(source, clause_lines(source, ends, table, "decreases"))
    source, spoken = told(source, prose, table, words)
    source = said_by_lemmas(source, spoken, table)
    if any(stuck(x) for x in spoken):                                # 関数の性質（帰納法が要る）が足りないのかもしれない
        proven = facts.suggest(parse(source, table), table)
        if proven:
            richer, again = told(insert(source, fact_lines(source, proven, table)), prose, table, words, spoken)
            if sum(map(stuck, again)) < sum(map(stuck, spoken)):
                source, spoken = without_spare(richer, proven, table), again
    outcome, needed = checked(source, table), []
    if not outcome.verdict.ok:                                       # 文を足さなくても、番号が配列の中に収まることなどの証明に要る不変条件
        program = parse(source, table)
        result = to_dafny.translate(program, table)
        failed = {d.line for d in outcome.verdict.diagnostics}
        uses = check.reachable(program)
        # 呼ばれる側から先に。呼ぶ側の案は、呼ばれる側が検証を通るときにしか出ない
        for n in sorted([i.name for i in program.items if isinstance(i, s.Method) and failed & set(range(*result.spans[i.name]))], key=lambda n: len(uses[n])):
            program = parse(source, table)
            m = next(i for i in program.items if i.name == n)
            if n in to_dafny.lemmas(program, table["main"]) and not m.body:                          # 補題: 証明の中身を探す
                if found := argued(program, m, result.types[n], table):
                    needed += [(m.start, found.body, True)]
                    source = with_argument(source, m, found, table)
                continue
            if any(isinstance(x, s.While) for x in invariants.inside(m.body)) or invariants.splits(m, result.types[n]):
                lines = loop_lines(invariants.suggest(program, m, result.types[n], table) or [], table)
                needed += lines
                source = insert(source, lines)
    if needed:
        outcome = checked(source, table)
    return source, spoken, outcome


def argued(program, m, types, table):
    """中身が空の補題の、証明の中身。見つからなければ None。"""
    ways = [lambda: proofs.suggest(program, m, types, table), lambda: discover.suggest(program, m, table)]
    for way in ways[::-1] if program.types else ways:                # 自分で作った型の文は、足りない補題を考えるほうが早い
        if found := way():
            return found
    return None


def with_argument(source, m, found, table):
    return insert(source, [(m.start, found.body, True), (m.start, found.falls, False), (before(source, m, table), found.lemmas, False)])


def said_by_lemmas(source, spoken, table):
    """補題について書いた文が、そのままでは証明できないとき、結果の条件に足して、証明の中身を探す。見つかった補題だけを直したソース。

    結果のない手順では、前提条件だけから証明できた文も、結果の条件に残す（残さないと、ほかの補題から使えない）。"""
    program = parse(source, table)
    for m in [i for i in program.items if isinstance(i, s.Method) and not i.results and not i.body]:
        old = {unparse(c.expr, table) for c in m.clauses if c.kind == "ensures"}
        sure = [x for x in spoken if x.method == m.name and x.claim != "assumed" and x.expr is not None and x.status == "proven" and not x.line
                and unparse(speech.plain(x.expr), table) not in old]
        for x in sure:
            x.line = f"{table['ensures']} {unparse(speech.plain(x.expr), table)}"
        if sure:
            source = insert(source, [(next(i for i in parse(source, table).items if i.name == m.name).start, [x.line for x in sure], False)])
    for name in dict.fromkeys(x.method for x in spoken if stuck(x)):
        program = parse(source, table)
        m = next((i for i in program.items if i.name == name), None)
        if not isinstance(m, s.Method) or m.body:
            continue
        mine = [x for x in spoken if x.method == name and stuck(x)]
        lines = [f"{table['ensures']} {unparse(speech.plain(x.expr), table)}" for x in mine]
        tried = insert(source, [(m.start, lines, False)])
        program = parse(tried, table)
        m = next(i for i in program.items if i.name == name)
        found = name in to_dafny.lemmas(program, table["main"]) and argued(program, m, to_dafny.translate(program, table).types[name], table)
        if found:
            source = with_argument(tried, m, found, table)
            for x, line in zip(mine, lines):
                x.line, x.why = line, ""
    return source


def told(source, prose, table, words, spoken=None):
    """文から作れる条件を足したソースと、文ごとの結果。spoken: 前に調べた結果（足し終えた文は、そのまま残す）。"""
    program = parse(source, table)
    calls = {m.name: set(check.called(m.body)) & {i.name for i in program.items if isinstance(i, s.Method)} - {m.name}
             for m in program.items if isinstance(m, s.Method)}
    for _ in calls or [None]:
        judged = speech.judge(parse(source, table), table, prose, words)
        lines = written(parse(source, table), judged, table)
        source = insert(source, lines)
        spoken = [old if old.line else new for old, new in zip(spoken or judged, judged)]
        # ほかの手順を呼ぶ手順は、呼ばれる側の契約ができてから、もう一度調べる
        if not lines or not any(calls.get(x.method) for x in spoken if x.claim != "assumed" and x.status != "proven" and not x.line):
            break
    return source, spoken


def stuck(x):
    """間違いとも、中身が先に壊れているとも言えないのに、証明できなかった文か。"""
    return x.claim != "assumed" and x.expr is not None and x.status != "proven" and not x.line and "間違い" not in x.why and "そのものが" not in x.why


def fact_lines(source, proven, table):
    """関数の性質を足す行。"""
    return clause_lines(source, proven, table, "ensures")


def clause_lines(source, proven, table, kind):
    """関数や手順の条件を足す行。[(位置, 行の一覧, 後ろか)]。本体の「{」の前（もうある条件の後ろ）に足す。"""
    lines, text = [], source.split("\n")
    for f in [f for f in parse(source, table).items if proven.get(f.name)]:
        first = min((x.pos for x in invariants.inside(f.body) if getattr(x, "pos", None)), key=lambda p: (p.line, p.col))
        n, cut = first.line, first.col - 1                                                  # 本体の最初の語から、前へ「{」を探す
        while "{" not in text[n - 1][:cut]:
            n, cut = n - 1, None
        lines.append((Pos(n, text[n - 1][:cut].rindex("{") + 1), [f"{table[kind]} {unparse(e, table)}" for e in proven[f.name]], False))
    return lines


def fact_line(e, table):
    return f"{table['ensures']} {unparse(e, table)}"


def without_spare(source, proven, table):
    """足した性質のうち、なくても全体が検証を通るものを除く。"""
    if not checked(source, table).verdict.ok:
        return source
    for line in [fact_line(e, table) for es in proven.values() for e in reversed(es)]:
        text = source.split("\n")
        less = "\n".join(text[:(k := next(n for n, x in enumerate(text) if x.strip() == line))] + text[k + 1:])
        if checked(less, table).verdict.ok:
            source = less
    return source


def checked(source, table):
    program = parse(source, table)
    with tempfile.TemporaryDirectory() as folder:
        return check.check(program, to_dafny.translate(program, table), table, folder)


def reasons(source, outcome, table):
    """できたプログラムが検証を通らない理由。[(位置, 説明)]。位置は、できたプログラムの中。"""
    program = parse(source, table)
    return diagnose.explain_all(program, to_dafny.translate(program, table), outcome.verdict, table)


def written(program, spoken, table):
    """文から、足す行。[(位置, 行の一覧, 後ろか)]。"""
    lines = []
    for m in [i for i in program.items if isinstance(i, s.Method)]:
        mine = [x for x in spoken if x.method == m.name and x.line]
        front = [x.line for x in mine if x.place == "first"]
        ensures = [c.pos for c in m.clauses if c.kind == "ensures"]
        if front:
            lines.append((min(ensures, key=lambda p: (p.line, p.col), default=m.start), front, False))
        back = [x.line for x in sorted(mine, key=lambda x: x.place is None) if x.place != "first"]
        if back:
            lines.append((m.start, back, False))
        lines += loop_lines(next((x.loops for x in mine if x.loops), []), table)
    return lines


def loop_lines(loops, table):
    """くり返しに足す行。[(位置, 行の一覧, 後ろか)]。"""
    lines = []
    for loop in {id(i.loop): i.loop for i in loops}.values():
        front = [invariants.line(i, table) for i in loops if i.loop is loop and i.where == "before"]
        if front:
            lines.append((min([loop.pos, *[x.pos for x in invariants.inside(getattr(loop, "targets", [])) if hasattr(x, "pos")]],
                              key=lambda p: (p.line, p.col)), front, False))
        if not isinstance(loop, s.While):
            continue
        first = min((c.pos for c in loop.clauses), key=lambda p: (p.line, p.col), default=loop.start)
        ranges = [invariants.line(i, table) for i in loops if i.loop is loop and invariants.early(i)]
        if ranges:
            lines.append((first, ranges, False))
        for where, pos in (("invariant", loop.start), ("decreases", loop.start), ("inside", loop.start), ("after", loop.end)):
            found = [invariants.line(i, table) for i in loops if i.loop is loop and i.where == where and not invariants.early(i)]
            if found:
                lines.append((pos, found, where in ("inside", "after")))
    return lines


def unsaid(source, prose, table, words):
    """できたプログラムの契約の点検。[(報告, 足すとよい文の一覧, その文が証明できたか)]。"""
    program, spoken = parse(source, table), speech.split(prose, words)
    with tempfile.TemporaryDirectory() as folder:
        found = [f for f in contracts.inspect(program, table, folder) if f.kind in ("空", "ゆるい", "なし")]

    def ask(f):
        try:
            already = {x.text for x in spoken if x.method == f.item}
            said = [x for e in f.fix for x in sentence.write_all(e) if x not in already]
        except sentence.NotSayable:
            said = []
        proven = False
        if said:
            assumed = [x.text for x in spoken if x.method == f.item and x.claim == "assumed"]
            text = "\n".join([f"{f.item}:", *[f"{x} {words['assumed']}." for x in assumed], *[f"{x} {words['proven']}." for x in said]])
            proven = all(x.status == "proven" or x.line for x in speech.judge(program, table, text, words) if x.claim == "proven")
        return f, said, proven
    with ThreadPoolExecutor() as pool:
        return list(pool.map(ask, found))


def free(node, bound=frozenset()):
    """式に出てくる名前（範囲の変数は除く）。"""
    if isinstance(node, s.Quantifier):
        bound = bound | {r.name for r in node.ranges}
        return free([r.low for r in node.ranges], bound) | free([r.high for r in node.ranges], bound) | free(node.body, bound)
    if isinstance(node, s.Name):
        return {node.name} - bound
    parts = node if isinstance(node, (list, tuple)) else [getattr(node, f) for f in getattr(node, "__dataclass_fields__", ())]
    return set().union(*[free(x, bound) for x in parts])
