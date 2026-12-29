"""最小版の構文解析器に、文で書く条件（`: 文.`）を足したもの。

条件は、これまでどおり式で書いても、コロンのあとに文で書いて「.」で終えてもよい。どちらも、終わりに印を置ける。
"""

import re

from .. import keywords, parser
from .. import syntax as s
from ..errors import LogiError
from . import sentence

TOKEN = re.compile(parser.TOKEN.pattern.replace("[-+*/%", "[-.+*/%"), re.VERBOSE)


class TrialParser(parser.Parser):
    def __init__(self, source, table=None, types=(), made=(), taken=()):
        """types・made・taken: 文だけを読むとき、プログラムで作った型（s.Data）、関数（s.Function）、もう使ってある名前。"""
        self.in_sentence = False
        super().__init__(source, table, TOKEN)
        self.forms = self.forms | {f.name for d in types for f in d.forms}
        self.taken = {t.text for t in self.tokens if t.kind == "name"} | set(taken)      # 文から作る番号に、使わない名前
        self.adjectives = {f.name for f in made if len(f.params) == 1 and f.result == "bool"} | set(self.one_condition())

    def one_condition(self):
        """引数が1つで、結果が真偽の関数の名前。「x pio 名前」「epule 名前 numa inute a …」のように、形容詞として使える。"""
        t = self.tokens
        for i, x in enumerate(t):
            if x.kind == "function" and t[i + 1].kind == "name" and t[i + 2].text == "(":
                end = next((j for j in range(i, len(t)) if t[j].text == ")"), len(t))
                if [y.text for y in t[i:end]].count(":") == 1 and [y.kind for y in t[end + 2:end + 3]] == ["bool"]:
                    yield t[i + 1].text

    # --- 条件 ---
    def condition(self, kind, pos):
        if not self.take(":"):
            return super().condition(kind, pos)
        first = self.i
        expr = self.marked(kind, pos, self.sentence(), first)
        self.expect(".", "文の終わり")
        return expr

    def statement(self):
        if self.at("assert") and self.tokens[self.i + 1].text == ":":
            t = self.next()
            return self.assertion(self.condition("assert", t.pos), t.pos)
        return super().statement()

    # --- 文 ---
    def sentence(self):
        first, tokens = self.tok, []
        while (self.tok.text != "." or self.tok.kind == "dot") and self.tok.kind != "mark":
            t = self.tok
            if t.kind not in ("name", "number", "decimal", "letter", "string", "int", "char", "real", "op", "if", "true", "false", "forall", "exists", "contents") or t.text in ("{", "}", ";", ":"):
                raise LogiError("文の終わりの「.」がありません", t.pos)
            if tokens and tokens[-1][0] in ("epule", "MADE", "pio") and t.kind in ("int", "char", "real") and self.tokens[self.i + 1].text == "inute":
                tokens.append(("THING", self.next().kind))                             # epule numa inute sa …（sa の中のすべての数は…）
            elif t.text in self.adjectives and self.tokens[self.i + 1].text != "(" and tokens and tokens[-1][0] in ("pio", "epule"):
                tokens.append(("MADE", self.next()))
            elif t.text in ("tipe", "ekoe", "eme") and t.text not in self.forms and tokens and tokens[-1][0] == "pio":
                tokens.append((t.text, self.next().text))
            elif t.text in self.forms and tokens and tokens[-1][0] == "pio":           # a pio eme（a は空だ）
                tokens.append(("FORM", self.next().text))
            elif t.text == "," and self.tokens[self.i + 1].text in ("e", "o") and not any(k in ("ipu", "pote") for k, _ in tokens):
                self.next()                                                            # 「〜, e 〜」「〜, o 〜」のコンマ。ipu・pote の文では、コンマに区切りの役目があるので飛ばさない
            elif t.text in sentence.WORDS or t.text == ",":
                tokens.append((self.next().text, t.text))
            elif t.kind in ("forall", "exists"):
                tokens.append(({"forall": "epule", "exists": "alo"}[t.kind], self.next().text))
            elif t.kind == "if":
                tokens.append(("ipu", self.next().text))
            elif t.kind in ("true", "false"):
                tokens.append(({"true": "tulue", "false": "lone"}[t.kind], self.next().text))
            else:
                self.in_sentence = True
                try:
                    term = self.sum()
                    if self.take(".."):
                        tokens.append(("RANGE", (term, self.sum())))
                    else:
                        tokens.append(("TERM", term))
                finally:
                    self.in_sentence = False
        self.last_sentence = tokens
        found = sentence.readings(tokens, sentence.DECIDED)
        if len(found) != 1:
            odd = next((b for (k, _), (j, b) in zip(tokens, tokens[1:]) if k == j == "TERM" and isinstance(b, s.Name)), None)      # 値が2つ並ぶ: 知らない語
            why = f"。「{odd.name}」の前後が、つながりません（「または」は o、「かつ」は e）" if odd else ""
            raise LogiError("この文は、条件の文として読めません" + why if not found else f"この文は、{len(found)}通りに読めます", first.pos)
        return sentence.named(found[0], self.taken)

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
    p = TrialParser(source, table or keywords.load())
    try:
        program = p.program()
    except RecursionError:
        raise LogiError("入れ子が深すぎます", p.tok.pos) from None
    for name, pos in names(program):
        if name in sentence.RESERVED:
            raise LogiError(f"「{name}」は、条件の文で使う語なので、名前にできません", pos)
    return program
