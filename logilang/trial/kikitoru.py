"""決まった言い方の日本語を、条件として読む（聞き取る）。nihongo.py の読み返しの、逆向き。

  sa の中のどの値も、0 より大きい。   →   epule i: 0..|sa| { sa[i] > 0 }   →   epule numa inute sa pio moli lase tanute ni

読み方は文と同じで、表（規則の一覧）から作れる木を全部作って数える。1つに決まらない文は、読まずに返す。
自由な日本語は読めない。読めるのは、EXAMPLES のような言い方だけ。
"""

import re
import string
from dataclasses import replace

from .. import syntax as s
from ..errors import LogiError, Pos
from ..invariants import NOWHERE
from . import sentence
from .parser import TrialParser, names

STANDS = {"x": "ila_pa_pa", "y": "ila_pa_to", "z": "ila_pa_te", "w": "ila_pa_ku"}      # 日本語の x, y は Logi の名前に使えない字なので、置きかえて読む
LITERAL = r"""'(?:\\.|[^'\\])'|"(?:\\.|[^"\\])*\""""                                               # 文字と文字列
HALF = {ord(c) + 0xFEE0: c for c in "0123456789" + string.ascii_letters}                         # 全角の数字と英字
# 読み飛ばす字と、同じ意味の言い方をそろえるための書きかえ（上から順に当てる）
SAME = [
    (r"、", " "), (r"[。．]$", ""), (r"（同じ値が続いてもよい）", ""), (r"(である|です|だ)$", ""),
    (r"小さい順に並んでいて ?同じ値はない", "狭義昇順"), (r"大きい順に並んでいて ?同じ値はない", "狭義降順"),
    (r"(?:小さい順|昇順)(?:に並んでいる|に並ぶ)?", "昇順"), (r"(?:大きい順|降順)(?:に並んでいる|に並ぶ)?", "降順"),
    (r"順番を見なければ ?中身が", "中身が"), (r"すべて違う値", "全部違う"),
    (r" ?の(?:中の)?(?:値|要素|数|文字)は ?(?:すべて|全部|どれも) ?違う", " は 全部違う"), (r"(?:すべて|どれも) ?違う", "全部違う"),
    (r"([A-Za-z_][A-Za-z0-9_]*) ?な(?:値|要素|数|文字)(?:も|は ?(?:すべて|全部|どれも)) ?", r"\1 な値も "),
    (r"の(?:中の)?(?:値|要素|数|文字)[はが] ?(?:すべて|全部|どれも) ?", "の中のどの値も "), (r"(?:すべての|どの)(?:値|要素|数|文字)[はも]", "どの値も "),
    (r"(?:すべての|どの)(?:値|要素|数|文字)より(?:も)?", "どの値より"), (r"(?:すべての|どの)(?:要素|数|文字)", "どの値"), (r"ある(?:要素|数|文字)", "ある値"),
    (r"([A-Za-z_][A-Za-z0-9_]*) ?の(?:最初|はじめ)の(?:値|要素|数|文字)", r"\1[0]"), (r"([A-Za-z_][A-Za-z0-9_]*) ?の最後の(?:値|要素|数|文字)", r"\1[|\1| - 1]"),
    (r"([A-Za-z0-9_]+(?:\[[^\]]*\])?) ?の(?:長さ|個数)", r"|\1|"),
    (r"(^|[ぁ-ん」] ?)([A-Za-z0-9_]+(?:\[[^][]*\])?|\([^()]*\)|\|[^|]*\|) ?の ?(\d+) ?倍", r"\1\3 * (\2)"),
    (r"の?とき ?(?:そのとき)?だけ|の?ときに限る", "のとき限り"), (r"の?ときは|の?とき(?= |$)|なら(?!ば)", "ならば"), (r"(^|「 ?|についても ?)もし ?", r"\1"),      # 「A、かつ、もし B なら C」は、どこからどこまでが前提か分からないので、断る
    (r"([A-Za-z_][A-Za-z0-9_]*) ?に(?:は)? ?(?:重複(?:が|は)ない|同じ(?:値|要素|数|文字)(?:が|は)ない)", r"\1 は 全部違う"),
    (r"([A-Za-z_][A-Za-z0-9_]*) ?(?:の中)?に(?:は)? ?([^\sぁ-ん一-龠]+) ?[がは] ?(ある|ない|含まれる|含まれている|含まれない|含まれていない|入っている|入っていない)(?= |$|なら|の?とき)", r"\2 は \1 の中に \3"),
    (r" ?の(?:中の|中で)? ?(?:最大|いちばん大きい|一番大きい)(?:の?値|の?要素|の?数)?(?=$| )", " の最大"), (r" ?の(?:中の|中で)? ?(?:最小|いちばん小さい|一番小さい)(?:の?値|の?要素|の?数)?(?=$| )", " の最小"),
    (r"を逆(?:順)?にしたもの", "の逆順"),
    (r"(?:と)?等しい|と同じ値|と同じである", "と同じ"), (r"空でない|空じゃない", "空ではない"),
    (r"含まれている|含まれる|入っている", "ある"), (r"含まれていない|含まれない|入っていない", "ない"),
]
WORDS = sorted(["は", "が", "も", "と", "の中の", "の中に", "あり", "なく", "か", "どの値より", "な値も", "どの値", "ある値", "どの番号", "ある番号", "についても", "について", "より", "小さい", "大きい", "小さく", "大きく", "以上で", "以下で", "以上", "以下", "未満の", "未満で", "未満",
                "と同じ", "と違う", "ある", "ない", "空ではない", "空", "真", "偽", "かつ", "または", "ならば", "なのは", "のとき限り", "ではない", "「", "」", "の逆順", "の最大", "の最小", "偶数", "奇数", "中身が", "同じ", "違う",
                "昇順", "降順", "狭義昇順", "狭義降順", "全部違う", "はじめから", "終わりまで", "番号", "から", "の手前まで", "の", "いつも成り立つ", "決して成り立たない"], key=len, reverse=True)
EXAMPLES = """x は 5 より大きい。
x は 5 以上。
x は 0 以上で、10 より小さい。
x は 5 と同じ。
x は 0 ではない。
x は 0 か 1。
x は偶数。
x は y の 2 倍。
x は sa の中にある。
x は sa の中にない。
x は sa の中にあり、su の中にない。
x は、sa の中のどの値よりも大きい。
x は、sa の最大の値。
x は、sa の最小の値。
sa は空。
sa は空ではない。
sa は小さい順に並んでいる。
sa は大きい順に並んでいて、同じ値はない。
sa の値は、すべて違う。
sa の値は、すべて 0 より大きい。
sa の中のある値が 0 より小さい。
sa の値は、すべて su の中にある。
sa の中のどの値 x についても、x は su の中にない。
sa と su は、中身が同じ。
sa の長さは su の長さと同じ。
sa の最初の値は 0。
sa の最後の値は 0。
sa は、su を逆順にしたもの。
sa のはじめから番号 ila の手前までは、小さい順に並んでいる。
sa の番号 ila から終わりまでの値は、すべて 0 以上。
0 以上 sa の長さ未満のどの番号 i についても、sa[i] は su[i] と同じ。
x は 0 より大きい、かつ、y は 0 より大きい。
x は 0 と同じ、または、y は 0 と同じ。
もし x が 0 より大きいなら、y は 1。
leta_ila が真なのは、x が 0 より大きいときだけ。""".split("\n")


def near(text):
    """text に似た言い方の例を、3つまで。2文字ずつの重なりで選ぶ。"""
    pairs = lambda t: {t[k:k + 2] for k in range(len(t) - 1) if JAPANESE.search(t[k:k + 2])}      # noqa: E731
    mine = pairs(re.sub(r"[、。\s]", "", text))
    scored = [(len(mine & (its := pairs(re.sub(r"[、。\s]", "", e)))) / len(mine | its), e) for e in EXAMPLES if mine | pairs(e)]
    return [e for score, e in sorted(scored, key=lambda x: -x[0])[:3] if score > 0]


def pieces(text, parser):
    """日本語の文 → [(種類, 値)]。"""
    kept = []                                                                          # 文字と文字列（'、' など）の中は、書きかえない。印に置きかえておき、式を読むときに戻す

    def keep(m):
        kept.append(m[0])
        return f"'{chr(0xE000 + len(kept) - 1)}'"
    text = re.sub(LITERAL, keep, text).translate(HALF)
    for old, new in SAME:
        text = re.sub(old, new, text)
    out, i = [], 0
    while i < len(text):
        if text[i].isspace():
            i += 1
            continue
        if (word := next((w for w in WORDS if text.startswith(w, i)), None)) is not None:
            out.append((word, word))
            i += len(word)
            continue
        m = re.compile(r"(?:'[^']'|\"[^\"]*\"|[A-Za-z0-9_+\-*/%()\[\]|., ])+").match(text, i)
        if m is None:
            raise LogiError(f"「{text[i:i + 12]}」のところが読めません", NOWHERE)
        out.append(("TERM", parser(re.sub("'([\ue000-\uf8ff])'", lambda m: kept[ord(m[1]) - 0xE000], m[0].strip()))))
        i = m.end()
    return out


def _compare(op):
    return lambda x, y: s.Compare([x, y], [(op, x.pos)], x.pos)


def _all(kind, array, holds):
    """array の中のどの値（ある値）についても、holds。"""
    n = sentence._free(array, *holds.terms)[0]
    whole, low, high = sentence._span(array)
    return s.Quantifier(kind, [s.Range(n, low, high, array.pos)], holds.of(s.Index(whole, s.Name(n, array.pos), array.pos)), array.pos)


def _named(kind, array, name, body):
    """「どの値 x についても、…」。x を、配列の中の値に置きかえる。"""
    n = sentence._free(array, body)[0]
    whole, low, high = sentence._span(array)
    cell = s.Index(whole, s.Name(n, array.pos), array.pos)
    return s.Quantifier(kind, [s.Range(n, low, high, array.pos)], swapped(body, name.name, cell), array.pos)


def swapped(e, name, new):
    if isinstance(e, (list, tuple)):
        return type(e)(swapped(x, name, new) for x in e)
    if isinstance(e, s.Name) and e.name == name:
        return new
    if not hasattr(e, "__dataclass_fields__"):
        return e
    return replace(e, **{f: swapped(getattr(e, f), name, new) for f in e.__dataclass_fields__ if f != "pos"})


def _ordered(op, strict):
    def build(a, *_):
        i, u = sentence._free(a)
        whole, low, high = sentence._span(a)
        first, second = s.Name(i, a.pos), s.Name(u, a.pos)
        return s.Quantifier("forall", [s.Range(i, low, high, a.pos), s.Range(u, s.Binary("+", first, s.Num("1", a.pos), a.pos), high, a.pos)],
                            s.Compare([s.Index(whole, first, a.pos), s.Index(whole, second, a.pos)], [(op, a.pos)], a.pos), a.pos)
    return build


def _between(op, x, y, rest):
    """x は、y 以上で、z より小さい → y <= x < z。"""
    back = {">=": "<=", ">": "<"}.get(op)
    if back and isinstance(rest, s.Compare) and len(rest.ops) == 1 and rest.ops[0][0] in ("<", "<=") and rest.operands[0] is x:
        return s.Compare([y, x, rest.operands[1]], [(back, x.pos), rest.ops[0]], x.pos)
    return s.Binary("&&", _compare(op)(x, y), rest, x.pos)


def _rest(x, left):
    """x を 2 で割った余りが left。"""
    return _compare("==")(s.Binary("%", x, s.Num("2", x.pos), x.pos), s.Num(left, x.pos))


def _reversed(x, y):
    i = sentence._free(x, y)[0]
    n, here = s.Length(y, y.pos), s.Name(i, x.pos)
    back = s.Binary("-", s.Binary("-", n, s.Num("1", x.pos), x.pos), here, x.pos)
    return s.Binary("&&", _compare("==")(s.Length(x, x.pos), n),
                    s.Quantifier("forall", [s.Range(i, s.Num("0", x.pos), n, x.pos)], _compare("==")(s.Index(x, here, x.pos), s.Index(y, back, x.pos)), x.pos), x.pos)


def _not(e):
    return s.Unary("!", e, e.pos)


H = sentence._Holds
SAME_AS = lambda x: x      # noqa: E731
RULES = [("TEXT", ["ANY"], SAME_AS), ("ANY", ["OR"], SAME_AS), ("ANY", ["OR", "ならば", "ANY"], lambda a, _, b: s.Binary("==>", a, b, a.pos)),
         ("ANY", ["TRUTH", "なのは", "OR", "のとき限り"], lambda a, _, b, __: s.Compare([a, b], [("==", a.pos)], a.pos)),
         ("TRUTH", ["ONE"], SAME_AS),          ("OR", ["OR", "または", "AND"], lambda a, _, b: s.Binary("||", a, b, a.pos)), ("OR", ["AND"], SAME_AS),
         ("AND", ["AND", "かつ", "ONE"], lambda a, _, b: s.Binary("&&", a, b, a.pos)), ("AND", ["ONE"], SAME_AS),
         ("ONE", ["「」"], SAME_AS), ("ONE", ["「」", "ではない"], lambda e, _: _not(e)),
         ("ONE", ["X", "は", "IS"], lambda x, _, h: h.of(x)), ("ONE", ["X", "が", "IS"], lambda x, _, h: h.of(x)), ("ONE", ["いつも成り立つ"], lambda _: s.Bool(True, NOWHERE)),
         ("X", ["TERM"], SAME_AS), ("X", ["PART"], SAME_AS),
         # 配列の一部
         ("PART", ["TERM", "の", "はじめから", "番号", "TERM", "の手前まで"], lambda a, _, __, ___, k, ____: s.Slice(a, None, k, a.pos)),
         ("PART", ["TERM", "の", "番号", "TERM", "から", "終わりまで"], lambda a, _, __, k, *___: s.Slice(a, k, None, a.pos)),
         ("PART", ["TERM", "の", "番号", "TERM", "から", "番号", "TERM", "の手前まで"], lambda a, _, __, k, ___, ____, m, _____: s.Slice(a, k, m, a.pos)),
         # すべて・ある
         ("QUANT", ["X", "の中の", "どの値", "TERM", "についても", "ANY"], lambda a, _, __, x, ___, body: _named("forall", a, x, body)),
         ("QUANT", ["X", "の中の", "ある値", "TERM", "について", "ANY"], lambda a, _, __, x, ___, body: _named("exists", a, x, body)),
         ("QUANT", ["TERM", "以上", "TERM", "未満の", "どの番号", "TERM", "についても", "ANY"], lambda l, _, h, __, ___, i, ____, body: s.Quantifier("forall", [s.Range(i.name, l, h, l.pos)], body, l.pos)),
         ("QUANT", ["TERM", "以上", "TERM", "未満の", "ある番号", "TERM", "について", "ANY"], lambda l, _, h, __, ___, i, ____, body: s.Quantifier("exists", [s.Range(i.name, l, h, l.pos)], body, l.pos)),
         ("ANY", ["QUANT"], SAME_AS),
         ("ONE", ["X", "の中の", "TERM", "な値も", "IS"], lambda a, _, f, __, h: _all("forall", a, H(lambda x: s.Binary("==>", _compare("==")(x, f), h.of(x), x.pos), *h.terms))),
         ("ONE", ["X", "の中の", "どの値", "も", "IS"], lambda a, _, __, ___, h: _all("forall", a, h)),
         ("ONE", ["X", "の中の", "ある値", "が", "IS"], lambda a, _, __, ___, h: _all("exists", a, h)),
         ("ONE", ["X", "と", "X", "は", "中身が", "同じ"], lambda a, _, b, *__: s.Compare([s.Contents(a, a.pos), s.Contents(b, b.pos)], [("==", a.pos)], a.pos)),
         ("ONE", ["X", "と", "X", "は", "中身が", "違う"], lambda a, _, b, *__: s.Compare([s.Contents(a, a.pos), s.Contents(b, b.pos)], [("!=", a.pos)], a.pos))]
for word, op, strict in (("昇順", "<=", False), ("降順", ">=", False), ("狭義昇順", "<", True), ("狭義降順", ">", True), ("全部違う", "!=", True)):
    RULES.append(("ONE", ["X", "は", word], _ordered(op, strict)))
RULES.append(("ONE", ["X", "の中の", "どの値", "も", "全部違う"], _ordered("!=", True)))
for words, op in ((["と同じ"], "=="), (["と違う"], "!="), (["より", "小さい"], "<"), (["より", "大きい"], ">"), (["以上"], ">="), (["以下"], "<="), (["未満"], "<")):
    RULES.append(("IS", ["TERM", *words], lambda y, *_, op=op: H(lambda x: _compare(op)(x, y), y)))
for words, op in ((["以上で"], ">="), (["以下で"], "<="), (["より", "大きく"], ">"), (["より", "小さく"], "<"), (["未満で"], "<")):
    RULES.append(("IS", ["TERM", *words, "IS"], lambda y, *r, op=op: H(lambda x: _between(op, x, y, r[-1].of(x)), y, *r[-1].terms)))
for word, op in (("の最大", ">="), ("の最小", "<=")):                          # 中にあって、どの値以上（以下）
    RULES.append(("IS", ["X", word], lambda a, *_, op=op: H(lambda x: s.Binary("&&", sentence._inside(x, a), _all("forall", a, H(lambda one: _compare(op)(x, one), x)), x.pos), a)))
for word, op in (("大きい", ">"), ("小さい", "<")):
    RULES.append(("IS", ["X", "の中の", "どの値より", word], lambda a, *_, op=op: H(lambda x: _all("forall", a, H(lambda one: _compare(op)(x, one), x)), a)))
RULES += [("IS", ["TERM", "ではない"], lambda y, _: H(lambda x: _compare("!=")(x, y), y)), ("IS", ["TERM", "か", "TERM"], lambda y, _, z: H(lambda x: s.Binary("||", _compare("==")(x, y), _compare("==")(x, z), x.pos), y, z)),
          ("IS", ["X", "の中に", "あり", "IS"], lambda b, _, __, h: H(lambda x: s.Binary("&&", sentence._inside(x, b), h.of(x), x.pos), b, *h.terms)),
          ("IS", ["X", "の中に", "なく", "IS"], lambda b, _, __, h: H(lambda x: s.Binary("&&", _not(sentence._inside(x, b)), h.of(x), x.pos), b, *h.terms)),
          ("IS", ["PART", "と同じ"], lambda y, _: H(lambda x: _compare("==")(x, y), y)), ("IS", ["PART"], lambda y: H(lambda x: _compare("==")(x, y), y)),
          ("IS", ["偶数"], lambda _: H(lambda x: _rest(x, "0"))), ("IS", ["奇数"], lambda _: H(lambda x: _not(_rest(x, "0")))),
          ("IS", ["TERM", "の逆順"], lambda y, _: H(lambda x: _reversed(x, y), y)), ("IS", ["TERM", "の逆順", "と同じ"], lambda y, *_: H(lambda x: _reversed(x, y), y)),
          ("IS", ["TERM"], lambda y: H(lambda x: _compare("==")(x, y), y)), ("IS", ["X", "の中に", "ある"], lambda b, *_: H(lambda x: sentence._inside(x, b), b)), ("IS", ["X", "の中に", "ない"], lambda b, *_: H(lambda x: _not(sentence._inside(x, b)), b)),
          ("IS", ["空"], lambda _: H(lambda x: sentence.EMPTY(x))), ("IS", ["空ではない"], lambda _: H(lambda x: _compare(">")(s.Length(x, x.pos), s.Num("0", x.pos)))),
          ("IS", ["真"], lambda _: H(lambda x: x)), ("IS", ["偽"], lambda _: H(_not))]


def adjectives(e, made):
    """「x は lula」の lula が、自分で作った条件（引数が1つ）の名前なら、lula(x) にする。"""
    if isinstance(e, (list, tuple)):
        return type(e)(adjectives(x, made) for x in e)
    if not hasattr(e, "__dataclass_fields__"):
        return e
    if isinstance(e, s.Compare) and len(e.ops) == 1 and e.ops[0][0] in ("==", "!=") and isinstance(e.operands[1], s.Name) and e.operands[1].name in made:
        said = s.Call(e.operands[1].name, [e.operands[0]], e.pos)
        return said if e.ops[0][0] == "==" else _not(said)
    return replace(e, **{f: adjectives(getattr(e, f), made) for f in e.__dataclass_fields__ if f != "pos"})


def understand(text, term, pos, made=()):
    """日本語の文 → 条件。term: 計算の式を読む関数。made: 形容詞として使える、自分で作った条件の名前。"""
    try:
        return understood(text, term, pos, made)
    except LogiError as e:
        hint = " 「すべて」か「ある値が」かを書いてください。" if re.search(r"の(?:中の)?(?:値|要素|数|文字)[はが](?! ?(?:すべて|全部|どれも))", text) and not re.search("すべて|どの|ある(?:値|要素|数|文字)|最初|最後", text) else ""
        raise LogiError(f"この日本語は、条件として読めません（{e.message}）。{hint}近い言い方: " + " ／ ".join(near(text)), pos) from None


def understood(text, term, pos, made):
    tokens = pieces(text, lambda t: term(re.sub(LITERAL + r"|\b[xyzw]\b", lambda m: STANDS.get(m[0], m[0]), t)))
    levels = [[]]
    for kind, value in tokens:                                                         # 「」の中は、先に1つの条件にまとめる
        if kind == "「":
            levels.append([])
        elif kind == "」" and len(levels) > 1:
            inner = levels.pop()
            levels[-1].append(("「」", only(inner, pos)))
        else:
            levels[-1].append((kind, value))
    if len(levels) != 1:
        raise LogiError("「 と 」の数が合いません", pos)
    return adjectives(only(levels[0], pos), made)


def only(tokens, pos):
    """1つに決まる読み方。"""
    found = sentence.readings(tokens, RULES)
    if len(found) != 1:
        raise LogiError("語は読めましたが、並べ方が決まった言い方にありません" if not found else f"この日本語は、{len(found)}通りに読めます。まとまりを「」で囲んでください", pos)
    return found[0]


JAPANESE = re.compile(r"[ぁ-ん一-龠]")
ASKED = re.compile(r"(?:です|でしょう|である)?か\s*[?？。．]*\s*$")
LEAD = re.compile(r"^\s*(前もって要ること|前提|仮定|約束|結果)\s*[:：]\s*")


def to_logi(prose, program, table, words):
    """文章の中の日本語の行を、Logi の文に直す。ほかの行と、行の数は変えない。

    「前もって要ること:」（前提・仮定）で始まる行は asumu、「約束:」（結果）で始まる行と、何もつけない行は pulonu にする。
    「〜か？」で終わる行は、問い（ka?）にする。"""
    functions, out = [i for i in program.items if isinstance(i, s.Function)], []
    made = {f.name for f in functions if len(f.params) == 1 and f.result == "bool"}
    for number, line in enumerate(prose.split("\n"), 1):
        if not JAPANESE.search(line.split("//")[0]):
            out.append(line)
            continue
        pos = Pos(number, 1)
        lead = LEAD.match(line)
        mark = words["assumed" if lead and lead[1] in ("前もって要ること", "前提", "仮定") else "proven"]
        text = re.sub(r"［[^］]*］\s*$", "", line.split("//")[0][lead.end() if lead else 0:].rstrip()).strip()
        asked = not lead and ASKED.search(text)
        if asked:
            text = text[:asked.start()]

        def term(t):
            p = TrialParser(t, table, program.types, functions)
            e = p.sum()
            if p.tok.kind != "end":
                raise LogiError(f"「{t}」が、計算の式として読めません", pos)
            return e
        try:
            said = sentence.write_all(sentence.named(understand(text, term, pos, made), {n for n, _ in names(program)}))
        except sentence.NotSayable as e:
            raise LogiError(f"この条件は、Logi の文では言えません（{e}）", pos) from None
        out.append(" ".join(f"{x} ka?" if asked else f"{x} {mark}." for x in said))                 # 2つの文になる問いは、2つとも成り立つかを尋ねる
    return "\n".join(out)
