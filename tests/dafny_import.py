"""ほかの人が書いた Dafny のプログラムを、機械的に logilang のソースに直す（測定用。書ける範囲だけ）。

    convert(source)              → 手がかり（不変条件・減る値・assert・補題）を消したもの
    convert(source, hints=True)  → 元の人が書いた手がかりも、書けるものは一緒に直したもの
    convert(source, lengths=True) → 配列の長さは変わらない、という不変条件をくり返しに足したもの
                                    （Dafny の配列では型から分かることなので、Dafny だけの成績を低く見せないため）

直せないものは Unsupported（理由）、結果の条件のある手順がなければ NoTarget。規則は logilang/trial/LOG.md の21巡目。
- 書きかえる配列は「渡した配列」と「結果の配列」の2つにする。old(a[i]) は渡した配列。
- 名前は、出てきた順に、2音節の語を機械的につける。
"""

import itertools
import re
import sys
from collections import Counter
from dataclasses import dataclass, field
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from logilang import keywords, kinds               # noqa: E402
from logilang import syntax as s                   # noqa: E402
from logilang.errors import Pos                    # noqa: E402
from logilang.to_dafny import fitted               # noqa: E402
from logilang.trial import sentence, speech        # noqa: E402
from logilang.unparse import unparse               # noqa: E402

TABLE = keywords.load()
P = Pos(0, 0)
TOKEN = re.compile(r"""
    (?P<space>\s+|//[^\n]*) | (?P<real>\d[\d_]*\.\d+) | (?P<num>0x[0-9a-fA-F_]+|\d[\d_]*) | (?P<char>'(?:[^'\\\n]|\\[^\n]{1,6}?)')
  | (?P<str>@?"(?:[^"\\\n]|\\.)*") | (?P<name>[A-Za-z_][\w'?]*)
  | (?P<op><==>|==>|<==|:=|:\||::|\.\.|=>|==|!=|<=|>=|&&|\|\||!!|\{:|[-+*/%<>!(){},:;|\[\].=`^&@])
""", re.VERBOSE)
HEADS = {"method", "function", "predicate", "lemma", "class", "datatype", "codatatype", "module", "type", "newtype", "const", "trait",
         "iterator", "import", "export", "include", "greatest", "least", "inductive", "copredicate", "colemma", "twostate"}
MODIFIERS = {"ghost", "static", "opaque", "abstract", "compiled", "private", "protected"}
CLAUSES = {"requires", "ensures", "reads", "modifies", "decreases", "invariant"}


class Unsupported(Exception):
    """この言語では書けない。"""


class NoTarget(Exception):
    """結果の条件と本体のある手順がない。"""


@dataclass
class Tok:
    kind: str
    text: str


def tokenize(source):
    source, out, i = strip_comments(source), [], 0
    while i < len(source):
        m = TOKEN.match(source, i)
        if not m:
            raise Unsupported(f"読めない文字 {source[i]}")
        if m.lastgroup != "space":
            out.append(Tok(m.lastgroup, m.group()))
        i = m.end()
    clean, i = [], 0                                    # {:属性 …} は消す
    while i < len(out):
        if out[i].text == "{:":
            depth = 1
            while depth and i + 1 < len(out):
                i += 1
                depth += (out[i].text in ("{", "{:")) - (out[i].text == "}")
        else:
            clean.append(out[i])
        i += 1
    return clean + [Tok("end", "")]


def strip_comments(text):
    """/* */ は入れ子にできる。// の中と、文字列の中の記号は見ない。"""
    out, i, depth = [], 0, 0
    while i < len(text):
        two = text[i:i + 2]
        if not depth and two == "//":
            i = text.find("\n", i) if "\n" in text[i:] else len(text)
        elif two == "/*":
            depth, i = depth + 1, i + 2
        elif depth and two == "*/":
            depth, i = depth - 1, i + 2
            out.append(" ")
        elif depth:
            i += 1
        elif text[i] == '"' and (m := re.compile(r'"(?:[^"\\\n]|\\.)*"').match(text, i)):
            out.append(m.group())
            i = m.end()
        else:
            out.append(text[i])
            i += 1
    return "".join(out)


# --- Dafny だけにある節（あとで logilang の節に直す）---

@dataclass
class In:
    item: object
    where: object
    negated: bool


@dataclass
class Old:
    expr: object


@dataclass
class Quant:
    kind: str
    vars: list             # [(名前, 型か None)]
    range: object          # なければ None
    body: object


@dataclass
class New:
    size: object
    items: list | None = None


@dataclass
class Ref:                  # a != null、fresh(a)、a != b（配列どうし）
    what: str
    args: list


@dataclass
class Members:              # {a, b, c}（中身を並べた集合）
    items: list


@dataclass
class Those:                # set i | lo <= i < hi && P(i)
    vars: list
    range: object


@dataclass
class For:
    name: str
    low: object
    high: object
    down: bool
    clauses: list
    body: list


@dataclass
class Decl:
    kind: str
    name: str
    params: list = field(default_factory=list)
    results: list = field(default_factory=list)
    clauses: list = field(default_factory=list)
    body: object = None
    problem: str = None
    generic: list = field(default_factory=list)
    lost: bool = False


class Reader:
    def __init__(self, tokens):
        self.t, self.i, self.aliases, self.consts, self.generic = tokens, 0, {}, {}, []
        # 自分で作る型。型の中では「@D0<…>」と書く（nat や array を含む名前だと、型の書きかえで壊れるため）
        self.kinds = {b.text: f"D{n}" for n, (a, b) in enumerate(zip(tokens, tokens[1:])) if a.text == "datatype" and b.kind == "name"}
        self.datas, self.forms = {}, {}                  # D0 → (名前, 総称, [(形, [(部分, 型)])])、形の名前 → D0
        self.shapes = {n: k for k, names in self.outline().items() for n in names}       # 宣言より前で使ってもよい

    def outline(self):
        """型ごとの、形の名前だけ。"""
        out = {}
        for i, x in enumerate(self.t):
            if x.text != "datatype" or self.t[i + 1].text not in self.kinds:
                continue
            j, depth, mine = i + 2, 0, []
            while self.t[j].kind != "end" and not (depth == 0 and self.t[j].kind == "name" and self.t[j].text in HEADS | MODIFIERS):
                depth += (self.t[j].text in ("(", "<")) - (self.t[j].text in (")", ">"))
                if self.t[j].text in ("=", "|") and not depth and self.t[j + 1].kind == "name":
                    mine.append(self.t[j + 1].text)
                j += 1
            out[self.kinds[self.t[i + 1].text]] = mine
        return out

    def datatype(self):
        name = self.name()
        self.generic = []
        if self.take("<"):
            while not self.take(">"):
                word = self.next()
                if word.kind == "name":
                    self.generic.append(word.text)
                elif word.text not in (",", "+", "-", "!", "*"):
                    if word.text != "(":
                        raise Unsupported("読めない形（型の宣言）")
                    while not self.take(")"):
                        self.next()
        generic = self.generic
        self.expect("=")
        self.take("|")
        forms = [self.form()]
        while self.take("|"):
            forms.append(self.form())
        self.take(";")
        if self.at("{"):
            raise Unsupported("データ型の中の手順")
        me = self.kinds[name]
        if any("nat" in t for _, parts in forms for _, t in parts):
            raise Unsupported("データ型の中の nat")
        self.datas[me] = name, generic, forms
        return Decl("datatype", name)

    def form(self):
        while self.at(*MODIFIERS):
            self.next()
        name, parts = self.name(), []
        if self.take("("):
            while not self.take(")"):
                while self.at("ghost"):
                    self.next()
                label = None
                if self.t[self.i + 1].text == ":":
                    label = self.name()
                    self.next()
                parts.append((label or f"{name} {len(parts)}", self.type().replace("array", "seq")))
                self.take(",")
        if self.shapes.get(name) is None or list(n for names in self.outline().values() for n in names).count(name) > 1:
            raise Unsupported("同じ名前の形が、2つの型にある")
        return name, parts

    # --- 場合分け（match）は、「その形か」と「中の部分」で書いた もし に直す ---
    def pattern(self):
        """("any",)、("name", 名前)、("value", 式)、("form", 形, [中の模様])、("tuple", [中の模様])"""
        if self.tok.kind == "name" and self.tok.text not in ("true", "false"):
            name = self.name()
            while self.take("."):
                name = self.name()
            if self.at("("):
                self.next()
                inner = [] if self.at(")") else self.comma(self.pattern)
                self.expect(")")
                return "form", name, inner
            if self.take(":"):
                self.type()
            return ("form", name, []) if name in self.shapes else ("any",) if name == "_" else ("name", name)
        if self.take("("):
            inner = self.comma(self.pattern)
            self.expect(")")
            return ("tuple", inner) if len(inner) > 1 else inner[0]
        return "value", self.unary()

    def fits(self, pattern, value):
        """(当てはまる条件の一覧, 名前 → 式)。value は、式か、式の組（一覧）。"""
        how = pattern[0]
        if how == "any":
            return [], {}
        if how == "name":
            if isinstance(value, list):
                raise Unsupported("組か名前のない関数")
            return [], {pattern[1]: value}
        if how == "value":
            return [s.Compare([value, pattern[1]], [("==", P)], P)], {}
        if how == "tuple":
            if not isinstance(value, list) or len(value) != len(pattern[1]):
                raise Unsupported("組か名前のない関数")
            pairs = list(zip(pattern[1], value))
            tests, by = [], {}
        else:
            name, inner = pattern[1:]
            data = next((d for d in self.datas.values() for n, _ in d[2] if n == name), None)
            if data is None:
                raise Unsupported("データ型")
            parts = next(p for n, p in data[2] if n == name)
            if len(parts) != len(inner):
                raise Unsupported("読めない形（match の形）")
            tests, by = ([s.Is(value, name, P)] if len(data[2]) > 1 else []), {}
            pairs = [(x, s.Part(value, n, P)) for x, (n, _) in zip(inner, parts)]
        for x, v in pairs:
            more, names = self.fits(x, v)
            tests, by = tests + more, by | names
        return tests, by

    def subject(self):
        """match のすぐあと。組なら、式の一覧。"""
        start = self.i
        if self.take("("):
            values = self.comma(self.expr)
            if len(values) > 1 and self.take(")"):
                return values
            self.i = start
        return self.expr()

    def cases(self, body):
        """[(条件の一覧, 名前 → 式, 中身)]。"""
        value, out = self.subject(), []
        braces = bool(self.take("{"))
        while self.take("case"):
            ways = [self.pattern()]
            while self.take("|"):
                ways.append(self.pattern())
            self.expect("=>")
            inside = body()
            out += [(*self.fits(w, value), inside) for w in ways]
        if braces:
            self.expect("}")
        if not out:
            raise Unsupported("読めない形（match）")
        return out

    @property
    def tok(self):
        return self.t[self.i]

    def next(self):
        self.i += 1
        return self.t[self.i - 1]

    def at(self, *texts):
        return self.tok.text in texts and self.tok.kind not in ("str", "char")

    def take(self, *texts):
        return self.next() if self.at(*texts) else None

    def expect(self, text):
        if not self.at(text):
            raise Unsupported(f"読めない形（{text} のところに {self.tok.text or '終わり'}）")
        return self.next()

    def name(self):
        if self.tok.kind != "name":
            raise Unsupported(f"読めない形（名前のところに {self.tok.text or '終わり'}）")
        return self.next().text

    def comma(self, item):
        out = [item()]
        while self.take(","):
            out.append(item())
        return out

    # --- 宣言 ---
    def file(self, end="end"):
        out = []
        while self.tok.kind != "end" and not (end == "}" and self.at("}")):
            start = self.i
            try:
                if self.at("module") or self.at("class") and end == "end":
                    out += self.wrapper()
                    continue
                if self.at("import", "export", "include") and self.t[self.i + 1].kind in ("name", "str"):
                    self.next(), self.next()
                    continue
                out.append(self.declaration())
            except Unsupported as e:
                out.append(self.skipped(start, str(e)))
        return out

    def wrapper(self):
        """module の中と、値を持たない class の中は、外に書いてあるのと同じに読む。"""
        kind = self.next().text
        what = {"module": "モジュール", "class": "クラス"}[kind]
        self.name()
        if not self.take("{"):
            raise Unsupported(what)
        inside, depth, i = [], 1, self.i
        while depth and self.t[i].kind != "end":
            depth += (self.t[i].text in ("{", "{:")) - (self.t[i].text == "}")
            if depth == 1:
                inside.append(self.t[i].text)
            i += 1
        if kind == "class" and {"var", "const", "constructor", "this", "extends"} & {x.text for x in self.t[self.i:i] if x.kind == "name" and x.text != "var"} | {"var"} & set(inside):
            raise Unsupported(what)
        out = self.file("}")
        self.expect("}")
        return out

    def skipped(self, start, problem):
        """読めなかった宣言。次の宣言まで飛ばす。"""
        self.i = start
        while self.at(*MODIFIERS):
            self.next()
        if self.at("}"):                             # module の外の、余った括弧
            self.next()
            return Decl("}", "")
        kind, name, depth = self.next().text, "", 0
        while self.at("method"):
            self.next()
        if self.tok.kind == "name":
            name = self.tok.text
        while self.tok.kind != "end":
            if depth <= 0 and (self.at(*HEADS, *MODIFIERS) and not self.at("type") or self.at("}") and depth == 0):
                break
            depth += (self.at("{", "(", "[")) - (self.at("}", ")", "]"))
            self.next()
        return Decl(kind, name, problem=problem)

    def declaration(self):
        while self.at(*MODIFIERS):
            self.next()
        kind = self.name()
        if kind == "type" and self.t[self.i + 1].text == "=" and self.t[self.i + 3].text != ":":          # 型の別名
            name = self.name()
            self.next()
            self.aliases[name] = self.type()
            return Decl("type", name)
        if kind == "const":
            name = self.name()
            if self.take(":"):
                self.type_or_set()
            self.expect(":=")
            self.consts[name] = self.expr()
            self.take(";")
            return Decl("const", name)
        if kind == "datatype":
            return self.datatype()
        if kind not in ("method", "function", "predicate", "lemma"):
            what = {"class": "クラス", "datatype": "データ型", "codatatype": "データ型", "module": "モジュール", "trait": "クラス"}
            raise Unsupported(what.get(kind, f"{kind} の宣言"))
        self.take("method")                          # function method（古い書き方）
        d = Decl(kind, self.name())
        if self.take("<"):
            d.generic = []
            while not self.take(">"):
                word = self.next()
                if word.kind == "name":
                    d.generic.append(word.text)
                if self.take("("):
                    while not self.take(")"):
                        self.next()
        self.generic = d.generic
        d.params = self.params()
        if kind in ("method", "lemma"):
            if self.take("returns"):
                d.results = self.params()
        elif self.take(":"):
            if self.at("("):
                self.next()
                d.results = [(self.name(), self.typed())]
                self.expect(")")
            else:
                d.results = [(None, self.type())]
        else:
            d.results = [(None, "bool")]
        d.clauses = self.clauses()
        if self.take("{"):
            if kind == "method":
                d.body = self.statements()
            elif kind == "lemma":                        # 証明の中身。読めなければ、手がかりを1つ失ったことにする
                start = self.i
                try:
                    d.body = self.statements()
                except Unsupported:
                    self.i, d.body, d.lost = start - 1, [], True
                    self.braces()
            else:
                d.body = self.expr()
                self.expect("}")
                if self.take("by"):
                    raise Unsupported("by method")
        return d

    def typed(self):
        self.expect(":")
        return self.type()

    def params(self):
        self.expect("(")
        out = []
        if not self.at(")"):
            out = self.comma(self.param)
        self.expect(")")
        return out

    def param(self):
        while self.at("ghost", "nameonly", "older"):
            self.next()
        return self.name(), self.typed()

    def type(self):
        name = self.name()
        if name in self.aliases:
            return self.aliases[name]
        if name in self.generic:
            if self.at("->", "~", "-"):
                raise Unsupported("関数の型")
            return name
        if name == "string":
            return "seq<char>"
        if name in ("int", "bool", "nat", "char", "real"):
            if self.at("->", "~", "-"):
                raise Unsupported("関数の型")
            return name
        if name in ("seq", "array", "array?"):
            if not self.take("<"):                       # 中身の型を書いていない配列は、どの型でもよい
                if "Any" not in self.generic:
                    self.generic.append("Any")
                return f"{name.rstrip('?')}<Any>"
            inner = self.type()
            self.expect(">")
            if inner.startswith("array"):
                raise Unsupported("配列の配列")
            return f"{name.rstrip('?')}<{inner}>"
        if name in self.kinds:
            inner = []
            if self.take("<"):
                inner = self.comma(self.type)
                self.expect(">")
            missing = len(self.datas.get(self.kinds[name], ("", [], []))[1]) - len(inner)       # 省いた型は、その関数の「どの型でもよい」を順に当てる
            if missing > 0 and not inner:
                self.generic += ["Any"][len(self.generic):missing] if len(self.generic) < missing else []
                inner = self.generic[:missing]
            if any("nat" in t for t in inner):
                raise Unsupported("データ型の中の nat")
            if self.at("->", "~"):
                raise Unsupported("関数の型")
            return f"@{self.kinds[name]}" + (f"<{', '.join(inner)}>" if inner else "")
        known = {"set": "集合", "iset": "集合", "map": "写像", "imap": "写像",
                 "multiset": "多重集合の値", "object": "クラス"}
        raise Unsupported(known.get(name) or ("2次元の配列" if re.fullmatch(r"array\d\??", name) else "ビット列" if re.fullmatch(r"bv\d+", name)
                                             else "自分で作った型か総称型"))

    def type_or_set(self):
        """定数の型。集合でもよい（{…} の中身を並べたものだけを使う）。"""
        if self.at("set"):
            self.next(), self.expect("<")
            self.type()
            return self.expect(">")
        return self.type()

    def clauses(self):
        out = []
        while self.at(*CLAUSES):
            kind = self.next().text
            if kind in ("reads", "modifies"):
                start = self.i
                try:
                    exprs = self.comma(self.frame)
                except Unsupported:
                    if kind == "modifies":
                        raise
                    self.i = start                                         # reads は使わないので、読めなくてもよい
                    while not self.at("{", *CLAUSES, *HEADS) and self.tok.kind != "end":
                        self.next()
                    exprs = []
                out.append((kind, exprs))
            elif kind == "decreases":
                start = self.i
                try:
                    out.append((kind, self.comma(self.expr)))
                except Unsupported:                                        # 手がかりなので、読めなければ飛ばす
                    self.i = start
                    while not self.at("{", *CLAUSES, *HEADS) and self.tok.kind != "end":
                        self.next()
            else:
                if self.tok.kind == "name" and self.t[self.i + 1].text == ":":      # 条件の名前
                    self.next(), self.next()
                out.append((kind, self.expr()))
            self.take(";")
        return out

    def frame(self):
        if self.take("*"):
            raise Unsupported("modifies *")
        return self.expr()

    # --- 文 ---
    def statements(self):
        out = []
        while not self.take("}"):
            if self.tok.kind == "end":
                raise Unsupported("読めない形（括弧が閉じない）")
            out += self.statement()
        return out

    def braces(self):
        """中を見ずに、括弧の終わりまで飛ばす。"""
        self.expect("{")
        depth = 1
        while depth:
            if self.tok.kind == "end":
                raise Unsupported("読めない形（括弧が閉じない）")
            depth += self.at("{") - self.at("}")
            self.next()

    def statement(self):
        if self.take(";"):
            return []
        if self.take("{"):
            return [("block", self.statements())]
        if self.take("ghost"):
            if not self.at("var"):
                raise Unsupported("ghost の文")
        if self.take("var"):
            names = self.comma(lambda: (self.name(), self.typed() if self.at(":") else None))
            values = []
            if self.take(":="):
                values = self.comma(self.value)
            elif self.at(":|"):
                raise Unsupported("条件に合う値を選ぶ :|")
            self.expect(";")
            return [("var", names, values)]
        if self.take("if"):
            return [self.if_()]
        if self.take("while"):
            if self.at("{", "*", "invariant", "decreases"):
                raise Unsupported("条件が決まっていない分かれ道")
            cond = self.expr()
            clauses = self.clauses()
            self.expect("{")
            return [("while", cond, clauses, self.statements())]
        if self.take("for"):
            name = self.name()
            if self.at(":"):
                self.typed()
            self.expect(":=")
            low = self.expr()
            down = self.tok.text == "downto"
            if not self.take("to", "downto") or self.at("*"):
                raise Unsupported("終わりのない for")
            high, clauses = self.expr(), self.clauses()
            self.expect("{")
            return [For(name, low, high, down, clauses, self.statements())]
        if self.take("return"):
            values = [] if self.at(";") else self.comma(self.value)
            self.expect(";")
            return [("return", values)]
        if self.at("assert"):
            self.next()
            start = self.i
            if self.tok.kind == "name" and self.t[self.i + 1].text == ":":
                self.next(), self.next()
            try:
                e = self.expr()
                if self.take("by"):
                    self.braces()
                else:
                    self.expect(";")
                return [("assert", e)]
            except Unsupported:                                # 手がかりなので、読めなければ飛ばす
                self.i, depth = start, 0
                while depth or not self.at(";"):
                    if self.tok.kind == "end":
                        raise
                    if self.at("by") and not depth:
                        self.next()
                        self.braces()
                        return []
                    depth += (self.at("{", "(", "[")) - (self.at("}", ")", "]"))
                    self.next()
                self.next()
                return []
        if self.take("calc"):
            while not self.at("{"):
                self.next()
            self.braces()
            return []
        if self.at("reveal", "print"):
            while not self.take(";"):
                self.next()
            return []
        if self.take("forall"):                                # 証明のための forall だけ飛ばす。配列への一斉の代入は書けない
            depth, proof = 0, False
            while depth or not self.at("{"):
                if self.tok.kind == "end":
                    raise Unsupported("読めない形")
                proof = proof or self.at("ensures")
                depth += (self.at("(", "[")) - (self.at(")", "]"))
                self.next()
            if not proof:
                raise Unsupported("forall の一斉の代入")
            self.braces()
            return []
        if self.at("match"):
            self.next()

            def inside():
                out = []
                while not self.at("case", "}"):
                    out += self.statement()
                return out
            found = None
            for tests, by, body in reversed(self.cases(inside)):
                body = [("var", [(n, None)], [v]) for n, v in by.items() if used(n, body)] + body
                found = body if found is None else [("if", conj_of(tests), body, found)] if tests else body
            return [("block", found)]
        if self.at("break"):
            self.next()
            if not self.take(";"):
                raise Unsupported("外側のくり返しまで抜ける break")
            return [("break",)]
        for word, why in (("continue", "continue"), ("label", "break"), ("assume", "assume"),
                          ("expect", "expect"), ("modify", "modify"), ("yield", "iterator")):
            if self.at(word):
                raise Unsupported(why)
        first = self.postfix()
        if isinstance(first, s.Call) and self.take(";"):
            return [("call", first)]
        targets = [first]
        while self.take(","):
            targets.append(self.postfix())
        if self.at(":|"):
            raise Unsupported("条件に合う値を選ぶ :|")
        self.expect(":=")
        values = self.comma(self.value)
        self.expect(";")
        return [("assign", targets, values)]

    def if_(self):
        if self.at("{", "*", "case"):
            raise Unsupported("条件が決まっていない分かれ道")
        cond = self.expr()
        if self.at(":|"):
            raise Unsupported("条件に合う値を選ぶ :|")
        self.expect("{")
        then, other = self.statements(), None
        if self.take("else"):
            if self.take("if"):
                other = [self.if_()]
            else:
                self.expect("{")
                other = self.statements()
        return ("if", cond, then, other)

    def value(self):
        if self.at("*"):
            raise Unsupported("決まっていない値 *")
        if self.take("new"):
            if self.at("["):
                raise Unsupported("new [..]")
            if self.tok.text not in ("int", "nat", "bool", "char", "string", "real", "seq") and self.tok.text not in self.aliases:
                raise Unsupported("クラス")
            name = self.type()
            self.expect("[")
            size = None if self.at("]") else self.expr()
            if self.at(","):
                raise Unsupported("2次元の配列")
            self.expect("]")
            if self.at("("):
                raise Unsupported("名前のない関数")
            if self.at("["):
                items = self.atom()
                return items
            if size is None:
                raise Unsupported("読めない形（new）")
            return New(size, name)
        return self.expr()

    # --- 式 ---
    def expr(self):
        left = self.implies()
        while self.take("<==>"):
            left = s.Compare([left, self.implies()], [("==", P)], P)
        return left

    def implies(self):
        left = self.logic()
        if self.take("==>"):
            return s.Binary("==>", left, self.implies(), P)
        while self.take("<=="):
            left = s.Binary("==>", self.logic(), left, P)
        return left

    def logic(self):
        self.take("&&", "||")
        left, first = self.relation(), None
        while self.at("&&", "||"):
            op = self.next().text
            if first not in (None, op):
                raise Unsupported("&& と || の混ざった式")
            first = op
            left = s.Binary(op, left, self.relation(), P)
        return left

    def relation(self):
        parts, ops = [self.sum()], []
        while True:
            if self.at("==", "!=", "<", "<=", ">", ">="):
                ops.append(self.next().text)
            elif self.at("in"):
                ops.append(self.next().text)
            elif self.at("!") and self.t[self.i + 1].text == "in":
                self.next(), self.next()
                ops.append("!in")
            elif self.at("!!"):
                raise Unsupported("集合")
            else:
                break
            parts.append(self.sum())
        if not ops:
            return parts[0]
        pairs = []
        for op, a, b in zip(ops, parts, parts[1:]):
            if op in ("in", "!in"):
                pairs.append(In(a, b, op == "!in"))
            elif any(isinstance(x, s.Name) and x.name == "null" for x in (a, b)):
                pairs.append(Ref("null" if op == "==" else "notnull", [a, b]))
            elif pairs and isinstance(pairs[-1], s.Compare):
                pairs[-1] = s.Compare([*pairs[-1].operands, b], [*pairs[-1].ops, (op, P)], P)
            else:
                pairs.append(s.Compare([a, b], [(op, P)], P))
        return join(pairs)

    def sum(self):
        left = self.product()
        while self.at("+", "-"):
            op, right = self.next().text, self.product()
            if op == "+" and isinstance(left, s.Contents) and isinstance(right, s.Contents):          # 内容の和は、つないだ配列の内容
                left = s.Contents(s.Binary("+", values_of(left.array), values_of(right.array), P), P)
            else:
                left = s.Binary(op, left, right, P)
        return left

    def product(self):
        left = self.unary()
        while self.at("*", "/", "%"):
            left = s.Binary(self.next().text, left, self.unary(), P)
        return left

    def unary(self):
        if self.at("-", "!"):
            return s.Unary(self.next().text, self.unary(), P)
        e = self.postfix()
        while self.at("as", "is"):
            if self.next().text == "is":
                raise Unsupported("型の変換")
            to = self.type()
            if to not in ("int", "nat", "char", "real"):
                raise Unsupported("型の変換")
            e = s.Convert(to.replace("nat", "int"), e, P)
        return e

    def postfix(self):
        e = self.atom()
        while True:
            if self.take("["):
                low = None if self.at("..") else self.expr()
                if self.take(".."):
                    e = s.Slice(e, low, None if self.at("]") else self.expr(), P)
                elif self.take(":="):
                    e = s.Update(e, low, self.expr(), P)
                elif self.at(","):
                    raise Unsupported("2次元の配列")
                else:
                    e = s.Index(e, low, P)
                self.expect("]")
            elif self.take("."):
                if self.tok.kind == "name" and self.tok.text == "Length":
                    self.next()
                    e = s.Length(e, P)
                elif self.tok.kind == "name" and self.tok.text == "Floor":
                    self.next()
                    e = s.Convert("int", e, P)
                else:
                    if self.tok.kind != "name" or not self.kinds:
                        raise Unsupported("クラスかデータ型の中身")
                    word = self.next().text
                    if isinstance(e, s.Name) and e.name in self.kinds and word in self.shapes:
                        e = s.Make(word, self.arguments() if self.at("(") else [], P)
                    elif word.endswith("?") and word[:-1] in self.shapes:
                        e = s.Is(e, word[:-1], P)
                    else:
                        e = s.Part(e, word, P)
            elif self.at("<") and isinstance(e, s.Name) and self.t[self.i + 1].kind == "name" and self.t[self.i + 2].text == ">" and self.t[self.i + 3].text == "(" \
                    and self.t[self.i + 1].text in ("int", "nat", "bool", "char", "real", "string", *self.generic):       # f<int>(…)。型は、引数から決まる
                self.i += 3
            elif self.at("(") and isinstance(e, s.Name):
                e = s.Call(e.name, self.arguments(), P)
            elif self.at("(") and isinstance(e, s.Make) and not e.args:
                e = s.Make(e.form, self.arguments(), P)
            elif self.at("`", "@"):
                raise Unsupported("ヒープの細かい指定")
            else:
                return e

    def arguments(self):
        self.expect("(")
        args = [] if self.at(")") else self.comma(self.expr)
        self.expect(")")
        return args

    def atom(self):
        t = self.next()
        if t.kind == "num":
            return s.Num(str(int(t.text.replace("_", ""), 0)), P)
        if t.kind == "real":
            return s.Real(t.text.replace("_", ""), P)
        if t.kind == "char":
            return s.Char(unescaped(t.text[1:-1]), P)
        if t.kind == "str":
            return s.Text(t.text[2:-1].replace('""', '"') if t.text[0] == "@" else unescaped(t.text[1:-1]), P)
        if t.text == "(":
            e = self.expr()
            if self.at(",", ":"):
                raise Unsupported("組か名前のない関数")
            self.expect(")")
            if self.at("=>"):
                raise Unsupported("名前のない関数")
            return e
        if t.text == "[":
            items = [] if self.at("]") else self.comma(self.expr)
            self.expect("]")
            return s.Array(items, P)
        if t.text == "|":
            e = self.expr()
            self.expect("|")
            return s.Length(e, P)
        if t.text == "{":
            items = [] if self.at("}") else self.comma(self.expr)
            self.expect("}")
            return Members(items)
        if t.text == "set" and self.tok.kind == "name":
            names = self.comma(lambda: (self.name(), self.typed() if self.at(":") else None))
            self.expect("|")
            limit = self.expr()
            if self.take("::") and not (len(names) == 1 and self.expr() == s.Name(names[0][0], P)):
                raise Unsupported("集合")
            return Those(names, limit)
        if t.kind != "name":
            raise Unsupported(f"読めない形（式のところに {t.text or '終わり'}）")
        if t.text in ("true", "false"):
            return s.Bool(t.text == "true", P)
        if t.text == "if":
            cond = self.expr()
            self.expect("then")
            then = self.expr()
            self.expect("else")
            return s.IfExpr(cond, then, self.expr(), P)
        if t.text in ("forall", "exists"):
            names = self.comma(lambda: (self.name(), self.typed() if self.at(":") else None))
            limit = self.expr() if self.take("|") else None
            if self.at("<"):
                raise Unsupported("範囲が別の形の「すべての」")
            self.expect("::")
            return Quant(t.text, names, limit, self.expr())
        if t.text == "var":
            name = self.name()
            if self.at(":"):
                self.typed()
            if not self.take(":="):
                raise Unsupported("式の中の var の別の形")
            value = self.expr()
            self.expect(";")
            return replace(self.expr(), {name: value})
        if t.text in ("old", "fresh"):
            self.expect("(")
            args = self.comma(self.expr)
            self.expect(")")
            return Old(args[0]) if t.text == "old" else Ref("fresh", args)
        if t.text == "multiset":
            if self.at("{"):
                raise Unsupported("多重集合の値")
            self.expect("(")
            e = self.expr()
            self.expect(")")
            return s.Contents(e, P)
        if t.text in ("set", "iset", "map", "imap"):
            raise Unsupported("集合" if "set" in t.text else "写像")
        if t.text == "match":
            def inside():
                e = self.expr()
                self.take(";") if self.at(";") and self.t[self.i + 1].text in ("case", "}") else None
                return e
            found = None
            for tests, by, e in reversed(self.cases(inside)):
                e = replace(e, by)
                found = e if found is None or not tests else s.IfExpr(conj_of(tests), e, found, P)
            return found
        if t.text in ("this", "unchanged", "allocated"):
            raise Unsupported("クラス")
        if t.text in ("assert", "calc", "reveal", "assume"):
            raise Unsupported("式の中の証明")
        if self.at("=>"):
            raise Unsupported("名前のない関数")
        return s.Make(t.text, [], P) if t.text in self.shapes else s.Name(t.text, P)


def conj_of(tests):
    out = tests[0]
    for x in tests[1:]:
        out = s.Binary("&&", out, x, P)
    return out


def used(name, body):
    """文の一覧のどこかに、その名前が出てくるか。"""
    if isinstance(body, s.Name):
        return body.name == name
    parts = body if isinstance(body, (list, tuple)) else [getattr(body, f) for f in getattr(body, "__dataclass_fields__", ())]
    return any(used(name, x) for x in parts)


def unescaped(text):
    def one(m):
        x = m.group(1)
        if x[0] in "uU":
            return chr(int(x[1:].strip("{}"), 16))
        return {"n": "\n", "t": "\t", "\\": "\\", "'": "'", '"': '"'}.get(x) or unsupported("書けない文字")
    return re.sub(r"\\(u[0-9a-fA-F]{4}|U\{[0-9a-fA-F_]+\}|.)", one, text)


def unsupported(why):
    raise Unsupported(why)


def join(parts, op="&&"):
    out = parts[0]
    for x in parts[1:]:
        out = s.Binary(op, out, x, P)
    return out


def conjuncts(e):
    if isinstance(e, s.Binary) and e.op == "&&":
        return conjuncts(e.left) + conjuncts(e.right)
    if isinstance(e, s.Compare) and len(e.ops) > 1:
        return [s.Compare([a, b], [op], P) for op, a, b in zip(e.ops, e.operands, e.operands[1:])]
    return [e]


def walk(node, f):
    """子を f で直した、同じ形の節。"""
    if isinstance(node, list):
        return [f(x) for x in node]
    if isinstance(node, tuple):
        return tuple(f(x) if hasattr(x, "__dataclass_fields__") else x for x in node)
    if hasattr(node, "__dataclass_fields__") and not isinstance(node, Pos):
        kept = {k: getattr(node, k) for k in node.__dataclass_fields__}
        return type(node)(**{k: walk(v, f) if isinstance(v, list) and k not in ("ops", "vars") else f(v) if hasattr(v, "__dataclass_fields__") and k != "pos" else v
                             for k, v in kept.items()})
    return node


def replace(e, by):
    if isinstance(e, s.Name):
        return by.get(e.name, e)
    if isinstance(e, Quant):
        mine = {n for n, _ in e.vars}
        by = {k: v for k, v in by.items() if k not in mine}
        if mine & {n for k, v in by.items() if k in names(e) for n in names(v)}:
            raise Unsupported("範囲の変数と同じ名前")
    return walk(e, lambda x: replace(x, by))


def names(e):
    """式に出てくる名前（呼ぶ関数の名前は除く）。"""
    found = set()

    def go(x):
        if isinstance(x, s.Name):
            found.add(x.name)
        return walk(x, go) if hasattr(x, "__dataclass_fields__") else x
    go(e)
    return found


def every(node):
    """式の節の全部。"""
    out = [node]
    for x in node if isinstance(node, (list, tuple)) else [getattr(node, f) for f in getattr(node, "__dataclass_fields__", ()) if f != "pos"]:
        if isinstance(x, (list, tuple)) or hasattr(x, "__dataclass_fields__"):
            out += every(x)
    return out


def calls(node):
    found = set()

    def go(x):
        if isinstance(x, s.Call):
            found.add(x.name)
        if isinstance(x, (list, tuple)):
            for y in x:
                go(y)
        elif hasattr(x, "__dataclass_fields__"):
            for k in x.__dataclass_fields__:
                go(getattr(x, k))
    go(node)
    return found


def plus(e, n):
    if isinstance(e, s.Num) and int(e.value) + n >= 0:
        return s.Num(str(int(e.value) + n), P)
    return e if n == 0 else s.Binary("+" if n > 0 else "-", e, s.Num(str(abs(n)), P), P)


def bounds(v, e):
    """比べる式1つ → v の範囲（[("low" か "high", 値)]。low は含み、high は含まない）。v の範囲の形でなければ空。"""
    if not (isinstance(e, s.Compare) and len(e.ops) == 1 and e.ops[0][0] in ("<", "<=", ">", ">=")):
        return []
    a, b = e.operands
    op = e.ops[0][0]
    if op in (">", ">="):
        a, b, op = b, a, {">": "<", ">=": "<="}[op]
    out = []
    for side, x, y in (("high", a, b), ("low", b, a)):
        shift = lambda z: z                              # noqa: E731
        if isinstance(x, s.Binary) and x.op in "+-" and isinstance(x.left, s.Name) and x.left.name == v and v not in names(x.right):      # v + k < y
            flip, k = {"+": "-", "-": "+"}[x.op], x.right
            shift = lambda z, flip=flip, k=k: s.Binary(flip, z, k, P)      # noqa: E731
            x = x.left
        if isinstance(x, s.Name) and x.name == v and v not in names(y):
            y = shift(y)
            out.append((side, plus(y, 1 if (side == "high") == (op == "<=") else 0)))
    return out


class Method:
    """手順・関数を1つ直す。"""

    def __init__(self, file, decl):
        self.file, self.d = file, decl
        self.old, self.new, self.types = {}, {}, {}          # 元の名前 → いまの名前（old の中、外）
        self.array = set()                                  # 配列（参照）の、いまの名前
        self.sets = {}                                      # 集合を入れた変数（大きさを数えるときだけ使う）
        self.lines = []

    def fresh(self, name, type_):
        new = self.file.word()
        self.types[new] = type_.replace("array", "seq").replace("nat", "int")
        if type_.startswith("array"):
            self.array.add(new)
        return new

    # --- 式 ---
    def e(self, x, env=None, contract=False):
        """Dafny の式 → logilang の式。env: 元の名前 → いまの名前。"""
        env = self.new if env is None else env
        go = lambda y: self.e(y, env, contract)               # noqa: E731
        if isinstance(x, s.Name):
            if x.name not in env and x.name in self.file.consts:
                return self.e(self.file.consts[x.name], {}, contract)
            if x.name not in env:
                raise Unsupported("定数かクラスの中身" if x.name not in ("null",) else "null")
            return s.Name(env[x.name], P)
        if isinstance(x, Old):
            return self.e(x.expr, {**env, **self.old}, contract)
        if isinstance(x, Ref):
            if x.what == "null":
                return s.Bool(False, P)
            return s.Bool(True, P)
        if isinstance(x, s.Call):
            if x.name not in self.file.functions:
                raise Unsupported("式の中の、手順か、読めない関数")
            return s.Call(self.file.functions[x.name], [go(a) for a in x.args], P)
        if isinstance(x, s.Compare):
            sides = [go(a) for a in x.operands]
            if any(isinstance(a, s.Name) and a.name in self.array for a in sides):                # 配列（参照）どうしを比べている
                if contract == "requires" and len(sides) == 2 and x.ops[0][0] == "!=":
                    return s.Bool(True, P)
                raise Unsupported("同じ配列かどうかの比較")
            if any(isinstance(a, s.Contents) for a in sides) and any(op not in ("==", "!=") for op, _ in x.ops):
                raise Unsupported("多重集合の値")
            if len(x.ops) == 1 and x.ops[0][0] in ("<", "<=") and (self.guess(None, sides[0]) or "").startswith("seq"):       # 列の <= は「初めの部分」
                a, b = map(bare, sides)
                size = s.Length(a, P)
                return simple("&&", s.Compare([size, s.Length(b, P)], x.ops, P), s.Compare([a, s.Slice(b, None, size, P)], [("==", P)], P))
            up, down = {"<", "<=", "=="}, {">", ">=", "=="}
            kinds = {op for op, _ in x.ops}
            if len(x.ops) > 1 and not (kinds <= up or kinds <= down):
                raise Unsupported("向きの混ざった比較")
            return s.Compare(sides, x.ops, P)
        if isinstance(x, In):
            return self.member(x, env, contract)
        if isinstance(x, Quant):
            return self.quant(x, env, contract)
        if isinstance(x, s.Slice) and x.low is None and x.high is None:
            return self.values(x.array, env, contract)
        if isinstance(x, New):
            raise Unsupported("読めない形（new）")
        if isinstance(x, (s.Num, s.Bool, s.Real, s.Char, s.Text)):
            return x
        if isinstance(x, (Members, Those)):
            raise Unsupported("集合")
        if isinstance(x, s.Length) and isinstance(x.array, (Those, s.Name)):
            those = x.array if isinstance(x.array, Those) else self.sets.get(x.array.name)
            if those is not None:
                return self.count(those, env, contract)
        if isinstance(x, s.Convert):
            inner = go(x.value)
            return inner if self.guess(None, inner) == x.type else s.Convert(x.type, inner, P)
        if isinstance(x, s.Binary) and x.op in "+-":
            a, b = go(x.left), go(x.right)
            if "char" in (self.guess(None, a), self.guess(None, b)):                           # 文字どうしの足し算は、番号の足し算
                return s.Convert("char", s.Binary(x.op, s.Convert("int", a, P), s.Convert("int", b, P), P), P)
            return s.Binary(x.op, a, b, P)
        if isinstance(x, s.Binary) and x.op in ("&&", "||", "==>"):
            return simple(x.op, go(x.left), go(x.right))
        if isinstance(x, s.Unary) and x.op == "!":
            inner = go(x.operand)
            return s.Bool(not inner.value, P) if isinstance(inner, s.Bool) else s.Unary("!", inner, P)
        if isinstance(x, s.Contents):
            return s.Contents(go(x.array), P)
        if isinstance(x, (s.Make, s.Is)):
            self.file.data(self.file.reader.shapes[x.form])
            word = self.file.word_for(f"{x.form} form")
            return s.Make(word, [go(a) for a in x.args], P) if isinstance(x, s.Make) else s.Is(go(x.value), word, P)
        if isinstance(x, s.Part):
            if not any(n == x.name for _, _, forms in self.file.datas.values() for _, parts in forms for n, _ in parts):
                raise Unsupported("クラスかデータ型の中身")
            return s.Part(go(x.value), self.file.part(x.name), P)
        return walk(x, go)

    def values(self, x, env, contract):
        """a[..] は、a の値そのもの。"""
        out = self.e(x, env, contract)
        return s.Slice(out, None, None, P) if isinstance(out, s.Name) and out.name in self.array else out

    def count(self, those, env, contract):
        """|set i | lo <= i < hi && P(i)| → 数える関数の呼び出し。"""
        if len(those.vars) != 1 or those.vars[0][1] not in (None, "int", "nat"):
            raise Unsupported("集合")
        n, zero = those.vars[0][0], s.Num("0", P)
        low, high, left = zero if those.vars[0][1] == "nat" else None, None, conjuncts(those.range)
        for c in list(left):
            for side, y in bounds(n, c):
                if side == "low" and low is None or side == "high" and high is None:
                    low, high = (y, high) if side == "low" else (low, y)
                    left.remove(c)
                    break
        if low is None or high is None:
            raise Unsupported("集合")
        used = sorted((set().union(set(), *[names(c) for c in left]) - {n}) & set(env))
        inner = Method(self.file, None)
        inner.new = {u: inner.fresh(u, self.types[env[u]]) for u in used}
        first, last, me = inner.fresh("low", "int"), inner.fresh("high", "int"), self.file.word()
        inner.new[n] = i = inner.fresh(n, "int")
        body = conj([inner.e(c, None, contract) for c in left])
        cells = {unparse(c): c for c in every(body) if isinstance(c, s.Index)}.values()
        some = s.Compare([s.Name(first, P), s.Name(last, P)], [("<", P)], P)
        needs = []
        for c in cells:
            if (names(c.array) | names(c.index)) - {i, *inner.new.values()} or i in names(c.array) or not isinstance(core(c.index), s.Name) or core(c.index).name != i:
                raise Unsupported("集合")                       # 数える中で使う番号は、i と i ± 数 だけ
            at = lambda x, c=c: replace(c.index, {i: x})      # noqa: E731
            inside = s.Binary("&&", s.Compare([zero, at(s.Name(first, P))], [("<=", P)], P),
                              s.Compare([at(s.Binary("-", s.Name(last, P), s.Num("1", P), P)), s.Length(c.array, P)], [("<", P)], P), P)
            needs.append(s.Binary("==>", some, inside, P))
        less = s.Binary("-", s.Name(last, P), s.Num("1", P), P)
        now = replace(body, {i: less})
        given = [s.Name(inner.new[u], P) for u in used]
        rest = s.Call(me, [*given, s.Name(first, P), less], P)
        value = s.IfExpr(s.Compare([s.Name(last, P), s.Name(first, P)], [("<=", P)], P), zero,
                         s.Binary("+", rest, s.IfExpr(now, s.Num("1", P), zero, P), P), P)
        params = ", ".join(f"{p}: {self.spell(inner.types[p])}" for p in [*[inner.new[u] for u in used], first, last])
        text = "\n".join([f"{TABLE['function']} {me}({params}): {TABLE['int']}", *[f"  {TABLE['requires']} {self.show(x)}" for x in needs],
                          f"  {TABLE['ensures']} {self.show(s.Call(me, [*given, s.Name(first, P), s.Name(last, P)], P))} >= 0",
                          f"  {TABLE['decreases']} {last} - {first}", "{", "  " + self.show(value), "}"])
        same = re.sub(r"\b\w+\b", lambda m, seen={}: seen.setdefault(m.group(), str(len(seen))) if m.group() in {me, first, last, i, *inner.new.values()} | {r.name for q in every(body) if isinstance(q, s.Quantifier) for r in q.ranges} else m.group(), text)
        me, _ = self.file.counts.setdefault(same, (me, text))
        self.file.returns[me] = "int"
        return s.Call(me, [*[self.e(s.Name(u, P), env, contract) for u in used], self.e(low, env, contract), self.e(high, env, contract)], P)

    def member(self, x, env, contract):
        """x in 配列 → その値の番号が「ある」。"""
        where = self.file.consts.get(x.where.name, x.where) if isinstance(x.where, s.Name) and x.where.name not in env else x.where
        if isinstance(where, Members):
            item = self.e(x.item, env, contract)
            each = [s.Compare([item, self.e(y, env, contract)], [("!=" if x.negated else "==", P)], P) for y in where.items]
            return join(each, "&&" if x.negated else "||") if each else s.Bool(x.negated, P)
        if isinstance(x.where, s.Contents):
            x = In(x.item, x.where.array, x.negated)
        item, where = self.e(x.item, env, contract), bare(self.e(x.where, env, contract))
        self.is_seq(where)
        k = self.file.word()
        low, high, at = place(where, s.Name(k, P))
        op = "!=" if x.negated else "=="
        return s.Quantifier("forall" if x.negated else "exists", [s.Range(k, low, high, P)], s.Compare([at, item], [(op, P)], P), P)

    def is_seq(self, e):
        while isinstance(e, (s.Slice, s.Update)):
            e = e.array
        if isinstance(e, (s.Array, s.Text)) or isinstance(e, s.Binary) and e.op == "+" or (self.guess(None, e) or "").startswith("seq"):
            return
        if isinstance(e, s.Name) and self.types.get(e.name, "").startswith("seq"):
            return
        if isinstance(e, s.Call) and self.file.returns.get(e.name, "").startswith("seq"):
            return
        raise Unsupported("集合")

    def quant(self, q, env, contract):
        """範囲を条件から読みとる。forall i, j :: 0 <= i < j < n ==> P など。"""
        if q.kind == "forall" and isinstance(q.body, s.Compare) and len(q.body.ops) == 1 and q.body.ops[0][0] == "==" \
                and any(isinstance(x, (In, Quant)) for x in q.body.operands):              # A <==> B は、A ==> B と B ==> A に分ける
            a, b = q.body.operands
            return simple("&&", *[self.quant(Quant("forall", q.vars, q.range, s.Binary("==>", x, y, P)), env, contract) for x, y in ((a, b), (b, a))])
        body, given = q.body, conjuncts(q.range) if q.range is not None else []
        if q.kind == "forall":
            while isinstance(body, s.Binary) and body.op == "==>":
                given, body = given + conjuncts(body.left), body.right
            goal = [body]
        else:
            given, goal = given + conjuncts(body), []
        outer = env
        left, ranges, env = list(given), [], dict(env)
        if q.kind == "forall" and len(q.vars) == 1:                            # (exists i :: P(i) && a[i] == x) ==> Q(x) は、P(i) ==> Q(a[i])
            x = q.vars[0][0]
            for c in [c for c in left if isinstance(c, Quant) and c.kind == "exists"]:
                parts = (conjuncts(c.range) if c.range is not None else []) + conjuncts(c.body)
                for one in [p for p in parts if isinstance(p, s.Compare) and len(p.ops) == 1 and p.ops[0][0] == "=="]:
                    value = next((b for a, b in (one.operands, one.operands[::-1]) if isinstance(a, s.Name) and a.name == x and x not in names(b)), None)
                    if value is None:
                        continue
                    others = [replace(p, {x: value}) for p in parts + left if p is not one and p is not c]
                    body = s.Binary("==>", join(others), replace(goal[0], {x: value}), P) if others else replace(goal[0], {x: value})
                    return self.quant(Quant("forall", c.vars, None, body), env, contract)
        later = [n for n, _ in q.vars]
        for name, type_ in q.vars:
            later.remove(name)
            inside = next((c for c in left if isinstance(c, In) and not c.negated and isinstance(c.item, s.Name) and c.item.name == name
                           and not names(c.where) & {name, *later}), None)
            if inside is not None:                                             # x in a → a の番号
                left.remove(inside)
                where = bare(self.e(inside.where, env, contract))
                self.is_seq(where)
                k = self.file.word()
                self.types[k] = "int"
                low, high, at = place(where, s.Name(k, P))
                ranges.append(s.Range(k, low, high, P))
                swap = {name: Done(at)}
                left, goal = [replace(c, swap) for c in left], [replace(c, swap) for c in goal]
                continue
            if type_ not in (None, "int", "nat"):
                raise Unsupported("整数でない「すべての」")
            low, high = None, None
            for c in list(left):
                for side, y in bounds(name, c):
                    if names(y) & set(later):
                        continue
                    if side == "low" and low is None:
                        low = y
                        left.remove(c)
                    elif side == "high" and high is None:
                        high = y
                        left.remove(c)
                    break
            if low is None and type_ == "nat":
                low = s.Num("0", P)
            low = self.through(name, "low", left, later) if low is None else low
            high = self.through(name, "high", left, later) if high is None else high
            if low is None or high is None:
                either = next((c for c in given if isinstance(c, s.Binary) and c.op == "||"), None)
                if either is None:
                    raise Unsupported("範囲の決まらない「すべての」")
                rest = [c for c in given if c is not either]                     # (A || B) ==> P は、A ==> P と B ==> P に分ける
                both = []
                for x in (either.left, either.right):
                    whole = join([*conjuncts(x), *rest])
                    both.append(self.quant(Quant(q.kind, q.vars, None, whole if q.kind == "exists" else s.Binary("==>", whole, body, P)), outer, contract))
                return simple("||" if q.kind == "exists" else "&&", *both)
            limits = self.e(low, env, contract), self.e(high, env, contract)
            env[name] = k = self.file.word()
            self.types[k] = "int"
            ranges.append(s.Range(k, *limits, P))
        left = [self.e(c, env, contract) for c in left]
        goal = [self.e(c, env, contract) for c in goal]
        if q.kind == "exists":
            inner = conj(left)
        else:
            inner = goal[0] if not left else simple("==>", conj(left), goal[0])
        if isinstance(inner, s.Bool) and inner.value == (q.kind == "forall"):
            return inner
        return s.Quantifier(q.kind, ranges, inner, P)

    def through(self, name, side, left, later, seen=frozenset()):
        """i < j と j < n から、i < n。条件は残したまま、広めの範囲だけを作る。"""
        for c in left:
            for found, y in bounds(name, c):
                if found == side and isinstance(core(y), s.Name) and core(y).name in later and core(y).name not in seen:
                    via = core(y).name
                    for c2 in left:
                        for f2, z in bounds(via, c2):
                            if f2 == side and not names(z) & {name, *later}:
                                return z
                    deeper = self.through(via, side, left, later, seen | {name, via})
                    if deeper is not None:
                        return deeper
        return None

    # --- 文 ---
    def assigned(self, body):
        """代入される、元の名前。"""
        out = set()
        for x in flat(body):
            if isinstance(x, tuple) and x[0] == "assign":
                out |= {next(iter(names(root(t)))) for t in x[1] if names(root(t))}
            if isinstance(x, For):
                out.add(x.name)
        return out

    def emit(self, depth, text):
        self.lines.append("  " * depth + text)

    def show(self, e):
        return unparse(bare(e), TABLE)

    def block(self, body, depth):
        outer = dict(self.new)
        for n, x in enumerate(body):
            self.statement(x, depth, last=n == len(body) - 1)
            if isinstance(x, tuple) and x[0] in ("return", "break"):
                break
        self.new = outer

    def statement(self, x, depth, last=False):
        if isinstance(x, For):
            return self.loop_for(x, depth)
        kind = x[0]
        if kind == "block":
            return self.block(x[1], depth)
        if kind == "assert":
            if self.file.hints:
                self.hint(depth, "assert", x[1], ";")
            return
        if kind == "break":
            return self.emit(depth, f"{TABLE['break']};")
        if kind == "var":
            return self.declare(x[1], x[2], depth)
        if kind == "assign":
            return self.assign(x[1], x[2], depth)
        if kind == "call":
            if x[1].name in self.file.lemmas and not (self.file.proving and x[1].name in self.file.methods):
                return
            return self.call([], x[1], depth)
        if kind == "return":
            results = [s.Name(n, P) for n, _ in self.d.results]
            if x[1]:
                self.new = {**self.new, **self.results}                                # 内側で同じ名前を作っていても、結果のほうに入れる
                values = [v for v in x[1]]
                if len(values) == 1 and self.is_method(values[0]):
                    self.call(results, values[0], depth)
                else:
                    self.assign(results, values, depth)
            if not (last and depth == 1):
                self.emit(depth, f"{TABLE['return']};")
            return
        if kind == "if":
            return self.branch(x, depth, TABLE["if"])
        if kind == "while":
            self.emit(depth, f"{TABLE['while']} {self.show(self.e(x[1]))}")
            self.fixed(x[3], depth)
            self.loop_clauses(x[2], depth)
            self.emit(depth, "{")
            self.block(x[3], depth + 1)
            return self.emit(depth, "}")
        raise Unsupported(f"文 {kind}")

    def branch(self, x, depth, head):
        _, cond, then, other = x
        self.emit(depth, f"{head} {self.show(self.e(cond))} {{")
        self.block(then, depth + 1)
        if other is None:
            return self.emit(depth, "}")
        if len(other) == 1 and isinstance(other[0], tuple) and other[0][0] == "if":
            return self.branch(other[0], depth, f"}} {TABLE['else']} {TABLE['if']}")
        self.emit(depth, f"}} {TABLE['else']} {{")
        self.block(other, depth + 1)
        self.emit(depth, "}")

    def loop_clauses(self, clauses, depth):
        if self.file.hints:
            for kind, e in clauses:
                for one in e if kind == "decreases" else [e]:
                    if kind in ("invariant", "decreases"):
                        self.hint(depth + 1, kind, one)

    def fixed(self, body, depth):
        """くり返しの中で要素だけを書きかえる配列は、長さが変わらない。"""
        if not self.file.lengths:
            return
        whole, touched = set(), set()
        for x in flat(body):
            if isinstance(x, tuple) and x[0] in ("assign", "var"):
                for t in x[1] if x[0] == "assign" else []:
                    (whole if isinstance(t, s.Name) else touched).update(names(root(t)))
                values = x[2]
            else:
                values = [x[1]] if isinstance(x, tuple) and x[0] == "call" else []
            for v in [v for v in values if self.is_method(v)]:
                called = self.file.methods[v.name]
                touched |= {a.name for (n, _), a in zip(called.params, v.args) if n in modified(called) and isinstance(a, s.Name)}
        head = self.lines.pop()                                       # くり返しの行の前に、長さを取っておく
        kept = []
        for new in sorted({self.new[n] for n in touched - whole if n in self.new} & self.array):
            size = self.fresh("size", "int")
            self.emit(depth, f"{TABLE['var']} {size} := |{new}|;")
            kept.append(f"{TABLE['invariant']} |{new}| == {size}")
        self.lines.append(head)
        for x in kept:
            self.emit(depth + 1, x)

    def hint(self, depth, kind, e, end=""):
        try:
            out = self.e(e)
            if not isinstance(out, s.Bool):
                self.emit(depth, f"{TABLE[kind]} {self.show(out)}{end}")
        except Unsupported:
            self.file.lost += 1

    def loop_for(self, x, depth):
        """for i := a to b { … } → i を1つずつ進める wailu。終わりの値は、はじめに1度だけ計算する。"""
        low, high = self.e(x.low), self.e(x.high)
        if names(x.high) & self.assigned(x.body) or isinstance(x.high, s.Call):
            limit = self.fresh("limit", "int")
            self.emit(depth, f"{TABLE['var']} {limit} := {self.show(high)};")
            high = s.Name(limit, P)
        outer = dict(self.new)
        self.new[x.name] = i = self.fresh(x.name, "int")
        me = s.Name(i, P)
        self.emit(depth, f"{TABLE['var']} {i} := {self.show(low)};")
        self.emit(depth, f"{TABLE['while']} " + self.show(s.Compare([high, me] if x.down else [me, high], [("<", P)], P)))
        self.fixed(x.body, depth)
        if self.file.hints:
            ends = [high, me, low] if x.down else [low, me, high]
            self.emit(depth + 1, f"{TABLE['invariant']} {self.show(s.Compare(ends, [('<=', P), ('<=', P)], P))}")
        self.loop_clauses(x.clauses, depth)
        self.emit(depth, "{")
        step = f"{i} := {i} {'-' if x.down else '+'} 1;"
        if x.down:
            self.emit(depth + 1, step)
        self.block(x.body, depth + 1)
        if not x.down and not (x.body and isinstance(x.body[-1], tuple) and x.body[-1][0] in ("return", "break")):
            self.emit(depth + 1, step)
        self.emit(depth, "}")
        self.new = outer

    def is_method(self, v):
        return isinstance(v, s.Call) and v.name in self.file.methods

    def default(self, type_):
        if type_[0] == "@":
            raise Unsupported("データ型の、始めの値")
        return {"int": "0", "bool": TABLE["false"], "char": "' '", "real": "0.0"}.get(type_, "[]")

    def spell(self, type_):
        if type_[0] == "@":
            name, inner = kinds.split(type_)
            return self.file.data(name) + (f"<{', '.join(self.spell(x) for x in inner)}>" if inner else "")
        if self.d and type_ in self.d.generic:
            return self.file.word_for(f"{self.d.name}<{type_}>")
        return f"{TABLE['seq']}<{self.spell(type_[4:-1])}>" if type_.startswith("seq") else TABLE[type_]

    def declare(self, decls, values, depth):
        if len(values) == 1 and self.is_method(values[0]):
            called = self.file.methods[values[0].name]
            if len(called.results) != len(decls):
                raise Unsupported("読めない形（呼び出しの結果の数）")
            targets = []
            outer = dict(self.new)
            made = [(n, self.fresh(n, t or r)) for (n, t), (_, r) in zip(decls, called.results)]
            for n, new in made:
                self.emit(depth, f"{TABLE['var']} {new}: {self.spell(self.types[new])} := {self.default(self.types[new])};")
                targets.append(new)
            self.call(targets, values[0], depth, outer)
            self.new.update(made)
            return
        if not values:
            for n, t in decls:
                t = t or self.later(n)
                self.new[n] = new = self.fresh(n, t)
                self.emit(depth, f"{TABLE['var']} {new}: {self.spell(self.types[new])} := {self.default(self.types[new])};")
            return
        if len(values) != len(decls):
            raise Unsupported("読めない形（変数と値の数）")
        if len(values) == 1 and isinstance(values[0], Those):
            self.sets[decls[0][0]] = values[0]
            return
        out = [self.value(v) for v in values]
        head = []
        for (n, t), v, e in zip(decls, values, out):
            known = t or self.guess(v, e)
            new = self.fresh(n, known or "int")
            if known is None:
                del self.types[new]
            if isinstance(e, s.Name) and e.name in self.array:
                self.file.alias.append((self, e.name, new))
            self.new[n] = new
            head.append(new + (f": {self.spell(self.types[new])}" if t or isinstance(e, s.Array) and known else ""))
        self.emit(depth, f"{TABLE['var']} {', '.join(head)} := {', '.join(self.show(e) for e in out)};")

    def later(self, n):
        """型も値も書いていない変数の型を、あとの代入から決める。"""
        for x in flat(self.d.body):
            if isinstance(x, tuple) and x[0] == "assign":
                for k, t in enumerate(x[1]):
                    if t == s.Name(n, P):
                        if len(x[2]) == 1 and self.is_method(x[2][0]):
                            return self.file.methods[x[2][0].name].results[k][1]
                        try:
                            found = self.guess(x[2][k], self.value(x[2][k]))
                        except Unsupported:
                            found = None
                        if found:
                            return found
        raise Unsupported("型も値もない変数")

    def guess(self, v, e):
        """値から分かる型。"""
        if isinstance(v, New):
            return f"array<{v.items}>"
        e = bare(e)
        if isinstance(e, s.Name):
            return ("array" + self.types[e.name][3:]) if e.name in self.array and not isinstance(v, s.Slice) else self.types.get(e.name)
        if isinstance(e, s.Array):
            inner = self.guess(None, e.items[0]) if e.items else None
            return f"seq<{inner}>" if inner else None
        if isinstance(e, (s.Slice, s.Update)):
            return self.guess(None, e.array)
        if isinstance(e, s.Index):
            base = self.guess(None, e.array)
            return re.sub(r"^\w+<(.+)>$", r"\1", base) if base else None
        if isinstance(e, s.Is):
            return "bool"
        if isinstance(e, s.Part):
            base = self.guess(None, e.value)
            if not base or base[0] != "@":
                return None
            name, inner = kinds.split(base)
            _, generic, forms = self.file.datas[name]
            found = next((t for _, parts in forms for n, t in parts if self.file.part(n) == e.name), None)
            return found and kinds.filled(found, dict(zip(generic, inner)))
        if isinstance(e, s.Make):
            name = next(d for d, (_, _, forms) in self.file.datas.items() for n, _ in forms if self.file.word_for(f"{n} form") == e.form)
            _, generic, forms = self.file.datas[name]
            parts, found = next(p for n, p in forms if self.file.word_for(f"{n} form") == e.form), {}
            for a, (_, t) in zip(e.args, parts):
                fitted(t, self.guess(None, a) or t, found)
            return kinds.made(name, [found[g] for g in generic]) if all(g in found for g in generic) else None
        if isinstance(e, (s.Real, s.Char, s.Text)):
            return {s.Real: "real", s.Char: "char", s.Text: "seq<char>"}[type(e)]
        if isinstance(e, s.Convert):
            return e.type
        if isinstance(e, Done):
            return self.guess(v, e.e)
        if isinstance(e, (s.Compare, s.Bool, s.Quantifier)) or isinstance(e, s.Unary) and e.op == "!" or isinstance(e, s.Binary) and e.op in ("&&", "||", "==>"):
            return "bool"
        if isinstance(e, s.Binary) and e.op == "+":
            return self.guess(None, e.left) or self.guess(None, e.right)
        if isinstance(e, s.IfExpr):
            return self.guess(None, e.then) or self.guess(None, e.other)
        if isinstance(e, s.Call):
            return self.file.returns.get(e.name)
        if isinstance(e, s.Binary) and e.op in "-*/" and "real" in (self.guess(None, e.left), self.guess(None, e.right)):
            return "real"
        if isinstance(e, s.Unary):
            return self.guess(None, e.operand)
        return "int"

    def value(self, v):
        if isinstance(v, New):
            return s.Call(self.file.zeros(v.items), [self.e(v.size)], P)
        return self.e(v)

    def assign(self, targets, values, depth):
        if len(values) == 1 and self.is_method(values[0]):
            return self.call(targets, values[0], depth)
        if len(values) != len(targets):
            raise Unsupported("読めない形（代入の数）")
        left, right = [], []
        for t, v in zip(targets, values):
            e = self.value(v)
            place_ = self.target(t)
            if isinstance(t, s.Name):
                if isinstance(e, s.Name) and e.name in self.array and e.name != place_.name:
                    self.file.alias.append((self, e.name, place_.name))
            left.append(self.show(place_))
            right.append(self.show(e))
        self.emit(depth, f"{', '.join(left)} := {', '.join(right)};")

    def target(self, t):
        base = root(t)
        if isinstance(t, s.Name):
            return self.e(t)
        if not (isinstance(t, s.Index) and isinstance(base, s.Name) and t.array is base):
            raise Unsupported("読めない代入の左側")
        out = self.e(t)
        self.file.writes.append((self, out.array.name))
        if out.array.name in self.given:
            raise Unsupported("書きかえると書いていない配列")
        return out

    def call(self, targets, c, depth, env=None):
        """手順を呼ぶ。targets: 元の名前の節か、もう直した名前。書きかえる配列は、結果として受けとる。"""
        if c.name not in self.file.methods:
            raise Unsupported(f"読めない手順か補題を呼んでいる{'' if c.name in self.file.problems else '（外の手順）'}")
        called = self.file.methods[c.name]
        self.file.need(c.name)
        args = [self.e(a, env) for a in c.args]
        out = [t if isinstance(t, str) else self.show(self.target(t)) for t in targets]
        for (name, _), a in zip(called.params, args):
            if name in modified(called):
                if not isinstance(a, s.Name) or a.name in self.given:
                    raise Unsupported("書きかえると書いていない配列")
                self.file.writes.append((self, a.name))
                out.append(a.name)
        if len(set(out)) < len(out):
            raise Unsupported("同じ配列を2つ渡している")
        text = f"{self.file.word_for(c.name)}({', '.join(self.show(a) for a in args)});"
        self.emit(depth, f"{', '.join(out)} := {text}" if out else text)

    def any_types(self):
        return "<" + ", ".join(self.spell(t) for t in self.d.generic) + ">" if self.d.generic else ""

    # --- 全体 ---
    def contract(self, kind, e, env):
        out = []
        for one in conjuncts_kept(self.e(e, env, kind)):
            if isinstance(one, s.Bool) and one.value:
                continue
            out.append(f"{TABLE[kind]} {self.show(one)}")
        return out

    def natural(self, kind, new, type_):
        """nat の「0以上」。"""
        zero, me = s.Num("0", P), s.Name(new, P)
        if type_ == "nat":
            return [f"{TABLE[kind]} {self.show(s.Compare([me, zero], [('>=', P)], P))}"]
        if "nat" in type_:
            def each(e, t):
                if t == "nat":
                    return s.Compare([e, zero], [(">=", P)], P)
                k = self.file.word()
                return s.Quantifier("forall", [s.Range(k, zero, s.Length(e, P), P)], each(s.Index(e, s.Name(k, P), P), t[t.index("<") + 1:-1]), P)
            return [f"{TABLE[kind]} {self.show(each(me, type_))}"]
        return []

    def run(self):
        d, changed = self.d, modified(self.d)
        if d.body is None:
            raise Unsupported("本体がない")
        me = self.file.word_for(d.name)
        params, requires = [], []
        for n, t in d.params:
            new = self.fresh(n, t)
            self.old[n] = new
            params.append(f"{new}: {self.spell(self.types[new])}")
            requires += self.natural("requires", new, t)
        self.new = dict(self.old)
        if changed - set(self.old):
            raise Unsupported("ヒープの細かい指定")
        self.given = {self.old[n] for n, t in d.params if t.startswith("array")}
        requires += [x for k, e in d.clauses if k == "requires" for x in self.contract(k, e, self.old)]
        results, ensures, start = [], [], []
        for n, t in d.results:
            self.new[n] = new = self.fresh(n, t)
            results.append(f"{new}: {self.spell(self.types[new])}")
            ensures += self.natural("ensures", new, t)
        for n, t in d.params:
            if n in changed:
                self.new[n] = new = self.fresh(n, t)
                results.append(f"{new}: {self.spell(self.types[new])}")
                start.append(f"{new} := {self.old[n]};")
                ensures.append(f"{TABLE['ensures']} |{new}| == |{self.old[n]}|")      # Dafny の配列は、書きかえても長さが変わらない
        self.results = {n: self.new[n] for n, _ in d.results}
        post = [x for k, e in d.clauses if k == "ensures" for x in self.contract(k, e, self.new)]
        self.has_goal = bool(post)
        head = f"{TABLE['method']} {me}{self.any_types()}({', '.join(params)})" + (f" {TABLE['returns']} ({', '.join(results)})" if results else "")
        self.lines = [head, *["  " + x for x in requires + ensures + post]]
        if self.file.hints:
            for k, es in d.clauses:
                for e in es if k == "decreases" else []:
                    self.hint(1, k, e)
        self.emit(0, "{")
        for x in start:
            self.emit(1, x)
        kept = len(self.lines)
        try:
            self.block(d.body, 1)
        except Unsupported:
            if not self.file.proving:
                raise
            self.file.lost += 1                                  # 元の人の証明が直せないときは、中身を空にする
            del self.lines[kept:]
        self.emit(0, "}")
        return "\n".join(self.lines)

    def run_function(self):
        d = self.d
        if d.body is None:
            raise Unsupported("本体がない")
        me = self.file.word_for(d.name)
        params, clauses = [], []
        for n, t in d.params:
            self.new[n] = new = self.fresh(n, t)
            params.append(f"{new}: {self.spell(self.types[new])}")
            clauses += self.natural("requires", new, t)
        (name, type_), = d.results
        plain = type_.replace("array", "seq").replace("nat", "int")
        for k, e in d.clauses:
            if k == "requires":
                clauses += self.contract(k, e, self.new)
        result = Done(s.Call(me, [s.Name(self.new[n], P) for n, _ in d.params], P))
        if type_ == "nat":
            clauses.append(f"{TABLE['ensures']} {self.show(s.Compare([result.e, s.Num('0', P)], [('>=', P)], P))}")
        for k, e in d.clauses:
            if k == "ensures":
                clauses += self.contract(k, replace(e, {name: result}) if name else e, self.new)
            if k == "decreases" and self.file.hints:
                for one in e:
                    try:
                        clauses.append(f"{TABLE[k]} {self.show(self.e(one))}")
                    except Unsupported:
                        self.file.lost += 1
        head = f"{TABLE['function']} {me}{self.any_types()}({', '.join(params)}): {self.spell(plain)}"
        return "\n".join([head, *["  " + x for x in clauses], "{", "  " + self.show(self.e(d.body)), "}"])


@dataclass
class Done:
    """もう直し終えた式。"""
    e: object


_plain_e = Method.e


def _e(self, x, env=None, contract=False):
    return x.e if isinstance(x, Done) else _plain_e(self, x, env, contract)


Method.e = _e


def values_of(e):
    """配列（参照）かもしれないものを、値にする。"""
    return e if isinstance(e, (s.Slice, s.Array, s.Binary)) else s.Slice(e, None, None, P)


def bare(e):
    """名前[..] → 名前（配列は値なので）。"""
    if isinstance(e, s.Slice) and e.low is None and e.high is None:
        return bare(e.array)
    return walk(e, bare) if hasattr(e, "__dataclass_fields__") else e


def core(e):
    return core(e.left) if isinstance(e, s.Binary) and e.op in "+-" else e


def root(t):
    while isinstance(t, (s.Index, s.Slice)):
        t = t.array
    return t


def place(where, k):
    """配列の式と番号 → (始め, 終わり, その番号の中身)。切り出しは、もとの配列の番号で言う。"""
    if isinstance(where, s.Slice):
        low, high = where.low or s.Num("0", P), where.high or s.Length(where.array, P)
        if not isinstance(where.array, s.Slice):
            return low, high, s.Index(where.array, k, P)
    return s.Num("0", P), s.Length(where, P), s.Index(where, k, P)


def simple(op, a, b):
    """真偽の値がそのまま入る「かつ」「または」「なら」を片づける。"""
    if isinstance(a, s.Bool):
        return {"&&": b if a.value else a, "||": a if a.value else b, "==>": b if a.value else s.Bool(True, P)}[op]
    if isinstance(b, s.Bool):
        return {"&&": a if b.value else b, "||": b if b.value else a, "==>": b if b.value else s.Unary("!", a, P)}[op]
    return s.Binary(op, a, b, P)


def conj(parts):
    out = s.Bool(True, P)
    for x in parts:
        out = simple("&&", out, x)
    return out


def conjuncts_kept(e):
    """&& でつないだ条件は、1つずつの条件にする（意味は同じ）。"""
    return conjuncts_kept(e.left) + conjuncts_kept(e.right) if isinstance(e, s.Binary) and e.op == "&&" else [e]


def flat(body):
    for x in body:
        yield x
        if isinstance(x, For):
            yield from flat(x.body)
        elif x[0] == "block":
            yield from flat(x[1])
        elif x[0] == "if":
            yield from flat(x[2] + (x[3] or []))
        elif x[0] == "while":
            yield from flat(x[3])


def modified(d):
    out = set()
    for k, es in d.clauses:
        for e in es if k == "modifies" else []:
            if not isinstance(e, s.Name):
                raise Unsupported("ヒープの細かい指定")
            out.add(e.name)
    return out


class File:
    def __init__(self, source, hints, lengths):
        self.hints, self.lengths, self.lost = hints, lengths, 0
        self.reader = reader = Reader(tokenize(source))
        self.datas, self.shown = reader.datas, {}
        decls = reader.file()
        self.consts, self.counts = reader.consts, {}
        self.problems = {d.name: d.problem for d in decls if d.problem}
        self.lemmas = {d.name for d in decls if d.kind in ("lemma", "greatest", "least", "twostate")}
        self.whole = next((d.problem for d in decls if d.kind in ("module", "class", "trait") and d.problem), None)
        proofs = [d for d in decls if d.kind == "lemma"]
        self.problems |= {d.name: "補題" for d in proofs}
        good = [d for d in decls if not d.problem and d.kind != "lemma"]
        self.methods = {d.name: d for d in good if d.kind == "method"}
        self.funcs = {d.name: d for d in good if d.kind not in ("method", "datatype")}
        self.order = [d.name for d in good]
        self.given = {}
        self.functions, self.returns, self.filled = Lazy(self), {}, {}
        self.alias, self.writes, self.queue, self.done = [], [], [], {}
        taken = sentence.RESERVED | speech.pronouns() | set(TABLE.values()) | set(keywords.load_marks().values())
        syllables = ["".join(p) for p in itertools.product("ptkmnslwj", "aeiou")]
        self.words = (w for w in ("".join(p) for p in itertools.product(syllables, syllables)) if w not in taken)
        self.proving = False
        try:
            self.has_target(decls, source)
        except NoTarget:                                        # 手順がなければ、補題を題材にする
            self.only_lemmas(proofs, source)
            self.order = [d.name for d in decls if d.name in self.funcs or d.name in self.methods]

    def only_lemmas(self, proofs, source):
        """結果の条件のある補題。1つでも読めないものがあれば、理由つきで外す。"""
        for d in proofs:
            if d.problem and method_with_goal(source, {d.name}, "lemma"):
                raise Unsupported(d.problem)
        self.proving = True
        self.targets = [d for d in proofs if not d.problem and any(k == "ensures" for k, _ in d.clauses)]
        if not self.targets:
            raise NoTarget()
        if any(d.body is None for d in self.targets):
            raise Unsupported("本体がない")
        self.methods = {d.name: d for d in proofs if not d.problem}
        for d in self.methods.values():
            self.problems.pop(d.name, None)
            if not self.hints:
                d.body = []
            elif d.lost:
                self.lost += 1

    def has_target(self, decls, source):
        """結果の条件のある手順が読めなかったときは、理由つきで外す。"""
        targets = [d for d in self.methods.values() if d.body is not None and any(k == "ensures" for k, _ in d.clauses)]
        bad = [d for d in decls if d.problem and d.kind == "method"]
        if bad and method_with_goal(source, {d.name for d in bad}):
            raise Unsupported(next(d.problem for d in bad if method_with_goal(source, {d.name})))
        if not targets:
            if self.whole and re.search(r"\bensures\b", strip_comments(source)) and re.search(r"\bmethod\b", strip_comments(source)):
                raise Unsupported(self.whole)
            raise NoTarget()
        self.targets = targets

    def word(self):
        return next(self.words)

    def part(self, name):
        return self.word_for(f"{name} part")

    def data(self, name):
        """自分で作った型の、新しい名前。使ったものだけ、宣言を出す。"""
        if name not in self.datas:
            raise Unsupported("データ型")
        original, generic, forms = self.datas[name]
        me = self.word_for(f"{original} type")
        if name not in self.shown:
            self.shown[name] = ""
            words = {g: self.word_for(f"{original}<{g}>") for g in generic}

            def spell(t):
                if t in words:
                    return words[t]
                if t[0] == "@":
                    inner = kinds.split(t)[1]
                    return self.data(kinds.split(t)[0]) + (f"<{', '.join(map(spell, inner))}>" if inner else "")
                return f"{TABLE['seq']}<{spell(t[4:-1])}>" if t.startswith("seq") else TABLE[t]
            text = " | ".join(self.word_for(f"{n} form") + (f"({', '.join(f'{self.part(k)}: {spell(t)}' for k, t in parts)})" if parts else "") for n, parts in forms)
            self.shown[name] = f"{TABLE['datatype']} {me}{f'<{chr(44).join(words.values())}>' if words else ''} = {text};"
        return me

    def word_for(self, name):
        if name not in self.given:
            self.given[name] = self.word()
        return self.given[name]

    def need(self, name):
        if name not in self.done and name not in self.queue:
            self.queue.append(name)

    def zeros(self, kind):
        """new int[n] の代わりの関数。0（か偽）を n 個並べる。"""
        kind = kind.replace("nat", "int")
        if kind not in ("int", "bool", "char", "real") and not kind.startswith("seq"):
            raise Unsupported("どの型でもよい配列を、新しく作る")
        if kind not in self.filled:
            f, n = self.word(), self.word()
            t, item = TABLE, Method.default(None, kind)
            self.filled[kind] = f, "\n".join([
                f"{t['function']} {f}({n}: {t['int']}): {Method.spell(Method(self, None), f'seq<{kind}>')}", f"  {t['requires']} {n} >= 0", f"  {t['ensures']} |{f}({n})| == {n}",
                "{", f"  {t['if']} {n} == 0 {{ [] }} {t['else']} {{ {f}({n} - 1) + [{item}] }}", "}"])
            self.returns[f] = f"seq<{kind}>"
        return self.filled[kind][0]

    def convert(self):
        self.queue = [d.name for d in self.targets]
        goal = False
        while self.queue:
            name = self.queue.pop(0)
            if name in self.done:
                continue
            self.done[name] = ""
            if name in self.methods:
                m = Method(self, self.methods[name])
                self.done[name] = m.run()
                goal = goal or m.has_goal
                bad = {n for who, a, b in self.alias if who is m for n in (a, b)}
                if bad & {n for who, n in self.writes if who is m}:
                    raise Unsupported("2つの名前で同じ配列を書きかえる")
            else:
                self.done[name] = Method(self, self.funcs[name]).run_function()
        if not goal:
            raise NoTarget()
        parts = list(self.shown.values()) + [text for _, text in [*self.filled.values(), *self.counts.values()]] + [self.done[n] for n in self.order if n in self.done]
        return "\n\n".join(parts) + "\n"


class Lazy:
    """関数の名前 → 新しい名前。使ったものだけを直す。"""

    def __init__(self, file):
        self.file = file

    def __contains__(self, name):
        if name in self.file.problems and name not in self.file.funcs:
            raise Unsupported(self.file.problems[name])
        return name in self.file.funcs

    def __getitem__(self, name):
        self.file.need(name)
        new = self.file.word_for(name)
        self.file.returns[new] = self.file.funcs[name].results[0][1].replace("array", "seq").replace("nat", "int")
        return new


def method_with_goal(source, wanted, kind="method"):
    """読めなかった手順のうち、ensures のあるものがあるか（字面で見る）。"""
    text = strip_comments(source)
    heads = [(m.start(), m.group(1)) for m in re.finditer(rf"\b{kind}\s+(?:\{{:[^}}]*\}}\s*)*([\w'?]+)", text)]
    for n, (start, name) in enumerate(heads):
        end = heads[n + 1][0] if n + 1 < len(heads) else len(text)
        if name in wanted and re.search(r"\bensures\b", text[start:end]):
            return True
    return False


def convert(source, hints=False, lengths=False):
    """(logilang のソース, 直せなかった手がかりの数)。"""
    f = File(source.removeprefix("\ufeff"), hints, lengths)
    return f.convert(), f.lost


def reason(source):
    """直せれば None、直せなければ理由。"""
    try:
        convert(source)
    except NoTarget:
        return "結果の条件と本体のある手順がない"
    except Unsupported as e:
        return str(e)
    return None
