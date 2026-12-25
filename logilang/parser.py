"""字句解析と構文解析。Logi のソース → 構文木。

キーワードは keywords.csv の役割で見る。ここに Logi の語は書かない。
"""

import re
from dataclasses import dataclass

from . import keywords
from . import syntax as s
from .errors import LogiError, Pos

TOKEN = re.compile(r"""
    (?P<space>[ \t\r\n]+) | (?P<comment>//[^\n]*) | (?P<number>[0-9]+) | (?P<word>[^\W\d]\w*)
  | (?P<op>==>|:=|==|!=|<=|>=|&&|\|\||\.\.|[-+*/%<>!(){},:;|\[\]])
""", re.VERBOSE)
UP, DOWN = {"<", "<=", "=="}, {">", ">=", "=="}


@dataclass(frozen=True)
class Token:
    kind: str     # number / name / op / mark / end か、キーワードの役割
    text: str
    pos: Pos


def tokenize(source, table, pattern=TOKEN):
    marks = set(keywords.load_marks().values())
    role_of = {word: role for role, word in table.items() if role != "main"}   # 入口の名前は、ただの名前として読む
    tokens, i, line, start = [], 0, 1, 0
    while i < len(source):
        pos = Pos(line, i - start + 1)
        m = pattern.match(source, i)
        if not m:
            raise LogiError(f"使えない文字です: {source[i]}", pos)
        text, kind = m.group(), m.lastgroup
        if kind == "word":
            if text in role_of:
                tokens.append(Token(role_of[text], text, pos))
            elif text in marks:
                tokens.append(Token("mark", text, pos))
            elif keywords.NAME.fullmatch(text):
                tokens.append(Token("name", text, pos))
            else:
                raise LogiError(f"名前「{text}」は、Logi の音の規則（子音 p t k m n s l w j + 母音 a e i o u）に合いません", pos)
        elif kind in ("number", "op"):
            tokens.append(Token(kind, text, pos))
        if "\n" in text:
            line += text.count("\n")
            start = i + text.rindex("\n") + 1
        i = m.end()
    tokens.append(Token("end", "ファイルの終わり", Pos(line, i - start + 1)))
    return tokens


class Parser:
    def __init__(self, source, table=None, pattern=TOKEN):
        self.table = table or keywords.load()
        self.tokens = tokenize(source, self.table, pattern)
        self.i = 0
        self.marks = keywords.load_marks()
        self.conditions = []
        self.item = None          # いま読んでいる手順・関数の名前

    # --- 道具 ---
    @property
    def tok(self):
        return self.tokens[self.i]

    def next(self):
        t = self.tok
        self.i += 1
        return t

    def at(self, *what):
        """what は、記号の文字か、キーワードの役割。"""
        t = self.tok
        return t.text in what if t.kind == "op" else t.kind in what

    def take(self, *what):
        return self.next() if self.at(*what) else None

    def expect(self, what, where):
        if self.at(what):
            return self.next()
        label = "名前" if what == "name" else self.table.get(what, what)
        why = f"（「{self.tok.text}」は、この言語の決まった語なので、名前には使えません。lase_{self.tok.text} のようにつなげば使えます）" \
            if what == "name" and self.tok.kind not in ("number", "op", "end") else ""
        raise LogiError(f"{where}に「{label}」が必要ですが、「{self.tok.text}」があります{why}", self.tok.pos)

    def comma(self, item):
        out = [item()]
        while self.take(","):
            out.append(item())
        return out

    # --- 宣言 ---
    def program(self):
        items = []
        while self.tok.kind != "end":
            if self.at("method"):
                items.append(self.method())
            elif self.at("function"):
                items.append(self.function())
            else:
                raise LogiError(f"いちばん外側には {self.table['method']} か {self.table['function']} を書きます。"
                                f"「{self.tok.text}」は書けません", self.tok.pos)
        return s.Program(items, self.conditions)

    def type(self):
        if self.take("seq"):
            self.expect("<", "配列の型")
            element = self.simple_type()
            self.expect(">", "配列の型の終わり")
            return f"seq<{element}>"
        return self.simple_type(f"、{self.table['seq']}<{self.table['int']}>、{self.table['seq']}<{self.table['bool']}>")

    def simple_type(self, others=""):
        if self.at("int", "bool"):
            return self.next().kind
        raise LogiError(f"{'型' if others else '配列の要素の型'}は {self.table['int']} か {self.table['bool']}{others} です。"
                        f"「{self.tok.text}」は使えません", self.tok.pos)

    def param(self):
        name = self.expect("name", "引数")
        self.expect(":", "名前のあと")
        return s.Param(name.text, self.type(), name.pos)

    def params(self):
        self.expect("(", "名前のあと")
        out = [] if self.at(")") else self.comma(self.param)
        self.expect(")", "引数の終わり")
        return out

    def clauses(self, *kinds):
        out = []
        while self.at(*kinds):
            t = self.next()
            if t.kind == "decreases":
                out += [s.Clause(t.kind, e, t.pos) for e in self.comma(self.expr)]
            else:
                out.append(s.Clause(t.kind, self.condition(t.kind, t.pos), t.pos))
        return out

    def condition(self, kind, pos):
        """契約の条件と、そのあとの印（省ける）。"""
        first = self.i
        expr = self.expr()
        return self.marked(kind, pos, expr, first)

    def marked(self, kind, pos, expr, first):
        """読み終えた条件（first 番目の字句から）のあとの印を読み、一覧に足す。"""
        words = self.tokens[first:self.i]
        last, text = words[-1], words[0].text
        for a, b in zip(words, words[1:]):              # 書かれたとおりに。空白と改行は、1つの空白にする
            text += " " * (b.pos != Pos(a.pos.line, a.pos.col + len(a.text))) + b.text
        mark, claim = self.take("mark"), None
        if mark:
            claim = next(k for k, w in self.marks.items() if w == mark.text)
            if claim == "assumed" and kind in ("ensures", "invariant"):
                raise LogiError(f"「{self.table[kind]}」の条件は、仮定にはできません。証明しないで使う条件は、"
                                f"{self.table['assert']} に「{mark.text}」をつけて書きます", mark.pos)
        end = Pos(last.pos.line, last.pos.col + len(last.text))
        self.conditions.append(s.Condition(kind, expr, pos, self.item, claim, mark and mark.pos, end, text))
        return expr

    def assertion(self, expr, pos):
        """読み終えた jejo の文。「仮定」の印があれば、証明せずに使う。"""
        return (s.Assume if self.conditions[-1].claim == "assumed" else s.Assert)(expr, pos)

    def method(self):
        self.next()
        name = self.expect("name", "手順")
        self.item = name.text
        params = self.params()
        results = self.params() if self.take("returns") else []
        clauses = self.clauses("requires", "ensures", "decreases")
        start = self.tok.pos
        body, end = self.block()
        return s.Method(name.text, params, results, clauses, body, name.pos, end, start)

    def function(self):
        self.next()
        name = self.expect("name", "関数")
        self.item = name.text
        params = self.params()
        self.expect(":", "関数の引数のあと")
        result = self.type()
        clauses = self.clauses("requires", "ensures", "decreases")
        return s.Function(name.text, params, result, clauses, self.braced(), name.pos)

    # --- 文 ---
    def block(self):
        self.expect("{", "本体の始め")
        out = []
        while not self.at("}"):
            if self.tok.kind == "end":
                raise LogiError("「}」が足りません", self.tok.pos)
            out.append(self.statement())
        return out, self.next().pos

    def statement(self):
        t = self.tok
        if t.kind == "if":
            return self.if_statement()
        if t.kind == "while":
            self.next()
            cond = self.expr()
            clauses = self.clauses("invariant", "decreases")
            start = self.tok.pos
            body, end = self.block()
            return s.While(cond, clauses, body, t.pos, start, end)
        node = self.simple()
        self.expect(";", "文の終わり")
        return node

    def if_statement(self):
        pos = self.next().pos
        cond = self.expr()
        then, other = self.block()[0], None
        if self.take("else"):
            other = [self.if_statement()] if self.at("if") else self.block()[0]
        return s.If(cond, then, other, pos)

    def simple(self):
        t = self.next()
        if t.kind == "var":
            def one():
                n = self.expect("name", "宣言")
                return n.text, self.type() if self.take(":") else None, n.pos
            params = self.comma(one)
            self.expect(":=", "宣言した名前のあと（最初の値がいります）")
            return s.Var(params, self.comma(self.expr), t.pos)
        if t.kind == "assert":
            return self.assertion(self.condition(t.kind, t.pos), t.pos)
        if t.kind == "print":
            return s.Print(self.comma(self.expr), t.pos)
        if t.kind == "return":
            return s.Return(t.pos)
        if t.kind == "name":
            if self.at("("):
                return s.CallStmt(self.call(t), t.pos)
            targets = [self.target(t)]
            while self.take(","):
                targets.append(self.target(self.expect("name", "代入の左側")))
            op = self.expect(":=", "代入する名前のあと")
            return s.Assign(targets, self.comma(self.expr), op.pos)
        raise LogiError(f"ここに「{t.text}」は書けません", t.pos)

    def target(self, name):
        """代入の左側: 名前か、配列の1つの要素。"""
        node = s.Name(name.text, name.pos)
        if self.take("["):
            node = s.Index(node, self.expr(), name.pos)
            self.expect("]", "要素の番号のあと")
        return node

    # --- 式（結びつきの弱い順）---
    def expr(self):
        left = self.logic()
        if self.at("==>"):
            op = self.next()
            return s.Binary(op.text, left, self.expr(), op.pos)
        return left

    def logic(self):
        left, first = self.comparison(), None
        while self.at("&&", "||"):
            op = self.next()
            first = first or op.text
            if op.text != first:
                raise LogiError("&& と || を混ぜるときは、括弧で順番を示します", op.pos)
            left = s.Binary(op.text, left, self.comparison(), op.pos)
        return left

    def comparison(self):
        operands, ops = [self.sum()], []
        while self.at("==", "!=", "<", "<=", ">", ">="):
            op = self.next()
            ops.append((op.text, op.pos))
            kinds = {o for o, _ in ops}
            if len(ops) > 1 and not (kinds <= UP or kinds <= DOWN):
                raise LogiError("続けて書ける比較は、< <= == だけ、または > >= == だけです", op.pos)
            operands.append(self.sum())
        return s.Compare(operands, ops, ops[0][1]) if ops else operands[0]

    def _left(self, sub, *ops):
        left = sub()
        while self.at(*ops):
            op = self.next()
            left = s.Binary(op.text, left, sub(), op.pos)
        return left

    def sum(self):
        return self._left(self.product, "+", "-")

    def product(self):
        return self._left(self.unary, "*", "/", "%")

    def unary(self):
        if self.at("-", "!"):
            op = self.next()
            return s.Unary(op.text, self.unary(), op.pos)
        return self.postfix()

    def postfix(self):
        """a[i]、a[lo..hi]、a[i := v]。続けて書ける。"""
        node = self.atom()
        while self.at("["):
            pos = self.next().pos
            low = None if self.at("..") else self.expr()
            if self.take(".."):
                node = s.Slice(node, low, None if self.at("]") else self.expr(), pos)
            elif self.take(":="):
                node = s.Update(node, low, self.expr(), pos)
            else:
                node = s.Index(node, low, pos)
            self.expect("]", "角括弧の終わり")
        return node

    def range(self):
        name = self.expect("name", "範囲")
        self.expect(":", "範囲の名前のあと")
        low = self.sum()
        self.expect("..", "範囲の始めと終わりの間")
        return s.Range(name.text, low, self.sum(), name.pos)

    def call(self, name):
        self.next()
        args = [] if self.at(")") else self.comma(self.expr)
        self.expect(")", "呼び出しの終わり")
        return s.Call(name.text, args, name.pos)

    def braced(self):
        self.expect("{", "式の前")
        e = self.expr()
        self.expect("}", "式のあと")
        return e

    def atom(self):
        t = self.next()
        if t.kind == "number":
            return s.Num(t.text, t.pos)
        if t.kind in ("true", "false"):
            return s.Bool(t.kind == "true", t.pos)
        if t.kind == "name":
            return self.call(t) if self.at("(") else s.Name(t.text, t.pos)
        if t.kind == "op" and t.text == "(":
            e = self.expr()
            self.expect(")", "括弧の終わり")
            return e
        if t.kind == "if":
            cond, then = self.expr(), self.braced()
            self.expect("else", "式の中の条件")
            other = self.atom() if self.at("if") else self.braced()
            return s.IfExpr(cond, then, other, t.pos)
        if t.kind == "op" and t.text == "[":
            items = [] if self.at("]") else self.comma(self.expr)
            self.expect("]", "配列の終わり")
            return s.Array(items, t.pos)
        if t.kind == "op" and t.text == "|":
            e = self.expr()
            self.expect("|", "配列の長さの終わり")
            return s.Length(e, t.pos)
        if t.kind == "contents":
            self.expect("(", f"「{t.text}」のあと")
            e = self.expr()
            self.expect(")", "括弧の終わり")
            return s.Contents(e, t.pos)
        if t.kind in ("forall", "exists"):
            return s.Quantifier(t.kind, self.comma(self.range), self.braced(), t.pos)
        raise LogiError(f"式が必要ですが、「{t.text}」があります", t.pos)


def parse(source, table=None):
    parser = Parser(source, table)
    try:
        return parser.program()
    except RecursionError:
        raise LogiError("入れ子が深すぎます", parser.tok.pos) from None
