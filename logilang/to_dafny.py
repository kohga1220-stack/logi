"""構文木 → Dafny のソース。

名前と型をここで確かめ、Logi の行に直せる誤りは Dafny に渡す前に止める。
出力した文字がどの Logi の位置から来たかを記録し、Dafny の報告を Logi の行に戻せるようにする。

この変換が Logi の意味を正しく写しているかは、Dafny では証明されない（README の「限界」）。
"""

from bisect import bisect_right
from dataclasses import dataclass

from . import keywords
from . import syntax as s
from .errors import LogiError


@dataclass
class Result:
    text: str
    has_main: bool
    marks: list       # [((Dafny の行, 桁), Logi の Pos)]。行は1始まり、桁は0始まり
    spans: dict       # 手順・関数の名前 → (始まりの行, 終わりの次の行)
    probes: list      # [(行, 条件の位置の一覧)]。Probe を書いた行

    def source_pos(self, line, character):
        """Dafny の位置（行は1始まり、桁は0始まり）→ Logi の位置。"""
        i = bisect_right([m[0] for m in self.marks], (line, character))
        return self.marks[max(i - 1, 0)][1] if self.marks else None


class Translator:
    def __init__(self, program, table):
        self.program, self.table = program, table
        self.type_word = {"int": table["int"], "bool": table["bool"]}
        self.parts, self.marks = [], []
        self.spans, self.probes = {}, []
        self.line, self.col = 1, 0
        self.items = {}
        self.vars = {}          # いま見える名前 → (型, 代入できるか)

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
        self.vars[name] = (type_, assignable)

    def want(self, expr, type_, what):
        got = self.type_of(expr)
        if got != type_:
            raise LogiError(f"{what}は {self.type_word[type_]} ですが、{self.type_word[got]} が書かれています", expr.pos)

    def args(self, call, item):
        if len(call.args) != len(item.params):
            raise LogiError(f"「{call.name}」の引数は {len(item.params)} 個ですが、{len(call.args)} 個あります", call.pos)
        for a, p in zip(call.args, item.params):
            self.want(a, p.type, f"「{call.name}」の引数 {p.name} ")

    def type_of(self, e):
        if isinstance(e, s.Num):
            return "int"
        if isinstance(e, s.Bool):
            return "bool"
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
            self.args(e, item)
            return item.result
        if isinstance(e, s.Unary):
            t = "int" if e.op == "-" else "bool"
            self.want(e.operand, t, f"{e.op} のあと")
            return t
        if isinstance(e, s.Binary):
            t = "bool" if e.op in ("&&", "||", "==>") else "int"
            self.want(e.left, t, f"{e.op} の左")
            self.want(e.right, t, f"{e.op} の右")
            return t
        if isinstance(e, s.Compare):
            t = "int"
            if len(e.ops) == 1 and e.ops[0][0] in ("==", "!="):
                t = self.type_of(e.operands[0])
            for operand in e.operands:
                self.want(operand, t, "比べる値")
            return "bool"
        self.want(e.cond, "bool", "条件")
        t = self.type_of(e.then)
        self.want(e.other, t, f"{self.table['else']} の側")
        return t

    # --- 式 ---
    def expr(self, e):
        if isinstance(e, s.Num):
            self.put(e.value.lstrip("0") or "0", e.pos)
        elif isinstance(e, s.Bool):
            self.put("true" if e.value else "false", e.pos)
        elif isinstance(e, s.Name):
            self.put(e.name, e.pos)
        elif isinstance(e, s.Call):
            self.put(self.item_name(e.name) + "(", e.pos)
            self.commas(e.args)
            self.put(")", e.pos)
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
        else:
            self.put("(if ", e.pos)
            self.expr(e.cond)
            self.put(" then ", e.pos)
            self.expr(e.then)
            self.put(" else ", e.pos)
            self.expr(e.other)
            self.put(")", e.pos)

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
        for item in self.program.items:
            self.vars, start = {}, self.line
            self.method(item) if isinstance(item, s.Method) else self.function(item)
            self.spans[item.name] = (start, self.line)
        return Result("".join(self.parts), main is not None, self.marks, self.spans, self.probes)

    def params(self, params, assignable):
        self.put("(")
        for i, p in enumerate(params):
            self.declare(p.name, p.type, assignable, p.pos)
            self.put((", " if i else "") + f"{p.name}: {p.type}", p.pos)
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
        self.put(f"method {self.item_name(m.name)}", m.pos)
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
        self.put(f"function {f.name}", f.pos)
        self.params(f.params, False)
        self.put(f": {f.result}\n")
        self.clauses(f.clauses, "  ")
        self.want(f.body, f.result, f"関数「{f.name}」の値")
        self.put("{\n  ", f.pos)
        self.expr(f.body)
        self.put("\n}\n\n", f.pos)

    # --- 文 ---
    def block(self, body, indent):
        outer = dict(self.vars)
        for before, stmt in zip([None, *body], body):
            if isinstance(before, s.Return):
                raise LogiError(f"{self.table['return']} のあとの文は、決して動きません", stmt.pos)
            self.put(indent, stmt.pos)
            self.statement(stmt, indent)
        self.vars = outer

    def right_side(self, values, count, pos):
        """:= の右側の型の一覧。右側は、式を同じ数だけ並べるか、手順の呼び出しを1つ書く。"""
        if len(values) == 1 and isinstance(values[0], s.Call):
            item = self.items.get(values[0].name)
            if isinstance(item, s.Method):
                self.args(values[0], item)
                if len(item.results) != count:
                    raise LogiError(f"手順「{item.name}」の結果は {len(item.results)} 個ですが、受け取る名前は {count} 個です", pos)
                return [r.type for r in item.results]
        if len(values) != count:
            raise LogiError(f":= の左は {count} 個ですが、右は {len(values)} 個です", pos)
        return [self.type_of(v) for v in values]

    def statement(self, st, indent):
        inner = indent + "  "
        if isinstance(st, s.Var):
            types = self.right_side(st.values, len(st.params), st.pos)
            for (name, wanted, pos), got in zip(st.params, types):
                if wanted and wanted != got:
                    raise LogiError(f"「{name}」は {self.type_word[wanted]} ですが、値は {self.type_word[got]} です", pos)
                self.declare(name, got, True, pos)
            self.put("var " + ", ".join(f"{n}: {t}" for (n, _, _), t in zip(st.params, types)) + " := ", st.pos)
            self.commas(st.values)
            self.put(";\n", st.pos)
        elif isinstance(st, s.Assign):
            types = self.right_side(st.values, len(st.targets), st.pos)
            for target, got in zip(st.targets, types):
                self.want(target, got, f"「{target.name}」に入れる値の型")
                if not self.vars[target.name][1]:
                    raise LogiError(f"引数「{target.name}」には代入できません", target.pos)
            if len({t.name for t in st.targets}) != len(st.targets):
                raise LogiError("同じ名前に、2つの値を一度に入れています", st.pos)
            self.commas(st.targets)
            self.put(" := ", st.pos)
            self.commas(st.values)
            self.put(";\n", st.pos)
        elif isinstance(st, s.CallStmt):
            item = self.items.get(st.call.name)
            if not isinstance(item, s.Method):
                raise LogiError(f"「{st.call.name}」という手順はありません", st.pos)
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
            self.block(st.body, inner)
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
            self.put("print ", st.pos)
            for i, v in enumerate(st.values):
                if i:
                    self.put(', " ", ')
                if self.type_of(v) == "bool":       # 真偽値は Logi の語で見せる
                    self.put("(if ", v.pos)
                    self.expr(v)
                    self.put(f' then "{self.table["true"]}" else "{self.table["false"]}")', v.pos)
                else:
                    self.expr(v)
            self.put(', "\\n";\n', st.pos)
        else:
            self.put("return;\n", st.pos)


def translate(program, table=None):
    return Translator(program, table or keywords.load()).translate()
