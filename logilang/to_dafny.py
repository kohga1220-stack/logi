"""構文木 → Dafny のソース。

名前と型をここで確かめ、Logi の行に直せる誤りは Dafny に渡す前に止める。
出力した文字がどの Logi の位置から来たかを記録し、Dafny の報告を Logi の行に戻せるようにする。

この変換が Logi の意味を正しく写しているかは、Dafny では証明されない（README の「限界」）。
"""

import re
from bisect import bisect_right
from contextlib import contextmanager
from dataclasses import dataclass

from . import keywords, kinds
from . import syntax as s
from .errors import LogiError, Pos


def join(a, b):
    """2つの型をまとめた型。合わなければ None。seq<?> は、空の配列 [] のように要素の型がまだ分からないもの。"""
    if a == b:
        return a
    if "?" in (a, b):
        return b if a == "?" else a
    if a[0] == b[0] == "@":
        (one, mine), (two, yours) = kinds.split(a), kinds.split(b)
        inner = [join(x, y) for x, y in zip(mine, yours)] if one == two else [None]
        return None if None in inner else kinds.made(one, inner)
    if a[:4] == b[:4] and a[:4] in ("seq<", "bag<"):
        inner = join(a[4:-1], b[4:-1])
        return inner and f"{a[:4]}{inner}>"
    return None


def renamed_to(e, by, pos):
    """名前を、by の式に置きかえた写し。位置は、全部 pos にする。"""
    if isinstance(e, s.Name) and e.name in by:
        return by[e.name]
    if isinstance(e, (list, tuple)) and not isinstance(e, Pos):
        return type(e)(renamed_to(x, by, pos) for x in e)
    if isinstance(e, Pos):
        return pos
    if hasattr(e, "__dataclass_fields__"):
        return type(e)(**{f: renamed_to(getattr(e, f), by, pos) for f in e.__dataclass_fields__})
    return e


def free_types(types):
    """型の一覧に出てくる、「どの型でもよい」の名前。出てくる順。"""
    return list(dict.fromkeys(n for t in types for n in re.findall(r"(?<![@\w])\w+", t) if n not in ("seq", "bag", "int", "bool", "char", "real")))


def fitted(wanted, got, found):
    """wanted の「どの型でもよい」のところに入る型を、got から決めて found に足す。"""
    if wanted[:4] == got[:4] == "seq<":
        fitted(wanted[4:-1], got[4:-1], found)
    elif wanted[0] == got[0] == "@":
        for a, b in zip(kinds.split(wanted)[1], kinds.split(got)[1]):
            fitted(a, b, found)
    elif free_types([wanted]) == [wanted]:
        found[wanted] = join(found.get(wanted, got), got) or found[wanted]


filled = kinds.filled


def plain(type_):
    """Dafny での型の書き方。"""
    return type_.replace("@", "")


ORDERED = ("int", "real", "char")        # 大小を比べられる型


def letters(text, quote):
    """文字を、Dafny の文字列の中の書き方に。"""
    out = []
    for c in text:
        out.append("\\" + {"\n": "n", "\t": "t"}.get(c, c) if c in "\n\t\\" + quote else c if " " <= c <= "~" else "\\U{%04X}" % ord(c))
    return quote + "".join(out) + quote


@dataclass
class Result:
    text: str
    has_main: bool
    marks: list       # [((Dafny の行, 桁), Logi の Pos)]。行は1始まり、桁は0始まり
    spans: dict       # 手順・関数の名前 → (始まりの行, 終わりの次の行)
    probes: list      # [(行, 条件の位置の一覧)]。Probe を書いた行
    types: dict       # 手順・関数の名前 → {中の名前: 型}

    def source_pos(self, line, character):
        """Dafny の位置（行は1始まり、桁は0始まり）→ Logi の位置。"""
        i = bisect_right([m[0] for m in self.marks], (line, character))
        return self.marks[max(i - 1, 0)][1] if self.marks else None


def used_names(node):
    """式に出てくる名前。"""
    if isinstance(node, s.Name):
        return {node.name}
    parts = node if isinstance(node, (list, tuple)) else [getattr(node, f) for f in getattr(node, "__dataclass_fields__", ())]
    return set().union(*[used_names(x) for x in parts])


def member(e):
    """「a の中に、x と同じものがある」（ある u: 0..|a| で a[u] == x）なら (x, a)。ほかの形なら None。

    「すべての〜について、〜がある」の中では、Dafny の x in a に直す。意味は同じで、ある のままだと、Dafny は同じ文どうしでも証明できないことがある。"""
    if e.kind != "exists" or len(e.ranges) != 1 or not (isinstance(e.body, s.Compare) and [op for op, _ in e.body.ops] == ["=="]):
        return None
    [r] = e.ranges
    for cell, value in (e.body.operands, e.body.operands[::-1]):
        if isinstance(cell, s.Index) and isinstance(cell.array, s.Name) and isinstance(cell.index, s.Name) and cell.index.name == r.name \
                and isinstance(r.low, s.Num) and int(r.low.value) == 0 and isinstance(r.high, s.Length) and isinstance(r.high.array, s.Name) \
                and r.high.array.name == cell.array.name and r.name not in used_names(value):
            return value, cell.array
    return None


def statements(body):
    """中の文も含めて、すべての文。"""
    for st in body:
        yield st
        for part in ("then", "other", "body"):
            yield from statements(getattr(st, part, None) or [])


def lemmas(program, main=None):
    """補題（証明のためだけの手順）の名前。結果も、画面に見せるものもなく、結果の条件だけがあって、呼ぶのも補題だけのもの。

    Dafny の lemma に直す。動かすときには消え、Dafny が帰納法を自分でも試すようになる。"""
    methods = {m.name: m for m in program.items if isinstance(m, s.Method)}
    found = {m.name for m in methods.values() if not m.results and m.name != main and any(c.kind == "ensures" for c in m.clauses)
             and not any(isinstance(st, s.Print) for st in statements(m.body))}

    def calls(m):
        return {e.name for st in statements(m.body) for e in [getattr(st, "call", None), *getattr(st, "values", [])] if isinstance(e, s.Call) and e.name in methods}
    while True:
        less = {n for n in found if calls(methods[n]) <= found}
        if less == found:
            return found
        found = less


class Translator:
    def __init__(self, program, table):
        self.program, self.table = program, table
        kinds.register(program)
        self.lemmas = lemmas(program, table["main"])
        self.parts, self.marks = [], []
        self.spans, self.probes, self.types = {}, [], {}
        self.line, self.col = 1, 0
        self.items = {}
        self.vars = {}          # いま見える名前 → (型, 代入できるか)
        self.seen = {}          # いまの手順・関数で宣言した名前すべて
        self.loops = 0          # くり返しの中の深さ
        self.nested = 0         # 「すべての」「ある」の中の深さ

    # --- 出力 ---
    def put(self, text, pos=None):
        if pos:
            self.marks.append(((self.line, self.col), pos))
        self.parts.append(text)
        if "\n" in text:
            self.line += text.count("\n")
            self.col = len(text) - text.rindex("\n") - 1
        else:
            self.col += len(text)

    # --- 名前と型 ---
    def declare(self, name, type_, assignable, pos):
        if name in self.vars or name in self.items:
            raise LogiError(f"名前「{name}」は、もう使われています", pos)
        self.vars[name] = self.seen[name] = (type_, assignable)

    def word(self, type_):
        """型を Logi の語で。"""
        if type_[0] == "@":
            name, inner = kinds.split(type_)
            return name + (f"<{', '.join('?' if t == '?' else self.word(t) for t in inner)}>" if inner else "")
        if type_[-1] != ">":
            return self.table.get(type_, "型の分からない値" if type_ == "?" else type_)
        if type_[:4] == "bag<":
            return f"{self.table['contents']}（配列の内容）"
        inner = type_[4:-1]
        return f"{self.table['seq']}<{'?' if inner == '?' else self.word(inner)}>"

    def want(self, expr, type_, what):
        got = join(self.type_of(expr), type_)
        if got is None:
            raise LogiError(f"{what}は {self.word(type_)} ですが、{self.word(self.type_of(expr))} が書かれています", expr.pos)
        return got

    def array(self, expr, what, known=True):
        """配列の型。known: 要素の型が分からない空の配列 [] を断る。"""
        got = self.type_of(expr)
        if got[:4] != "seq<":
            raise LogiError(f"{what}は配列（{self.table['seq']}）ですが、{self.word(got)} が書かれています", expr.pos)
        if known and "?" in got:
            raise LogiError("空の配列 [] の要素の型が分かりません", expr.pos)
        return got

    @contextmanager
    def scope(self, ranges):
        """範囲の変数が見える間。範囲の式も、ここで確かめる。"""
        outer, self.vars = self.vars, dict(self.vars)
        for r in ranges:
            self.want(r.low, "int", "範囲の始め")
            self.want(r.high, "int", "範囲の終わり")
            self.declare(r.name, "int", False, r.pos)
        yield
        self.vars = outer

    def args(self, call, item):
        if len(call.args) != len(item.params):
            raise LogiError(f"「{call.name}」の引数は {len(item.params)} 個ですが、{len(call.args)} 個あります", call.pos)
        found = {}
        for a, p in zip(call.args, item.params):
            fitted(p.type, self.type_of(a), found)
        for a, p in zip(call.args, item.params):
            self.want(a, filled(p.type, found), f"「{call.name}」の引数 {p.name} ")
        return found

    def everywhere(self, st, item, indent):
        """補題を「どの値でも」（_）使う。Dafny の forall 文にする。"""
        if item.name not in self.lemmas:
            raise LogiError(f"「_」（どの値でも）は、補題（証明のためだけの手順）にだけ渡せます。「{item.name}」は、動かす手順です", st.pos)
        if len(st.call.args) != len(item.params):
            raise LogiError(f"「{item.name}」の引数は {len(item.params)} 個ですが、{len(st.call.args)} 個あります", st.pos)
        found, everything, by, new = {}, self.vars, {}, []
        for a, p in zip(st.call.args, item.params):
            if not isinstance(a, s.Any) or a.type:
                fitted(p.type, a.type if isinstance(a, s.Any) else self.type_of(a), found)
        for a, p in zip(st.call.args, item.params):
            type_ = filled(p.type, found)
            if not isinstance(a, s.Any):
                self.want(a, type_, f"「{item.name}」の引数 {p.name} ")
                by[p.name] = a
                continue
            if a.type and a.type != type_:
                raise LogiError(f"「{item.name}」の引数 {p.name} の型は {kinds.spell(type_, self.table)} です", a.pos)
            if not a.type and set(free_types([p.type])) - set(found):
                raise LogiError(f"ここの「_」の型が決まりません。「_: 型」と書いてください", a.pos)
            by[p.name] = s.Name(f"{p.name}'{len(new)}", a.pos)
            new.append((by[p.name].name, type_))
        self.vars = everything | {n: (t, False) for n, t in new}
        self.put("forall " + ", ".join(f"{n}: {plain(t)}" for n, t in new), st.pos)
        for kind, word in (("requires", " | "), ("ensures", f"\n{indent}  ensures ")):
            for i, c in enumerate([c for c in item.clauses if c.kind == kind]):
                self.put(" && (" if i and kind == "requires" else word + "(" * (kind == "requires"), st.pos)
                self.expr(renamed_to(c.expr, by, st.pos))
                self.put(")" * (kind == "requires"))
        self.put(" {\n" + indent + "  ")
        self.expr(s.Call(item.name, [by[p.name] for p in item.params], st.pos))
        self.put(";\n" + indent + "}\n", st.pos)
        self.vars = everything
        return None

    def type_of(self, e):
        if isinstance(e, s.Num):
            return "int"
        if isinstance(e, s.Bool):
            return "bool"
        if isinstance(e, s.Real):
            return "real"
        if isinstance(e, s.Char):
            return "char"
        if isinstance(e, s.Text):
            return "seq<char>"
        if isinstance(e, s.Convert):
            if self.type_of(e.value) not in ORDERED:
                raise LogiError(f"{self.table[e.type]} に変えられるのは、{'、'.join(self.table[t] for t in ORDERED)} だけです", e.value.pos)
            return e.type
        if isinstance(e, s.Name):
            if e.name not in self.vars:
                raise LogiError(f"名前「{e.name}」は、ここでは使えません（宣言がありません）", e.pos)
            return self.vars[e.name][0]
        if isinstance(e, s.Call):
            item = self.items.get(e.name)
            if item is None:
                raise LogiError(f"「{e.name}」という手順も関数もありません", e.pos)
            if isinstance(item, s.Method):
                raise LogiError(f"手順「{e.name}」は、式の中では呼べません。結果を変数に入れてから使います", e.pos)
            return filled(item.result, self.args(e, item))
        if isinstance(e, s.Make):
            data, form = kinds.form(e.form)
            if len(e.args) != len(form.params):
                raise LogiError(f"「{e.form}」の中身は {len(form.params)} 個ですが、{len(e.args)} 個あります", e.pos)
            found = {}
            for a, p in zip(e.args, form.params):
                fitted(p.type, self.type_of(a), found)
            for a, p in zip(e.args, form.params):
                self.want(a, filled(p.type, {n: found.get(n, "?") for n in data.generic}), f"「{e.form}」の {p.name} ")
            return kinds.made(data.name, [found.get(n, "?") for n in data.generic])
        if isinstance(e, (s.Is, s.Part)):
            t = self.type_of(e.value)
            if t[0] != "@":
                raise LogiError(f"「.」の左は、{self.table['datatype']} で作った型の値です。{self.word(t)} が書かれています", e.value.pos)
            if isinstance(e, s.Is):
                if e.form not in [f.name for f, _ in kinds.forms(t)]:
                    raise LogiError(f"{self.word(t)} に「{e.form}」という形はありません", e.pos)
                return "bool"
            got = kinds.field_of(t, e.name)
            if got is None:
                raise LogiError(f"{self.word(t)} に「{e.name}」という部分はありません", e.pos)
            return got
        if isinstance(e, s.Unary):
            t = ("real" if self.type_of(e.operand) == "real" else "int") if e.op == "-" else "bool"
            self.want(e.operand, t, f"{e.op} のあと")
            return t
        if isinstance(e, s.Array):
            if not e.items:
                return "seq<?>"
            t = self.type_of(e.items[0])
            if t[:4] == "bag<":
                raise LogiError(f"{self.word(t)} は、配列に入れられません", e.items[0].pos)
            for x in e.items:
                t = self.want(x, t, "配列の要素")
            return f"seq<{t}>"
        if isinstance(e, (s.Index, s.Slice, s.Update)):
            t = self.array(e.array, "[ の左")
            for x in (e.low, e.high) if isinstance(e, s.Slice) else (e.index,):
                if x is not None:
                    self.want(x, "int", "要素の番号")
            if isinstance(e, s.Update):
                self.want(e.value, t[4:-1], "入れる値")
            return t[4:-1] if isinstance(e, s.Index) else t
        if isinstance(e, s.Length):
            self.array(e.array, "| と | の間")
            return "int"
        if isinstance(e, s.Contents):
            return "bag" + self.array(e.array, f"{self.table['contents']} の中", known=False)[3:]
        if isinstance(e, s.Quantifier):
            with self.scope(e.ranges):
                self.want(e.body, "bool", "条件")
            return "bool"
        if isinstance(e, s.Binary) and e.op == "+" and self.type_of(e.left)[:4] == "seq<":
            return self.want(e.right, self.type_of(e.left), "+ の右")
        if isinstance(e, s.Binary):
            t = "bool" if e.op in ("&&", "||", "==>") else "real" if e.op != "%" and self.type_of(e.left) == "real" else "int"
            self.want(e.left, t, f"{e.op} の左")
            self.want(e.right, t, f"{e.op} の右")
            return t
        if isinstance(e, s.Compare):
            t = self.type_of(e.operands[0])
            if not (len(e.ops) == 1 and e.ops[0][0] in ("==", "!=")) and t not in ORDERED:
                t = "int"
            for operand in e.operands:
                t = self.want(operand, t, "比べる値")
            if "?" in t:
                raise LogiError("空の配列 [] の要素の型が分かりません", e.operands[0].pos)
            return "bool"
        self.want(e.cond, "bool", "条件")
        t = self.type_of(e.then)
        return self.want(e.other, t, f"{self.table['else']} の側")

    # --- 式 ---
    def expr(self, e):
        if isinstance(e, s.Num):
            self.put(e.value.lstrip("0") or "0", e.pos)
        elif isinstance(e, s.Real):
            self.put(e.value, e.pos)
        elif isinstance(e, s.Char):
            self.put(letters(e.value, "'"), e.pos)
        elif isinstance(e, s.Text):
            self.put(letters(e.value, '"'), e.pos)
        elif isinstance(e, s.Convert):
            source = self.type_of(e.value)
            self.put("((" if (source, e.type) in (("real", "char"), ("char", "real")) else "(", e.pos)
            self.expr(e.value)
            self.put({("real", "int"): ").Floor", ("real", "char"): ").Floor as char)", ("char", "real"): " as int) as real)"}.get((source, e.type), f" as {e.type})"), e.pos)
        elif isinstance(e, s.Bool):
            self.put("true" if e.value else "false", e.pos)
        elif isinstance(e, s.Name):
            self.put(e.name, e.pos)
        elif isinstance(e, s.Call):
            self.put(self.item_name(e.name) + "(", e.pos)
            self.commas(e.args)
            self.put(")", e.pos)
        elif isinstance(e, s.Make):
            self.put(f"{kinds.form(e.form)[0].name}.{e.form}" + "(" * bool(e.args), e.pos)
            self.commas(e.args)
            self.put(")" * bool(e.args), e.pos)
        elif isinstance(e, (s.Is, s.Part)):
            self.expr(e.value)
            self.put(f".{e.form}?" if isinstance(e, s.Is) else f".{e.name}", e.pos)
        elif isinstance(e, s.Unary):
            self.put("(" + e.op, e.pos)
            self.expr(e.operand)
            self.put(")", e.pos)
        elif isinstance(e, s.Binary):
            self.put("(", e.pos)
            self.expr(e.left)
            self.put(f" {e.op} ", e.pos)
            self.expr(e.right)
            self.put(")", e.pos)
        elif isinstance(e, s.Compare):
            self.put("(", e.pos)
            self.expr(e.operands[0])
            for (op, pos), operand in zip(e.ops, e.operands[1:]):
                self.put(f" {op} ", pos)
                self.expr(operand)
            self.put(")", e.pos)
        elif isinstance(e, s.Array):
            self.put("[", e.pos)
            self.commas(e.items)
            self.put("]", e.pos)
        elif isinstance(e, s.Index):
            self.expr(e.array)
            self.put("[", e.pos)
            self.expr(e.index)
            self.put("]", e.pos)
        elif isinstance(e, s.Slice):
            self.expr(e.array)
            self.put("[", e.pos)
            if e.low:
                self.expr(e.low)
            self.put("..", e.pos)
            if e.high:
                self.expr(e.high)
            self.put("]", e.pos)
        elif isinstance(e, s.Update):
            self.expr(e.array)
            self.replaced([(e.index, e.value)], e.pos)
        elif isinstance(e, s.Length):
            self.put("|", e.pos)
            self.expr(e.array)
            self.put("|", e.pos)
        elif isinstance(e, s.Contents):
            self.put("multiset(", e.pos)
            self.expr(e.array)
            self.put(")", e.pos)
        elif isinstance(e, s.Quantifier) and self.nested and member(e):
            value, array = member(e)
            self.put("(", e.pos)
            self.expr(value)
            self.put(" in ", e.pos)
            self.expr(array)
            self.put(")", e.pos)
        elif isinstance(e, s.Quantifier):
            # {:nowarn}: 証明器の手がかり（トリガー）が選べないという注意を、誤りとして扱わせない
            self.put(f"({e.kind} " + ", ".join(f"{r.name}: int" for r in e.ranges) + " {:nowarn} :: ", e.pos)
            for i, r in enumerate(e.ranges):
                self.put(" && " if i else "(", r.pos)
                self.expr(r.low)
                self.put(f" <= {r.name} < ", r.pos)
                self.expr(r.high)
            self.put(") ==> " if e.kind == "forall" else ") && ", e.pos)
            self.nested += 1
            outer, self.vars = self.vars, {**self.vars, **{r.name: ("int", False) for r in e.ranges}}      # 中の「型を変える」が、範囲の変数の型を見る
            self.expr(e.body)
            self.vars = outer
            self.nested -= 1
            self.put(")", e.pos)
        else:
            self.put("(if ", e.pos)
            self.expr(e.cond)
            self.put(" then ", e.pos)
            self.expr(e.then)
            self.put(" else ", e.pos)
            self.expr(e.other)
            self.put(")", e.pos)

    def replaced(self, pairs, pos):
        """[番号 := 値] を並べる。番号も値も、置きかえる前の配列で計算される。"""
        for index, value in pairs:
            self.put("[", pos)
            self.expr(index)
            self.put(" := ", pos)
            self.expr(value)
            self.put("]", pos)

    def commas(self, exprs):
        for i, e in enumerate(exprs):
            if i:
                self.put(", ")
            self.expr(e)

    # --- 宣言 ---
    def item_name(self, name):
        return "Main" if name == self.table["main"] else name

    def translate(self):
        main = None
        for item in self.program.items:
            if item.name in self.items:
                raise LogiError(f"名前「{item.name}」は、もう使われています", item.pos)
            self.items[item.name] = item
            if item.name == self.table["main"]:
                main = item
                if isinstance(item, s.Function) or item.params or item.results \
                        or any(c.kind == "requires" for c in item.clauses):
                    raise LogiError(f"「{item.name}」は実行の入口なので、引数・結果・前提条件のない {self.table['method']} にします",
                                    item.pos)
        self.datas()
        for item in self.program.items:
            self.vars, self.seen, start = {}, {}, self.line
            self.method(item) if isinstance(item, s.Method) else self.function(item)
            self.spans[item.name] = (start, self.line)
            self.types[item.name] = {name: type_ for name, (type_, _) in self.seen.items()}
        return Result("".join(self.parts), main is not None, self.marks, self.spans, self.probes, self.types)

    def datas(self):
        """自分で作った型の宣言。形の名前は、プログラムの中で1つずつ。"""
        kinds.register(self.program)
        taken = set(self.items)
        for d in self.program.types:
            for name, pos in [(d.name, d.pos), *[(f.name, f.pos) for f in d.forms]]:
                if name in taken:
                    raise LogiError(f"名前「{name}」は、もう使われています", pos)
                taken.add(name)
            parts = {}
            for f in d.forms:
                for p in f.params:
                    if parts.setdefault(p.name, p.type) != p.type or [q.name for q in f.params].count(p.name) > 1:
                        raise LogiError(f"「{d.name}」の部分「{p.name}」が、2つの型で使われています", p.pos)
                    for t in re.findall(r"@(\w+)", p.type):
                        if t not in kinds.known:
                            raise LogiError(f"「{t}」という型はありません", p.pos)
        for d in self.program.types:
            self.put(f"datatype {d.name}" + (f"<{', '.join(d.generic)}>" if d.generic else "") + " = ", d.pos)
            for i, f in enumerate(d.forms):
                self.put(" | " * bool(i) + f.name + (f"({', '.join(f'{p.name}: {plain(p.type)}' for p in f.params)})" if f.params else ""), f.pos)
            self.put("\n\n")

    @staticmethod
    def generics(types, proof=False):
        """proof: 補題は動かさないので、値を比べられる型でなくてもよい（書くと、Dafny が要らないと言う）。"""
        names = free_types(types)
        return "<" + ", ".join(n if proof else f"{n}(==)" for n in names) + ">" if names else ""

    def params(self, params, assignable):
        self.put("(")
        for i, p in enumerate(params):
            self.declare(p.name, p.type, assignable, p.pos)
            self.put((", " if i else "") + f"{p.name}: {plain(p.type)}", p.pos)
        self.put(")")

    def clauses(self, clauses, indent, before=None):
        """before: 結果の条件のほかで見える名前（結果の名前は、結果の条件でだけ使える）。"""
        everything = self.vars
        decreases = [c for c in clauses if c.kind == "decreases"]
        for c in clauses:
            self.vars = everything if before is None or c.kind == "ensures" else before
            if c.kind == "decreases":
                self.type_of(c.expr)
                if c is not decreases[0]:
                    continue                    # 減る値は、Dafny では1つの decreases に並べて書く
            else:
                self.want(c.expr, "bool", "条件")
            self.put(f"{indent}{c.kind} ", c.pos)
            self.commas([d.expr for d in decreases] if c.kind == "decreases" else [c.expr])
            self.put("\n")
        self.vars = everything

    def method(self, m):
        self.put(f"{'lemma' if m.name in self.lemmas else 'method'} {self.item_name(m.name)}{self.generics([p.type for p in m.params + m.results], m.name in self.lemmas)}", m.pos)
        self.params(m.params, False)
        names = dict(self.vars)
        if m.results:
            self.put(" returns ")
            self.params(m.results, True)
        self.put("\n")
        self.clauses(m.clauses, "  ", names)
        self.put("{\n", m.pos)
        self.block(m.body, "  ")
        self.put("}\n\n", m.end)

    def function(self, f):
        self.put(f"function {f.name}{self.generics([p.type for p in f.params] + [f.result])}", f.pos)
        self.params(f.params, False)
        self.put(f": {plain(f.result)}\n")
        self.clauses(f.clauses, "  ")
        self.want(f.body, f.result, f"関数「{f.name}」の値")
        self.put("{\n  ", f.pos)
        self.expr(f.body)
        self.put("\n}\n\n", f.pos)

    # --- 文 ---
    def block(self, body, indent):
        outer = dict(self.vars)
        for before, stmt in zip([None, *body], body):
            if isinstance(before, (s.Return, s.Break)):
                raise LogiError(f"{self.table['return' if isinstance(before, s.Return) else 'break']} のあとの文は、決して動きません", stmt.pos)
            self.put(indent, stmt.pos)
            self.statement(stmt, indent)
        self.vars = outer

    def right_side(self, values, count, pos):
        """:= の右側の型の一覧。右側は、式を同じ数だけ並べるか、手順の呼び出しを1つ書く。"""
        if len(values) == 1 and isinstance(values[0], s.Call):
            item = self.items.get(values[0].name)
            if isinstance(item, s.Method):
                found = self.args(values[0], item)
                if len(item.results) != count:
                    raise LogiError(f"手順「{item.name}」の結果は {len(item.results)} 個ですが、受け取る名前は {count} 個です", pos)
                return [filled(r.type, found) for r in item.results]
        if len(values) != count:
            raise LogiError(f":= の左は {count} 個ですが、右は {len(values)} 個です", pos)
        return [self.type_of(v) for v in values]

    def statement(self, st, indent):
        inner = indent + "  "
        if isinstance(st, s.Var):
            types = self.right_side(st.values, len(st.params), st.pos)
            for (name, wanted, pos), got in zip(st.params, types):
                if wanted and not join(wanted, got):
                    raise LogiError(f"「{name}」は {self.word(wanted)} ですが、値は {self.word(got)} です", pos)
                if got[:4] == "bag<":
                    raise LogiError(f"{self.word(got)} は、変数に入れられません（== か != で比べるだけ）", pos)
                if not wanted and "?" in got:
                    raise LogiError(f"空の配列 [] の要素の型が分かりません。「{name}: {self.table['seq']}<{self.table['int']}>」のように型を書きます", pos)
                self.declare(name, wanted or got, True, pos)
            self.put("var " + ", ".join(f"{n}: {plain(self.vars[n][0])}" for n, _, _ in st.params) + " := ", st.pos)
            self.commas(st.values)
            self.put(";\n", st.pos)
        elif isinstance(st, s.Assign):
            types = self.right_side(st.values, len(st.targets), st.pos)
            calls = isinstance(st.values[0], s.Call) and isinstance(self.items[st.values[0].name], s.Method)
            assigned = {}                   # 名前 → 新しい値。要素ごとに入れるときは [(番号, 値), …]
            for target, got, value in zip(st.targets, types, [None] * len(types) if calls else st.values):
                name = target.array.name if isinstance(target, s.Index) else target.name
                self.want(target, got, f"「{name}」に入れる値の型")
                if not self.vars[name][1]:
                    raise LogiError(f"引数「{name}」には代入できません", target.pos)
                if isinstance(target, s.Index) and calls:
                    raise LogiError("手順の結果は、配列の要素に直接は入れられません。いったん変数に入れます", target.pos)
                if name in assigned and not (isinstance(target, s.Index) and isinstance(assigned[name], list)):
                    raise LogiError("同じ名前に、2つの値を一度に入れています", st.pos)
                if isinstance(target, s.Index):
                    assigned.setdefault(name, []).append((target.index, value))
                else:
                    assigned[name] = value
            self.put(", ".join(assigned) + " := ", st.pos)
            for i, (name, value) in enumerate(assigned.items()):
                if calls:
                    break
                self.put(", " if i else "")
                if isinstance(value, list):
                    self.put(name, st.pos)
                    self.replaced(value, st.pos)
                else:
                    self.expr(value)
            if calls:
                self.commas(st.values)
            self.put(";\n", st.pos)
        elif isinstance(st, s.CallStmt):
            item = self.items.get(st.call.name)
            if not isinstance(item, s.Method):
                raise LogiError(f"「{st.call.name}」という手順はありません", st.pos)
            if any(isinstance(a, s.Any) for a in st.call.args):
                return self.everywhere(st, item, indent)
            self.args(st.call, item)
            if item.results:
                raise LogiError(f"手順「{item.name}」の結果を、受け取る名前がありません", st.pos)
            self.expr(st.call)
            self.put(";\n", st.pos)
        elif isinstance(st, s.If):
            self.want(st.cond, "bool", "条件")
            self.put("if ", st.pos)
            self.expr(st.cond)
            self.put(" {\n")
            self.block(st.then, inner)
            self.put(indent + "}")
            if st.other is not None:
                self.put(" else {\n")
                self.block(st.other, inner)
                self.put(indent + "}")
            self.put("\n")
        elif isinstance(st, s.While):
            self.want(st.cond, "bool", "条件")
            self.put("while ", st.pos)
            self.expr(st.cond)
            self.put("\n")
            self.clauses(st.clauses, inner)
            self.put(indent + "{\n", st.pos)
            self.loops += 1
            self.block(st.body, inner)
            self.loops -= 1
            self.put(indent + "}\n", st.pos)
        elif isinstance(st, s.Assert):
            self.want(st.expr, "bool", "確認する条件")
            self.put("assume {:axiom} " if isinstance(st, s.Assume) else "assert ", st.pos)
            self.expr(st.expr)
            self.put(";\n", st.pos)
        elif isinstance(st, s.Probe):
            self.probes.append((self.line, st.targets))
            self.put("if * { assert false; }\n", st.pos)        # 分かれ道の片方だけで尋ねるので、先の証明に影響しない
        elif isinstance(st, s.Print):
            types = [self.type_of(v) for v in st.values]
            for v, type_ in zip(st.values, types):
                if type_[:4] == "bag<" or "?" in type_ or type_ not in ("bool", "seq<bool>") and "bool" in kinds.within(type_):
                    raise LogiError(f"{self.word(type_)} は見せられません", v.pos)
            for i, (v, type_) in enumerate(zip(st.values, types)):
                self.put((indent if i else "") + "print " + ("\" \", " if i else ""), v.pos)
                if type_ == "seq<bool>":
                    self.put('"[";\n' + f"{indent}{{ var q' := ", v.pos)
                    self.expr(v)
                    self.put("; for i' := 0 to |q'| { print if i' > 0 then \", \" else \"\", " + f"(if q'[i'] then \"{self.table['true']}\" else \"{self.table['false']}\")"
                             + "; } }\n" + f'{indent}print "]"', v.pos)
                elif type_ == "char":                   # 'a' ではなく、a と見せる
                    self.put("[", v.pos)
                    self.expr(v)
                    self.put("];\n", v.pos)
                    continue
                elif type_ == "bool":                   # 真偽値は Logi の語で見せる
                    self.put("(if ", v.pos)
                    self.expr(v)
                    self.put(f' then "{self.table["true"]}" else "{self.table["false"]}")', v.pos)
                else:
                    self.expr(v)
                self.put(";\n", v.pos)
            self.put(indent + 'print "\\n";\n', st.pos)
        elif isinstance(st, s.Break):
            if not self.loops:
                raise LogiError(f"{self.table['break']} は、くり返し（{self.table['while']}）の中でだけ使えます", st.pos)
            self.put("break;\n", st.pos)
        else:
            self.put("return;\n", st.pos)


def translate(program, table=None):
    return Translator(program, table or keywords.load()).translate()
