"""証明の結果に応じた印を、Logi の文に付ける（試作）。

  say   プログラムの契約を、Logi の文で読み上げる。文末に、証明の結果の印を付ける
  tell  人が書いた Logi の文章を読み、文ごとの印が、証明の結果に合っているかを確かめる

文章は、`手順の名前:` の行で始まる段落に分ける。段落の中の印の意味は、次のとおり。
  … pulonu.  段落の中で仮定（asumu）と言ったことがすべて成り立つときに手順を呼べば、必ず成り立つ、と証明できた
  … asumu.   書き手が仮定する（確かめていない）
  … unusu.   確かめていない
話す言葉の印は、ふつう話し手の申告でしかない。ここでは、「証明済み」だけは申告を信じず、そのつど検証器に尋ねる。
プログラムと結びつかない文（mi pasu ito apa. など）は、証明しようがないので、「証明済み」を名のれない。
"""

import copy
import csv
import re
import tempfile
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field, replace
from itertools import product
from pathlib import Path

from .. import check, contracts, dafny, diagnose, invariants, keywords, preconditions, to_dafny
from .. import syntax as s
from ..errors import LogiError, Pos
from ..evaluate import Budget, Evaluator
from ..unparse import unparse
from . import parser, sentence

DICTIONARY = Path(__file__).resolve().parents[2] / "dictionary" / "final.csv"
HEADING = re.compile(r"[ \t]*([a-z_]+):[ \t]*")
END = re.compile(r"(?<!\.)\.(?![.\d]|(?<=[\w)\]]\.)[^\W\d])|[!?](?![\w)\]])")
QUOTED = re.compile(r"'(?:[^'\\\n]|\\.)'|\"(?:[^\"\\\n]|\\.)*\"")


@dataclass
class Spoken:
    text: str                 # 印と終わりの記号を除いた文
    pos: Pos
    method: str | None        # どの手順の段落か
    claim: str | None         # 書かれている印: proven / assumed / unchecked
    mark_at: tuple            # 印を書く場所 (始まり, 終わり)。文章の中の番号
    expr: object = None       # 条件として読めたとき、その式
    why: str = ""             # 印の理由（日本語）
    status: str = "unchecked"
    notes: list = field(default_factory=list)
    loops: list = field(default_factory=list)      # 一緒に足す不変条件と手がかり [invariants.Idea]（手順ごとに同じもの）
    line: str = ""            # 契約に足せば検証を通る行
    example: tuple | None = None                   # 動かすと破れる引数の値（間違いのとき）
    place: str | None = None  # その行の場所: last / first / None（ほかの行の後ろ）


# --- 読み上げる ---

def say(program, outcome, words):
    """契約を文にした文章。文にできない条件は、注釈にして理由を書く。"""
    lines, status = [], {id(c.expr): st for c, st in zip(outcome.conditions, outcome.statuses)}
    for m in program.items:
        clauses = [c for c in m.clauses if c.kind in ("requires", "ensures")]
        if isinstance(m, s.Function) or not clauses:
            continue
        lines.append(f"{m.name}:")
        for c in clauses:
            try:
                lines += [f"  {x} {words[status[id(c.expr)]]}." for x in sentence.write_all(c.expr)]
            except sentence.NotSayable as e:
                text = next(x.text for x in program.conditions if x.expr is c.expr)
                lines.append(f"  // 文にできない（{e}）: {text}")
        lines.append("")
    return "\n".join(lines)


# --- 文章を読む ---

def pronouns():
    with DICTIONARY.open(newline="", encoding="utf-8") as f:
        return {r["regenerated"] for r in csv.DictReader(f) if r["pos"] == "pronoun"}


def split(source, words):
    """文章 → [Spoken]。"""
    source = re.sub(r"//[^\n]*", lambda m: " " * len(m.group()), source)
    status_of = {w: st for st, w in words.items()}
    out, method, start = [], None, 0

    def place(i):
        return Pos(source.count("\n", 0, i) + 1, i - source.rfind("\n", 0, i))
    while start < len(source):
        while start < len(source) and source[start].isspace():
            start += 1
        if start == len(source):
            break
        end_of_line = source.find("\n", start) % (len(source) + 1)
        heading = HEADING.fullmatch(source, start, end_of_line)
        if heading:
            method, start = heading.group(1), end_of_line
            continue
        stop = END.search(QUOTED.sub(lambda m: "_" * len(m.group()), source), start)
        if not stop:
            raise LogiError("文の終わりの記号（. ! ?）がありません", place(start))
        body = source[start:stop.start()].rstrip()
        found = [m for m in re.finditer(r"\w+", body) if m.group() in status_of]
        if len(found) > 1 or (found and found[0].end() != len(body)):
            raise LogiError("確かさの印は、文の終わりに1つだけ書きます", place(start + found[0].start()))
        claim, text = None, body
        if found:
            claim, text = status_of[found[0].group()], body[:found[0].start()].rstrip()
            if stop.group() != ".":
                raise LogiError("確かさの印を付けられるのは、「.」で終わる文だけです", place(start + found[0].start()))
        at = (start + len(text), start + len(body))
        out.append(Spoken(text, place(start), method, claim, at))
        start = stop.end()
    return out


def link(spoken, source, program, table, forbidden):
    """文を、段落の手順についての条件として読む。読めなければ、理由を残す。"""
    methods = {m.name: m for m in program.items if isinstance(m, s.Method)}
    if spoken.method not in methods:
        spoken.why = f"「{spoken.method}」という手順がない" if spoken.method else "どの手順の話か分からない（「名前:」の行がない）"
        return
    method = methods[spoken.method]
    first = sum(len(x) + 1 for x in source.split("\n")[:spoken.pos.line - 1]) + spoken.pos.col - 1
    blank = re.sub(r"[^\n]", " ", source[:first])            # 位置をそのままにして、この文だけを読む
    try:
        p = parser.TrialParser(blank + spoken.text + " .", table, program.types, [f for f in program.items if isinstance(f, s.Function)], {n for n, _ in parser.names(program)})
        expr = p.sentence()
        p.expect(".", "文の終わり")
        t = to_dafny.Translator(program, table)
        t.items = {i.name: i for i in program.items}
        t.vars = {p.name: (p.type, False) for p in method.params + method.results}
        t.want(expr, "bool", "文")
        used = names(expr) & forbidden
        if used:
            raise LogiError(f"「{min(used)}」は代名詞なので、プログラムの値の名前としては読まない", spoken.pos)
        spoken.expr = expr
    except LogiError as e:
        spoken.why = f"プログラムの条件として読めない（{e.message}）"


def names(node):
    if isinstance(node, s.Name):
        return {node.name}
    parts = node if isinstance(node, (list, tuple)) else [getattr(node, f) for f in getattr(node, "__dataclass_fields__", ())]
    return set().union(*map(names, parts))


# --- 検証器に尋ねる ---

class Questions:
    """小さな問い（「これらが成り立つとき、goal が成り立つか」）をためて、まとめて Dafny に尋ねる。"""

    def __init__(self, program, table):
        self.program, self.table, self.asked, self.lines, self.spans = program, table, [], None, None

    def ask(self, method, given, goal):
        """given: 式の一覧。戻り値は、あとで proved に渡す番号。"""
        name = f"q'{len(self.asked)}"
        clauses = [s.Clause("requires", e, method.pos) for e in given]
        self.asked.append(s.Method(name, method.params + method.results, [], clauses, [s.Assert(goal, method.pos)], method.pos, method.pos))
        return name

    def run(self):
        result = to_dafny.translate(replace(self.program, items=self.program.items + self.asked), self.table)
        with tempfile.TemporaryDirectory() as folder:
            dfy = Path(folder) / "speech.dfy"
            dfy.write_text(result.text, encoding="utf-8")
            verdict = dafny.verify(dfy)
        self.spans, self.lines = result.spans, [d.line for d in verdict.diagnostics]
        if None in self.lines:
            raise RuntimeError("検証器に尋ねられませんでした:\n" + verdict.diagnostics[self.lines.index(None)].message)
        self.reach = check.reachable(self.program)

    def silent(self, name):
        a, b = self.spans[name]
        return not any(a <= line < b for line in self.lines)

    def proved(self, name):
        """証明できたか。使った関数のほうに誤りがあれば、証明できたことにしない。"""
        question = next(q for q in self.asked if q.name == name)
        used = set().union(*[self.reach.get(f, {f}) for f in check.called(question)])
        return self.silent(name) and all(self.silent(f) for f in used)


def judge(program, table, source, words, search=True):
    """文章の、文ごとの印を決める。書き手の印は、仮定（asumu）のほかは信じない。search: 足りない不変条件も探す（遅い）。"""
    spoken, forbidden = split(source, words), pronouns()
    for x in spoken:
        link(x, source, program, table, forbidden)
    with tempfile.TemporaryDirectory() as folder:
        outcome = check.check(program, to_dafny.translate(program, table), table, folder)
    status = {id(c.expr): st for c, st in zip(outcome.conditions, outcome.statuses)}
    methods = {m.name: m for m in program.items if isinstance(m, s.Method)}
    questions, plans, known_of, unknown = Questions(program, table), [], {}, []
    for name in dict.fromkeys(x.method for x in spoken if x.expr is not None):
        m, mine = methods[name], [x for x in spoken if x.method == name and x.expr is not None]
        given = [x.expr for x in mine if x.claim == "assumed"]
        needs = [c.expr for c in m.clauses if c.kind == "requires"]
        kept = {st: [c.expr for c in m.clauses if c.kind == "ensures" and status[id(c.expr)] == st] for st in ("proven", "assumed")}
        said = [questions.ask(m, given, e) for e in needs]                  # 前提条件は、文章の中で言ってあるか
        # 事実の強さの順に尋ねる: 証明済みの結果だけ → 仮定に頼った結果も
        for st, facts in [("proven", kept["proven"]), ("assumed", kept["proven"] + kept["assumed"])]:
            if st == "assumed" and not kept["assumed"]:
                continue
            known = known_of[name] = given + needs + facts
            empty = questions.ask(m, known, s.Bool(False, m.pos))           # 矛盾からは何でも証明できてしまう
            for x in mine:
                if x.claim != "assumed":
                    alone = questions.ask(m, given + needs, x.expr)
                    plans.append((x, st, said, needs, empty, questions.ask(m, known, x.expr), alone))
    for x in spoken:
        if x.claim == "assumed":
            x.status, x.why = "assumed", x.why or "書き手が仮定した"
    if plans:
        questions.run()
    done = set()
    for x, st, said, needs, empty, goal, alone in plans:
        if id(x) in done:
            continue
        missing = [e for q, e in zip(said, needs) if not questions.proved(q)]
        if missing:
            x.why = "前提を言っていない: " + "、".join(show(e, program) for e in missing)
        elif questions.silent(empty):
            x.why = "段落の仮定か契約が矛盾しているので、何でも証明できてしまう"
        elif questions.proved(goal):
            x.status, x.why = st, "証明できた" if st == "proven" else "プログラムの中の仮定に頼っている"
            done.add(id(x))
            if questions.proved(alone):
                x.notes.append("手順が何をしても成り立つ（プログラムについては何も言っていない）")
        else:
            x.why = "契約からは証明できない"
            unknown.append(x) if x not in unknown else None
    unknown = [x for x in unknown if x.status == "unchecked"]
    if unknown:
        advise(program, table, spoken, unknown, known_of, search)
    for x in unknown:                                                 # 読めなかった仮定を抜いて調べたことを、黙っていない
        dropped = [f"{y.pos.line}行目" for y in spoken if y.claim == "assumed" and y.expr is None and y.method == x.method]
        if dropped and not x.line:
            x.why = f"{'、'.join(dropped)}の仮定が読めないので、その仮定なしで調べた。{x.why}"
    return spoken


def advise(program, table, spoken, unknown, known_of, search):
    """契約から証明できない文について、文が間違っているのか、契約に書いていないだけなのかを言い分ける。"""
    methods = {m.name: m for m in program.items if isinstance(m, s.Method)}
    types, tries, asked = to_dafny.translate(program, table).types, Questions(program, table), []
    endless, missing, loose = {}, {}, {}
    for x in unknown:
        m, here = methods[x.method], Pos(0, len(asked) + 1)           # 0行目は、プログラムにはない
        goal, needs = plain(x.expr), {unparse(c.expr, table) for c in m.clauses if c.kind == "requires"}
        given = [plain(y.expr) for y in spoken if y.method == x.method and y.claim == "assumed" and y.expr is not None]
        for e in reversed([e for e in given if unparse(e, table) not in needs]):        # 前提条件は、契約にもうある
            goal = s.Binary("==>", e, goal, here)
        goal = invariants.placed(goal, here)
        longer = replace(m, clauses=m.clauses + [s.Clause("ensures", goal, here)])
        found = diagnose.look(replace(program, items=[longer if i is m else i for i in program.items]), longer, types[m.name])
        asked.append((x, found if found.kind == "間違い" else None, here, goal))
        if found.kind == "条件が弱い" and found.trace:
            loose[id(x)] = found
        if found.kind == "止まらない":
            endless[x.method] = found.args
        if found.kind == "間違い" and found.pos == here:            # 一部の引数でだけ間違うなら、前提条件の書き忘れかもしれない
            needs = preconditions.suggest(replace(program, items=[longer if i is m else i for i in program.items]), longer)
            if needs:
                careful = replace(longer, clauses=[s.Clause("requires", invariants.placed(e, here), here) for e in needs] + longer.clauses)
                missing[id(x)] = needs, f"q'{here.col}needs"
                tries.asked.append(replace(calling(careful, m.name, missing[id(x)][1]), name=missing[id(x)][1]))
        first = [c for c in longer.clauses if c.kind == "requires"] + longer.clauses[-1:] + [c for c in m.clauses if c.kind != "requires"]
        for place, clauses in [("last", longer.clauses), ("first", first)]:        # 添え字の範囲を言う条件は、それを使う条件より前に要る
            name = f"q'{here.col}{place}"
            tries.asked.append(replace(calling(longer, m.name, name), name=name, clauses=clauses))
    tries.run()

    def place_of(here):
        return next((p for p in ("last", "first") if tries.proved(f"q'{here.col}{p}")), None)
    # 1つずつでは通らない文も、ほかの行の後ろに置くと通ることがある（添え字の範囲を、ほかの行が言っているとき）
    together, fine, skipped = Questions(program, table), {}, set()
    for name in dict.fromkeys(x.method for x, found, here, _ in asked if not found and not place_of(here)):
        m, mine = methods[name], [(here, goal) for x, found, here, goal in asked if x.method == name and not found]
        clauses = [s.Clause("ensures", goal, here) for here, goal in sorted(mine, key=lambda g: not place_of(g[0]))]
        together.asked.append(replace(calling(replace(m, clauses=m.clauses + clauses), name, f"q'all'{name}"), name=f"q'all'{name}"))
    if together.asked:
        together.run()
        hard = []
        for q in together.asked:
            name = q.name.removeprefix("q'all'")
            loops = [x for x in invariants.inside(q.body) if isinstance(x, s.While)]
            if together.proved(q.name):
                fine[name] = []
            elif search and loops and name not in endless:                                      # くり返しの不変条件が足りないだけかもしれない
                longer = replace(methods[name], clauses=q.clauses)
                changed = replace(program, items=[longer if i is methods[name] else i for i in program.items])
                hard.append((name, changed, longer))
        with ThreadPoolExecutor() as pool:                      # ほとんどの時間は Dafny を待っているので、手順ごとに並べて探す
            found_all = pool.map(lambda job: invariants.suggest(job[1], job[2], types[job[0]], table), hard)
            fine.update({job[0]: found for job, found in zip(hard, found_all) if found is not None})
        for name, changed, longer in [job for job in hard if job[0] not in fine]:
            chosen, found = some_of(changed, longer, [here for x, bad, here, _ in asked if x.method == name and not bad and not place_of(here)], types[name], table)
            if chosen:
                fine[name] = found
                skipped |= {id(x) for x, _, here, _ in asked if x.method == name and here not in chosen}
    for x, found, here, goal in asked:
        m = methods[x.method]
        place = place_of(here)
        if found and found.pos == here:
            values = {**dict(zip([p.name for p in m.params], found.args)), **found.env}
            x.example = tuple(found.args) if found.what == "ensures" else None
            example = "、".join(f"{p.name} = {contracts.show_value(values[p.name], table)}" for p in m.params + m.results if p.name in values)
            x.why = f"間違い。動かすと破れる: {example}" + ("" if found.what == "ensures" else f"（{found.what}）")
            if id(x) in missing:
                needs, name = missing[id(x)]
                line = f"{table['requires']} {' && '.join(unparse(e, table) for e in needs)}"
                x.why += (f"。前提条件に「{line}」を足せば正しい（証明できた）" if tries.proved(name) else
                          f"。前提条件に「{line}」を足すと、破れる例はなくなる（証明はしていない）")
        elif found:                                       # プログラムのほうの条件が、先に破れる
            at = "、".join(f"{p.name} = {contracts.show_value(v, table)}" for p, v in zip(m.params, found.args))
            x.why = f"「{m.name}」そのものが、{found.pos.line}行目で破れる" + (f"（{at} のとき）" if at else "") + "。先にプログラムを直す"
        elif place:
            x.line, x.place = f"{table['ensures']} {unparse(goal, table)}", place
            x.why = f"契約に書いていないだけ。「{m.name}」の結果の条件の{ {'last': '最後', 'first': '最初'}[place] }に次の1行を足すと、検証を通る: {table['ensures']} {unparse(goal, table)}"
        elif x.method in fine and id(x) not in skipped:
            x.line = f"{table['ensures']} {unparse(goal, table)}"
            more, x.loops = "と、くり返しの不変条件（下に示す）" if fine[x.method] else "", fine[x.method]
            x.why = (f"契約に書いていないだけ。「{m.name}」の結果の条件の最後に、ほかの文の行{more}と一緒に次の1行を足すと、検証を通る: "
                     f"{table['ensures']} {unparse(goal, table)}")
        elif x.method in endless:                         # 結果が出ないので、文が正しいかは調べられない
            at = "、".join(f"{p.name} = {contracts.show_value(v, table)}" for p, v in zip(m.params, endless[x.method]))
            x.why = f"「{m.name}」そのものが、長く動かしても終わらない" + (f"（{at} のとき）" if at else "") + "。止まらないのかもしれない。先にプログラムを見直す"
        else:
            example = allowed(program, m, known_of[x.method], x.expr, table)
            x.why += f"。例: {example} のとき、契約は守られているのに、この文は成り立たない" if example else ""
            x.why += "。動かして破れる例は見つからないが、契約に足しても証明は通らない"
            for _, text, values in loose[id(x)].trace if id(x) in loose else []:
                if "手順「" in text:                                  # 呼んだ手順について、文章が言い足りない
                    given = "、".join(f"{p.name} = {contracts.show_value(v, table)}" for p, v in zip(m.params, loose[id(x)].args))
                    seen = "、".join(f"{n} = {contracts.show_value(v, table)}" for n, v in values.items())
                    x.why += f"。呼んだ{text.split('の契約')[0]}について、文が足りないのかもしれない: {given} のとき、{seen} でもよいことになっている"


def some_of(program, method, marks, types, table):
    """全部の文は一緒に証明できないとき、できる文だけを選ぶ。marks: 文から来た条件の目印の位置。戻り値は (選んだ目印, 不変条件の案)。

    1文だけを足した手順でそれぞれ探し、見つかった分を合わせて、もう一度確かめる。合わせて通らなければ、最初の1文だけにする。"""
    def only(chosen):
        less = replace(method, clauses=[c for c in method.clauses if c.pos not in marks or c.pos in chosen])
        return replace(program, items=[less if i is method else i for i in program.items]), less
    if len(marks) < 2:
        return [], []
    with ThreadPoolExecutor() as pool:
        found = list(pool.map(lambda mark: invariants.suggest(*only([mark]), types, table), marks))
    good = [(mark, ideas) for mark, ideas in zip(marks, found) if ideas is not None]
    union = {(id(i.loop), i.where, unparse(i.expr)): i for _, ideas in good for i in ideas}.values()
    union = [replace(i, pos=Pos(0, n)) for n, i in enumerate(sorted(union, key=lambda i: not invariants.early(i)), 1)]
    chosen = [mark for mark, _ in good]
    if len(good) > 1 and invariants.confirmed(*only(chosen), union, table):
        return chosen, union
    return ([good[0][0]], good[0][1]) if good else ([], [])


def plain(e):
    """「大きくない」のような文から来た !(a > b) を a <= b に、重なった「すべての」を1つにした写し。"""
    e = copy.deepcopy(e)
    if isinstance(e, s.Unary) and e.op == "!" and isinstance(e.operand, s.Compare) and len(e.operand.ops) == 1:
        [(op, pos)] = e.operand.ops
        return replace(e.operand, ops=[(invariants.OPPOSITE[op], pos)])
    if isinstance(e, s.Binary) and e.op in ("&&", "||", "==>"):
        return replace(e, left=plain(e.left), right=plain(e.right))
    if isinstance(e, s.Quantifier):
        body = plain(e.body)
        if e.kind == "forall" and isinstance(body, s.Quantifier) and body.kind == "forall":      # 「すべての」が続くときは、1つにまとめる
            return replace(e, ranges=e.ranges + body.ranges, body=body.body)
        return replace(e, body=body)
    return e


def calling(node, old, new):
    """自分を呼ぶ手順で、呼ぶ先も新しい名前にした写し。"""
    node = copy.deepcopy(node)

    def walk(x):
        if isinstance(x, s.Call) and x.name == old:
            x.name = new
        for y in x if isinstance(x, (list, tuple)) else [getattr(x, f) for f in getattr(x, "__dataclass_fields__", ())]:
            walk(y)
    walk(node)
    return node


def allowed(program, method, known, goal, table):
    """known がすべて成り立ち、goal が成り立たない値の例。小さな値を総当たりする。なければ None。"""
    contracts.learn(program)
    params, evaluator = method.params + method.results, Evaluator(program, 100_000)
    try:
        for size in contracts.SIZES[:2]:
            for values in product(*[contracts.small(p.type, size) for p in params]):
                env = dict(zip([p.name for p in params], values))
                if evaluator.holds(known, env) and not evaluator.holds([goal], env):
                    return "、".join(f"{p.name} = {contracts.show_value(v, table)}" for p, v in zip(params, values))
    except Budget:
        pass
    return None


def show(expr, program):
    try:
        return sentence.write(expr)
    except sentence.NotSayable:
        return next((c.text for c in program.conditions if c.expr is expr), "?")


def lies(spoken):
    return [x for x in spoken if x.claim == "proven" and x.status != "proven"]


def write_marks(source, spoken, words):
    """印を直した文章。プログラムと結びつかず、印もない文は、そのままにする。"""
    for x in reversed(spoken):
        if x.claim or x.expr is not None:
            a, b = x.mark_at
            source = source[:a] + f" {words[x.status]}" + source[b:]
    return source


def main(argv, program, table):
    """argv: ["say"] か ["tell", 文章のファイル, --write があれば書き直す]"""
    words = keywords.load_marks()
    if argv[0] == "say":
        with tempfile.TemporaryDirectory() as folder:
            outcome = check.check(program, to_dafny.translate(program, table), table, folder)
        print(say(program, outcome, words), end="")
        return 0
    path = Path(argv[1])
    source = path.read_text(encoding="utf-8")
    spoken = judge(program, table, source, words)
    if "--write" in argv:
        path.write_text(write_marks(source, spoken, words), encoding="utf-8")
    for x in spoken:
        if x.claim or x.expr is not None:
            print(f"{path}:{x.pos.line}:{x.pos.col}: {words[x.status]} {x.text}\n    {x.why}" + "".join(f"。{n}" for n in x.notes))
    for name, loops in {x.method: x.loops for x in spoken if x.loops}.items():
        print(f"「{name}」のくり返しに、一緒に足す行:\n" + "\n".join(f"    {invariants.show(i, table)}" for i in loops))
    for x in lies(spoken):
        print(f"{path}:{x.pos.line}:{x.pos.col}: 偽りの印: 「{words['proven']}」とは言えない")
    return 1 if lies(spoken) else 0
