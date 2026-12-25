"""最小版の構文解析器に、文で書く条件（`: 文.`）と、確かさの印を足したもの。

条件は、これまでどおり式で書いても、コロンのあとに文で書いて「.」で終えてもよい。どちらも、終わりに印を置ける。
"""

import csv
import re
from dataclasses import dataclass
from pathlib import Path

from .. import keywords, parser
from .. import syntax as s
from ..errors import LogiError, Pos
from . import sentence

MARKS = Path(__file__).resolve().parent / "marks.csv"
TOKEN = re.compile(parser.TOKEN.pattern.replace("[-+*/%", "[-.+*/%"), re.VERBOSE)


def load_marks():
    with MARKS.open(newline="", encoding="utf-8") as f:
        return {r["status"]: r["word"] for r in csv.DictReader(f)}


@dataclass
class Condition:
    """印の付く条件。claim は書き手が書いた印（なければ None）。"""
    kind: str                 # requires / ensures / invariant / assert
    expr: object
    pos: Pos                  # キーワードの位置
    item: str                 # どの手順・関数にあるか
    claim: str | None
    claim_pos: Pos | None
    end: Pos                  # 印を差し込む場所（条件の最後の文字のすぐあと）
    text: str                 # 書かれた条件（印を除く）


class Assume(s.Assert):
    """確認する条件のうち、書き手が「仮定」の印をつけたもの。証明せずに使う。"""


class TrialParser(parser.Parser):
    def __init__(self, source, table=None):
        self.source = source.splitlines()
        self.marks = load_marks()
        self.conditions = []
        self.item = None
        self.in_sentence = False
        super().__init__(source, table, TOKEN)

    def method(self):
        self.item = self.tokens[self.i + 1].text
        return super().method()

    def function(self):
        self.item = self.tokens[self.i + 1].text
        return super().function()

    # --- 条件 ---
    def condition(self, kind, pos):
        start = self.i + 1 if self.at(":") else self.i
        is_sentence = bool(self.take(":"))
        expr = self.sentence() if is_sentence else self.expr()
        last = self.tokens[self.i - 1]
        words = [t for t in self.tokens[start:self.i]]
        claim = claim_pos = None
        if self.tok.kind == "name" and self.tok.text in self.marks.values():
            t = self.next()
            claim, claim_pos = next(k for k, w in self.marks.items() if w == t.text), t.pos
        if is_sentence:
            self.expect(".", "文の終わり")
        if claim == "assumed" and kind in ("ensures", "invariant"):
            raise LogiError(f"「{self.table[kind]}」の条件は、仮定にはできません。証明しないで使う条件は、"
                            f"{self.table['assert']} に「{self.marks['assumed']}」をつけて書きます", claim_pos)
        end = Pos(last.pos.line, last.pos.col + len(last.text))
        self.conditions.append(Condition(kind, expr, pos, self.item, claim, claim_pos, end,
                                         " ".join(t.text for t in words)))
        return expr

    def statement(self):
        if self.at("assert"):
            t = self.next()
            is_sentence = self.at(":")
            expr = self.condition("assert", t.pos)
            if not is_sentence:
                self.expect(";", "文の終わり")
            return (Assume if self.conditions[-1].claim == "assumed" else s.Assert)(expr, t.pos)
        return super().statement()

    # --- 文 ---
    def sentence(self):
        first, tokens = self.tok, []
        ends = {".", *self.marks.values()}
        while self.tok.text not in ends:
            t = self.tok
            if t.kind not in ("name", "number", "op", "if", "true", "false") or t.text in ("{", "}", ";", ":"):
                raise LogiError("文の終わりの「.」がありません", t.pos)
            if t.text in sentence.WORDS or t.text == ",":
                tokens.append((self.next().text, t.text))
            elif t.kind == "if":
                tokens.append(("ipu", self.next().text))
            elif t.kind in ("true", "false"):
                tokens.append(({"true": "tulue", "false": "lone"}[t.kind], self.next().text))
            else:
                self.in_sentence = True
                try:
                    tokens.append(("TERM", self.sum()))
                finally:
                    self.in_sentence = False
        self.last_sentence = tokens
        found = sentence.readings(tokens, sentence.DECIDED)
        if len(found) != 1:
            raise LogiError("この文は、条件の文として読めません" if not found else f"この文は、{len(found)}通りに読めます", first.pos)
        return found[0]

    def atom(self):
        """文の中では、数詞（ni、pa kupulu など）も数として読む。"""
        t = self.tok
        if self.in_sentence and t.text in sentence.DIGITS:
            words = []
            while self.tok.text in sentence.DIGITS or self.tok.text in sentence.UNITS:
                words.append(self.next().text)
            value = sentence.numeral(words)
            if value is None:
                raise LogiError(f"数詞の並び「{' '.join(words)}」は、数として読めません", t.pos)
            return s.Num(str(value), t.pos)
        return super().atom()


def names(program):
    """変数・引数・結果・関数の名前と位置。"""
    def inside(body):
        for st in body:
            if isinstance(st, s.Var):
                yield from ((n, pos) for n, _, pos in st.params)
            for part in ("then", "other", "body"):
                yield from inside(getattr(st, part, None) or [])
    for item in program.items:
        yield from ((p.name, p.pos) for p in item.params)
        if isinstance(item, s.Function):
            yield item.name, item.pos
        else:
            yield from ((p.name, p.pos) for p in item.results)
            yield from inside(item.body)


def parse(source, table=None):
    """(構文木, 条件の一覧)。条件は、書かれた順。"""
    p = TrialParser(source, table or keywords.load())
    try:
        program = p.program()
    except RecursionError:
        raise LogiError("入れ子が深すぎます", p.tok.pos) from None
    reserved = sentence.RESERVED | set(p.marks.values())
    for name, pos in names(program):
        if name in reserved:
            raise LogiError(f"「{name}」は、条件の文や印で使う語なので、名前にできません", pos)
    return program, p.conditions
