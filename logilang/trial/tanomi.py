"""自由に書いた日本語の頼みごとを、Logi の関数にする（頼み）。

  リスト内の正の数の和を返す関数を書きなさい。        →   lunaja … { totala(tuso_pa(sa, 0)) }

kikitoru.py は決まった言い方の「条件」を読む。こちらは、値を言う名詞句（「〜の和」「〜のうち最大のもの」）と、
「〜かどうか」を読む。名詞句の組み立て方の表（RULES）で、作れる読み方を全部作る。
1つに決まらない読み方は、頼んだ人が書いた例（f([1, 2]) → 3）と突き合わせて選ぶ。それでも答えの違う読み方が残れば、
どれかを選ばずに、答えが分かれる例を示して断る。使わなかった文は、必ず知らせる。大きな言語モデルは使わない。
"""

import ast
import itertools
import random
import re
import unicodedata
from dataclasses import dataclass, field

from . import keisan as k
from .keisan import FALSE, TRUE, call, comp, compare, every, index, inner, length, make, math, num, some, span

NUMBERS = {c: n for n, c in enumerate("一二三四五六七八九", 1)}


class Pred:
    """値（と番号）についての条件。None は、その型には使えない。"""
    PROBE = [make(t, "cell", 0) for t in ("int", "char", "seq<char>", "seq<int>", "bool", "seq<seq<char>>")]

    def __init__(self, holds):
        def careful(x, i):
            try:
                return holds(x, i)
            except (TypeError, AttributeError, IndexError):
                return None
        self.holds = careful
        self.key = tuple(careful(x, make("int", "at", 0)) for x in self.PROBE)

    def __call__(self, x, i):
        return self.holds(x, i)


@dataclass
class Rule:
    left: str
    items: list                  # [("種類", 名前) か ("語", {言い方})]
    build: object
    cost: float


def spread(t):
    """「(和|合計)値?」→ {和値, 和, 合計値, 合計}。"""
    out, i = [""], 0
    while i < len(t):
        if t[i] == "(":
            depth, j, last, options = 1, i + 1, i + 1, []
            while depth:
                depth += (t[j] == "(") - (t[j] == ")")
                if depth == 1 and t[j] == "|" or not depth:
                    options.append(t[last:j])
                    last = j + 1
                j += 1
            found, i = [x for o in options for x in spread(o)], j
        else:
            found, i = [t[i]], i + 1
        if i < len(t) and t[i] == "?":
            found, i = [*found, ""], i + 1
        out = [a + b for a in out for b in found]
    return set(out)


# 文の終わりの動詞の形を、辞書の形にそろえる。（辞書の形, て・た の前, ます・たい・なさい の前, 命令）
VERBS = [("返す", "返し", "返し", "返せ"), ("出す", "出し", "出し", "出せ"), ("取り出す", "取り出し", "取り出し", "取り出せ"), ("探す", "探し", "探し", "探せ"), ("足す", "足し", "足し", "足せ"), ("消す", "消し", "消し", "消せ"), ("残す", "残し", "残し", "残せ"),
         ("求める", "求め", "求め", "求めよ"), ("数える", "数え", "数え", "数えよ"), ("見つける", "見つけ", "見つけ", "見つけよ"), ("調べる", "調べ", "調べ", "調べよ"), ("教える", "教え", "教え", "教えよ"), ("並べる", "並べ", "並べ", "並べよ"), ("並べ替える", "並べ替え", "並べ替え", "並べ替えよ"), ("並び替える", "並び替え", "並び替え", "並び替えよ"),
         ("入れ替える", "入れ替え", "入れ替え", "入れ替えよ"), ("置き換える", "置き換え", "置き換え", "置き換えよ"), ("変える", "変え", "変え", "変えよ"), ("分ける", "分け", "分け", "分けよ"), ("加える", "加え", "加え", "加えよ"), ("掛ける", "掛け", "掛け", "掛けよ"), ("確かめる", "確かめ", "確かめ", "確かめよ"), ("まとめる", "まとめ", "まとめ", "まとめよ"),
         ("つなげる", "つなげ", "つなげ", "つなげよ"), ("そろえる", "そろえ", "そろえ", "そろえよ"), ("揃える", "揃え", "揃え", "揃えよ"), ("入れる", "入れ", "入れ", "入れよ"), ("得る", "得", "得", "得よ"), ("見る", "見", "見", "見よ"), ("除く", "除い", "除き", "除け"), ("取り除く", "取り除い", "取り除き", "取り除け"), ("つなぐ", "つない", "つなぎ", "つなげ"), ("選ぶ", "選ん", "選び", "選べ"), ("作る", "作っ", "作り", "作れ"), ("知る", "知っ", "知り", "知れ"),
         ("する", "し", "し", "しろ"), ("する", "し", "し", "せよ")]
ENDINGS = [(re.compile(f"(?:{te}(?:て|で)(?:ください|下さい|ほしい|欲しい|もらいたい|くれ)?|{masu}(?:ます|たい|なさい|ましょう)|{order})$"), verb) for verb, te, masu, order in sorted(VERBS, key=lambda x: -len(x[0]))]
RULES = []
SETS, PLACES, LONGEST = {}, {}, [1]       # 語の集まり → 番号、語 → それが入っている集まりの番号、いちばん長い語の長さ


def register(words):
    """語の集まりに番号を付ける。文に出てくる語を、1度に探すため。"""
    key = frozenset(words)
    if key not in SETS:
        SETS[key] = len(SETS)
        for w in key:
            PLACES.setdefault(w, []).append(SETS[key])
        LONGEST[0] = max(LONGEST[0], *map(len, key))
    return SETS[key]


WHERE = []                       # 「の中の」のような、どこの中かを言う語


TA = {verb: te + ("だ" if te[-1] == "ん" else "た") for verb, te, _, _ in VERBS}
THING = "(もの|値|数|リスト|配列|文字列|結果|残り|文|数字)"
NOT_THING = re.compile("数える|調べる|返す|知る|教える|見つける|求める|計算|表示|出力|確認|判定|探す|見る|得る")


def derived(pattern, build, cost):
    """「〜を並べる」という規則から、「〜を並べたリスト」と、何をかを言わない「並べる」を作る。"""
    for lead in ("{V}を", "{V}の", "{V}から", "{V}に"):
        if pattern.startswith(lead) and pattern[len(lead):] and not pattern.startswith(lead + "(返し") and not NOT_THING.search(pattern):
            rule("A+", pattern[len(lead):], lambda *rest: ("implicit raw", build, rest), cost + 0.55)
    if (m := re.match(r"\{V\}\((?:から|の|内の|中の|の中)[^()]*\)\??", pattern)) and not NOT_THING.search(pattern):
        rule("A+", pattern[m.end():], lambda *rest: ("implicit raw", build, rest), cost + 0.55)
    for m in [re.search(r"\(([^()]*)\)\??$", pattern) or re.search(r"[^(){}|]+$", pattern)]:
        if m is None or NOT_THING.search(pattern):
            return
        ends_ = [x for x in (m[1] if m.lastindex else m[0]).split("|") if x]
        past = [e[:-len(v)] + TA[v] for e in ends_ for v in sorted(TA, key=len, reverse=True) if e.endswith(v)][:len(ends_)]
        if past:
            rule("V", pattern[:m.start()] + "(" + "|".join(dict.fromkeys(past)) + ")" + THING, build, cost + 0.02)


def rule(left, pattern, build, cost=0.0):
    """left の読み方を1つ足す。「{V}の中の…」で始まるものは、どこの中かを言わない形も足す。"""
    for where in WHERE if left == "V" else ():
        if pattern.startswith("{V}" + where) and pattern != "{V}" + where + ALL + "{N}":
            rule(left, pattern[len("{V}" + where):], lambda *rest: ("implicit raw", build, rest), cost + 0.55)
            break
    if left in ("A", "V", "Q", "O") and "{N}" in pattern:                       # 「数」だけでなく「正の数」も
        pattern = pattern.replace("{N}", "{G}")
    if left == "A":
        derived(pattern, build, cost)
    if left == "V" and (m := re.match(r"\{V\}(の|\((?:の|内の)[^()]*\))(?=[^{])", pattern)) and "{V}" not in pattern[3:]:      # 「〜の合計」から、「合計が一番大きい行」の「合計」
        rule("K", pattern[m.end():], lambda *rest: Pred(lambda x, i: build(x, *rest)), cost)
    items = []
    for part in re.split(r"(\{[A-Z]+\+?\})", pattern):
        if part[:1] == "{":
            items.append(("sort", part[1:-1]))
        elif part:
            items.append(("word", spread(part)))
    empty = [n for n, (sort, x) in enumerate(items) if sort == "word" and "" in x]
    for n in range(len(empty) + 1):                               # 省ける語は、あるときとないときの、別の規則にする
        for without in itertools.combinations(empty, n):
            left_over = [(s, register(x - {""}) if s == "word" else x) for m, (s, x) in enumerate(items) if m not in without]
            if left_over:
                RULES.append(Rule(left, left_over, build, cost))


# ---- 部品 ----
ZERO, ONE, TWO, TEN = num(0), num(1), num(2), num(10)
plus = lambda a, b: math("+", a, b)                                                        # noqa: E731
minus = lambda a, b: math("-", a, b)                                                       # noqa: E731
times = lambda a, b: math("*", a, b)                                                       # noqa: E731
on = lambda *types: lambda f: Pred(lambda x, i: f(x) if x.type in types else None)         # noqa: E731
is_int = on("int")
is_char = on("char")
TEXT = "seq<char>"


def whole(n):
    return n.type == "int"


def absolute(x):
    return k.choose(compare("<", x, ZERO), make("int", "neg", x), x) if x.type == "int" else None


def divides(d, x):
    """x は d で割り切れる。"""
    return compare("==", math("%", x, d), ZERO) if whole(d) and whole(x) else None


def prime(x):
    return k.both(compare(">=", x, TWO), every(span(TWO, x), lambda d, i: k.no(divides(d, x)))) if whole(x) else None


def square(x):
    return some(span(ZERO, plus(x, ONE)), lambda d, i: compare("==", times(d, d), x)) if whole(x) else None


def palindrome(x):
    if x.type == "int":
        x = call("digits", absolute(x), TEN)
    return compare("==", call("reverse", x), x) if inner(x.type) else None


def within(x, a):
    """x が a の中にある。文章どうしなら、続いた部分として含まれる。"""
    if x is a:
        return None
    if inner(a.type) == x.type:
        return some(a, lambda y, i: compare("==", y, x))
    if a.type == x.type and inner(a.type) and a.type == TEXT:
        return part_of(x, a)
    return None


def part_of(x, a):
    if x is a or x.type != a.type or not inner(a.type):
        return None
    last = plus(minus(length(a), length(x)), ONE)
    return some(span(ZERO, last), lambda i, _: compare("==", cut(a, i, plus(i, length(x))), x))


def cut(a, low, high):
    return make(a.type, "cut", a, low, high) if inner(a.type) else None


def starts(x, a):
    if a.type == inner(x.type):
        return k.both(compare(">", length(x), ZERO), compare("==", index(x, ZERO), a))
    return k.both(compare(">=", length(x), length(a)), compare("==", cut(x, ZERO, length(a)), a)) if x.type == a.type and inner(a.type) else None


def ends(x, a):
    n = length(x)
    if a.type == inner(x.type):
        return k.both(compare(">", n, ZERO), compare("==", index(x, minus(n, ONE)), a))
    return k.both(compare(">=", n, length(a)), compare("==", cut(x, minus(n, length(a)), n), a)) if x.type == a.type and inner(a.type) else None


def one_of(letters):
    return is_char(lambda c: some(k.text(letters), lambda y, i: compare("==", y, c)))


def between(low, high):
    return is_char(lambda c: k.both(compare("<=", k.char(low), c), compare("<=", c, k.char(high))))


def any_of(*preds):
    def holds(x, i):
        found = [p(x, i) for p in preds]
        return None if None in found else __import__("functools").reduce(k.either, found)
    return Pred(holds)


UPPER, LOWER, DIGIT, VOWEL, SPACE = between("A", "Z"), between("a", "z"), between("0", "9"), one_of("aeiouAEIOU"), is_char(lambda c: compare("==", c, k.char(" ")))
LETTER = any_of(UPPER, LOWER)
ALNUM = any_of(UPPER, LOWER, DIGIT)
negative = lambda p: Pred(lambda x, i: (h := p(x, i)) and k.no(h))                          # noqa: E731
CONSONANT = Pred(lambda x, i: (a := LETTER(x, i)) and k.both(a, k.no(VOWEL(x, i))))
POSITIVE, NEGATIVE = is_int(lambda x: compare(">", x, ZERO)), is_int(lambda x: compare("<", x, ZERO))
EVEN, ODD = is_int(lambda x: divides(TWO, x)), is_int(lambda x: k.no(divides(TWO, x)))
PRIME, SQUARE = is_int(prime), is_int(square)
PALINDROME = Pred(lambda x, i: palindrome(x))
ANY = Pred(lambda x, i: TRUE)
INT, CHAR, WORD, ROW = is_int(lambda x: TRUE), is_char(lambda x: TRUE), on(TEXT)(lambda x: TRUE), Pred(lambda x, i: TRUE if inner(x.type) and x.type != TEXT else None)
NESTED = Pred(lambda x, i: TRUE if inner(x.type) else None)
also = lambda p, q: Pred(lambda x, i: None if (a := p(x, i)) is None or (b := q(x, i)) is None else k.both(a, b))      # noqa: E731


def keep(a, p):
    """a のうち、p であるもの。"""
    if a.type == TEXT and p(make("char", "cell", 0), None) is None:            # 文章の中の「単語」
        a = call("words", a)
    return comp(a, p) if inner(a.type) else None


def runs(a):
    """続いた部分（空でないもの）を、全部。"""
    n = length(a)
    return call("join", comp(span(ZERO, n), None, lambda i, _: comp(span(plus(i, ONE), plus(n, ONE)), None, lambda j, _: cut(a, i, j)))) if inner(a.type) else None


def pair_range(p):
    """2つの数の間（両端も入れる）。大きいほうを先に言っても同じ。"""
    a, b = two(p)
    return span(k.choose(compare("<=", a, b), a, b), plus(k.choose(compare("<=", a, b), b, a), ONE)) if a is not None and whole(a) else None


def copies(a, x):
    """a の中の、x の数。"""
    return length(comp(a, lambda y, j: compare("==", y, x))) if inner(a.type) == x.type else None


def repeated(a, test):
    """出てくる回数についての条件。"""
    return comp(a, lambda x, i: test(copies(a, x)))


def unique(a):
    """はじめて出てくるものだけ。"""
    return comp(a, lambda x, i: every(cut(a, ZERO, i), lambda y, j: compare("!=", x, y))) if inner(a.type) else None


def distinct(a):
    return every(a, lambda x, i: every(cut(a, ZERO, i), lambda y, j: compare("!=", x, y))) if inner(a.type) else None


def neighbours(a, test):
    """隣りあう2つが、いつも test。"""
    return every(a, lambda x, i: make("bool", "||", compare("==", i, ZERO), t)
                 if (t := test(index(a, minus(i, ONE)), x)) else None) if inner(a.type) else None


def total(a):
    if a.type == "seq<bool>":
        a = comp(a, None, lambda x, i: k.choose(x, ONE, ZERO))
    return call("sum", a)


def by_length(name):
    """いちばん長い（短い）もののうち、はじめのもの。"""
    def build(a):
        if not inner(inner(a.type) or ""):
            return None
        best = call(name, comp(a, None, lambda x, i: length(x)))
        return index(comp(a, lambda x, i: compare("==", length(x), best)), ZERO)
    return build


def most(a):
    """いちばん多く出てくるもののうち、はじめのもの。"""
    if not inner(a.type):
        return None
    best = call("max", comp(a, None, lambda x, i: copies(a, x)))
    return index(comp(a, lambda x, i: compare("==", copies(a, x), best)), ZERO)


def place(a, x, last=False):
    """x の番号。"""
    if inner(a.type) != x.type:
        return None
    found = comp(a, lambda y, i: compare("==", y, x), lambda y, i: i)
    return index(found, minus(length(found), ONE) if last else ZERO)


def two(p):
    """2つの値の組。"""
    return p.args if p.op == "list" and len(p.args) == 2 else (None, None)


def zipped(a, b, f):
    """同じ番号の値どうしの計算。短いほうに合わせる。"""
    if a is None or not inner(a.type) or not inner(b.type):
        return None
    n = k.choose(compare("<", length(a), length(b)), length(a), length(b))
    if inner(inner(a.type)) and inner(inner(b.type)) and inner(a.type) != TEXT:                 # 入れ子なら、中どうしも
        return comp(span(ZERO, n), None, lambda i, _: zipped(index(a, i), index(b, i), f))
    return comp(span(ZERO, n), None, lambda i, _: f(index(a, i), index(b, i)))


def fold(p, f):
    """2つ以上の値を、左から f でまとめる。"""
    return __import__("functools").reduce(lambda a, b: a and f(a, b), p.args) if p.op == "list" and p.type == "seq<int>" else None


def power2(b, i):
    return call("power", b, i)


def same_set(a, b):
    return k.both(every(a, lambda x, i: within(x, b)), every(b, lambda x, i: within(x, a))) if a.type == b.type and inner(a.type) else None


def letter(p):
    """「文字」だけなら、数字に対する英字のことが多い。"""
    return LETTER if p.key == CHAR.key else p


def between_each(a, x):
    """値の間に x を入れる。"""
    one = lambda v: v if v.type == a.type else make(a.type, "list", v)      # noqa: E731
    return call("join", comp(a, None, lambda v, i: k.choose(compare("==", i, ZERO), one(v), plus(one(x), one(v))))) if inner(a.type) in (x.type, a.type) or x.type == a.type else None


def lcm(a, b):
    return math("/", absolute(times(a, b)), call("gcd", a, b))


def digits_of(n):
    return call("digits", absolute(n), TEN) if whole(n) else None


def swapped_case(c):
    return k.choose(LOWER(c, None), call("upper", c), call("lower", c)) if c.type == "char" else None


def each(a, f):
    return comp(a, None, lambda x, i: f(x)) if inner(a.type) else None


def deep(a, f):
    """文字ごとの計算。配列の中の文章にも使う。"""
    return each(a, f) if inner(a.type) == "char" else each(a, lambda x: each(x, f)) if inner(a.type) == TEXT else None


def without(a, p):
    """a から p を除く。文章の配列なら、文字を除く。"""
    done = comp(a, negative(p)) if inner(a.type) else None
    return done or (each(a, lambda x: comp(x, negative(p))) if inner(a.type) == TEXT else None)


def rotate(a, n, left=True):
    if not inner(a.type) or not whole(n):
        return None
    at = math("%", n if left else make("int", "neg", n), length(a))
    return k.choose(compare("==", length(a), ZERO), a, plus(cut(a, at, length(a)), cut(a, ZERO, at)))


def replaced(a, p, new):
    if new.type == TEXT and inner(a.type) == "char":
        return call("join", comp(a, None, lambda c, i: k.choose(h, new, make(TEXT, "list", c)) if (h := p(c, i)) else None))
    return comp(a, None, lambda c, i: k.choose(h, new, c) if (h := p(c, i)) and new.type == c.type else None)


def base(n, b):
    return call("written", n, num(b)) if whole(n) else None


def as_number(t):
    return call("read", t) if t and t.type == TEXT else None


def first(count, start, step):
    """start から step ずつ、count 個。"""
    return comp(span(ZERO, count), None, lambda i, _: plus(num(start), times(num(step), i))) if whole(count) else None


def close_range(a, b):
    return span(a, plus(b, ONE)) if whole(a) and whole(b) else None


def power(x, n):
    return times(x, x) if n is TWO else times(times(x, x), x) if n is num(3) else call("power", x, n) if whole(x) and whole(n) else None


def ordered(name, op):
    return lambda a: every(a, lambda x, i: make("bool", "||", compare("==", i, ZERO), compare(op, index(a, minus(i, ONE)), x))) if a.type in ("seq<int>", TEXT) else None


def descending(a):
    return call("reverse", call("sort", a))


def same_order(a, b):
    return a and b and compare("==", a, b)


PUNCT = {c: (lambda c: is_char(lambda x: compare("==", x, k.char(c))))(c) for c in ",.:-_;/!?"}
SPECIAL = negative(ALNUM)
LISTED = [SPACE, *PUNCT.values()]


def scalar(a, p, last=False):
    b = keep(a, p)
    return b and index(b, minus(length(b), ONE) if last else ZERO)


def pack(*vs):
    """値を並べた配列。"""
    return make(f"seq<{vs[0].type}>", "list", *vs) if all(v is not None and v.type == vs[0].type for v in vs) else None


def adjacent(a, f):
    """隣りあう2つの値の計算。"""
    return comp(span(ONE, length(a)), None, lambda i, _: f(index(a, minus(i, ONE)), index(a, i))) if inner(a.type) else None


def pairs(a, test):
    """test が成り立つ組（番号が違う2つ）の数。"""
    return total(comp(a, None, lambda x, i: length(comp(cut(a, ZERO, i), lambda y, j: test(y, x))))) if inner(a.type) else None


def by_key(a, key, down=False):
    """key の小さい順（同じなら、もとの順）。"""
    if (keys := comp(a, None, lambda x, i: key(x))) is None or (order := call("sort", unique(keys))) is None:
        return None
    return call("join", comp(call("reverse", order) if down else order, None, lambda v, _: comp(a, lambda x, i: compare("==", key(x), v))))


def best(a, key, name):
    """key がいちばん大きい（小さい）もののうち、はじめのもの。"""
    top = call(name, comp(a, None, lambda x, i: key(x)))
    return top and index(comp(a, lambda x, i: compare("==", key(x), top)), ZERO)


def otherwise(e, v):
    """e の値が決まらないときは v。"""
    asked = TRUE
    for x in k.needed(e):
        if not k.obvious(x):
            asked = k.both(asked, x)
    return choose_type(asked, e, v)


def choose_type(c, a, b):
    return k.choose(c, a, b) if a.type == b.type else None


def binomial(n, r):
    f = lambda x: call("product", span(ONE, plus(x, ONE)))      # noqa: E731
    return math("/", f(n), times(f(r), f(minus(n, r)))) if whole(n) and whole(r) else None


def polygon(sides, n):
    return plus(math("/", times(times(minus(sides, TWO), n), minus(n, ONE)), TWO), n) if whole(sides) and whole(n) else None


def bits(n):
    return call("digits", n, TWO)


def per(v, f):
    """整数なら f(v)。整数の配列なら、それぞれの f の合計。"""
    return f(v) if whole(v) else total(each(v, f)) if v.type == "seq<int>" else None


# ---- 規則 ----
IN = "(内の|の中の|の中にある|の中に含まれる|中の|の|に含まれる|内にある|における|のうちの?|に存在する|に現れる|から|の中で|内で|中で|の中から)"
WHERE += [IN, "(の|内の|中の|から|の中の)"]
ALL = "(すべての|全ての|全|各|それぞれの|いずれかの|どの)?"
V, N, M, Q = "{V}", "{N}", "{M}", "{Q}"

# ものの名前
for words, p in (("(要素|項目|値|もの|アイテム|データ|タプル要素|配列要素|リスト要素|リスト項目|メンバー)", ANY), ("(数|整数|数値|数字|整数値|自然数)", Pred(lambda x, i: DIGIT(x, i) if x.type == "char" else INT(x, i))), ("偶数(整数|値)?", EVEN), ("奇数(整数|値)?", ODD), ("素数", PRIME), ("(コンマ|カンマ)", PUNCT[","]), ("(ドット|ピリオド)", PUNCT["."]), ("コロン", PUNCT[":"]), ("(ハイフン|ダッシュ)", PUNCT["-"]), ("(アンダースコア|下線)", PUNCT["_"]), ("(特殊文字|記号)", SPECIAL), ("英?大文字", UPPER), ("(英?小文字|小文字の部分文字列)", LOWER), ("(正数|正の数)", POSITIVE), ("(負数|負の数)", NEGATIVE), ("(完全平方数?|平方数|完全2乗)", SQUARE),
                 ("回文数?", PALINDROME), ("(文字|字)", CHAR), ("母音", VOWEL), ("子音", CONSONANT), ("大文字", UPPER), ("小文字", LOWER), ("(数字|桁)", DIGIT), ("(空白|スペース|空白文字)", SPACE), ("(英字|アルファベット|英文字)", LETTER),
                 ("英数字", ALNUM), ("(文字列|単語|語|名前)", WORD), ("(リスト|配列|サブリスト|部分リスト|タプル|組|行)", ROW), ("(ゼロ|0)", is_int(lambda x: compare("==", x, ZERO))), ("(真偽値|True|真)", on("bool")(lambda x: x))):
    rule("N", words, lambda p=p: p)

rule("G", "(すべての|全ての|全|各|それぞれの|いずれかの|どの)?{N}", lambda p: p)
rule("G", "(すべての|全ての|全|各|それぞれの|いずれかの|どの)?{M}(すべての|全ての|全|各)?{N}", lambda m, p: also(m, p))
rule("A", "{A+}", lambda v: v)
# 名詞の前に付く条件（連体）と、文の終わりの条件。NA は「〜の・〜である」、I はそのまま続くもの
for words, p in (("偶数", EVEN), ("奇数", ODD), ("素数", PRIME), ("(正|正の値|正の数)", POSITIVE), ("(負|負の値|負の数)", NEGATIVE), ("(非負|0以上)", is_int(lambda x: compare(">=", x, ZERO))), ("(完全平方数?|平方数)", SQUARE), ("(回文|回文数)", PALINDROME),
                 ("(大文字)", UPPER), ("(小文字)", LOWER), ("母音", VOWEL), ("子音", CONSONANT), ("(空|空文字列|空文字|空のリスト|空リスト)", Pred(lambda x, i: compare("==", length(x), ZERO) if inner(x.type) else None)), ("(数字|数字だけ)", DIGIT)):
    rule("NA", words, lambda p=p: p)
same_case = lambda name: on(TEXT)(lambda x: every(x, lambda c, i: compare("==", call(name, c), c)))      # noqa: E731
rule("NA", "大文字(だけ)?", lambda: same_case("upper"), 0.1)
rule("NA", "小文字(だけ)?", lambda: same_case("lower"), 0.1)
rule("NA", "ゼロ", lambda: is_int(lambda x: compare("==", x, ZERO)))
rule("NA", V, lambda v: Pred(lambda x, i: compare("==", x, v)), 0.3)
rule("NA", "{V}の倍数", lambda d: is_int(lambda x: divides(d, x)) if whole(d) else None)
rule("NA", "{V}の約数", lambda n: is_int(lambda x: divides(x, n)) if whole(n) else None)
for words, op in (("(以上)", ">="), ("(以下)", "<="), ("未満", "<")):
    rule("NA", V + words, lambda v, op=op: is_int(lambda x: compare(op, x, v)) if whole(v) else None)
for words, op in (("(より|よりも)(大きい|大きな|大きく|多い|高い|重い|新しい)", ">"), ("を(超える|上回る|超えた|超え)", ">"), ("(より|よりも)(小さい|小さな|小さく|少ない|低い|軽い|古い)", "<"), ("を下回る", "<"), ("(に|と)?(等しい|同じ|一致する)", "=="), ("と(異なる|違う)", "!=")):
    rule("I", V + words, lambda v, op=op: Pred(lambda x, i: compare(op, x, v)))
rule("I", "{V}で割り切れる", lambda d: is_int(lambda x: divides(d, x)) if whole(d) else None)
rule("I", "{V}で割り切れない", lambda d: is_int(lambda x: k.no(divides(d, x))) if whole(d) else None)
rule("I", "{V}(または|か|もしくは){V}で割り切れる", lambda a, b: is_int(lambda x: k.either(divides(a, x), divides(b, x))) if whole(a) and whole(b) else None)
rule("I", "{V}と{V}の両方で割り切れる", lambda a, b: is_int(lambda x: k.both(divides(a, x), divides(b, x))) if whole(a) and whole(b) else None)
rule("I", "{V}より長い", lambda n: Pred(lambda x, i: compare(">", length(x), n) if inner(x.type) and whole(n) else None))
rule("I", "{V}より短い", lambda n: Pred(lambda x, i: compare("<", length(x), n) if inner(x.type) and whole(n) else None))
rule("I", "長さが{V}(に等しい|の|である)", lambda n: Pred(lambda x, i: compare("==", length(x), n) if inner(x.type) and whole(n) else None))
rule("I", "長さが{NA}(の|である)", lambda p: Pred(lambda x, i: p(length(x), None) if inner(x.type) else None))
rule("I", "長さが{I}", lambda p: Pred(lambda x, i: p(length(x), None) if inner(x.type) else None))
rule("I", "(偶数)(の)?長さ(の|を持つ)", lambda: Pred(lambda x, i: EVEN(length(x), None) if inner(x.type) else None))
rule("I", "(奇数)(の)?長さ(の|を持つ)", lambda: Pred(lambda x, i: ODD(length(x), None) if inner(x.type) else None))
rule("I", "{V}文字の(長い)?", lambda n: on(TEXT)(lambda x: compare("==", length(x), n)) if whole(n) else None)
rule("I", "{V}で(始まる|始まっている)", lambda a: Pred(lambda x, i: starts(x, a) if inner(x.type) else None))
rule("I", "{V}で(終わる|終わっている)", lambda a: Pred(lambda x, i: ends(x, a) if inner(x.type) else None))
rule("I", "{N}で(始まる|始まっている)", lambda p: Pred(lambda x, i: (h := p(index(x, ZERO), None)) and k.both(compare(">", length(x), ZERO), h) if inner(x.type) else None))
rule("I", "{N}で(終わる|終わっている)", lambda p: Pred(lambda x, i: (h := p(index(x, minus(length(x), ONE)), None)) and k.both(compare(">", length(x), ZERO), h) if inner(x.type) else None))
rule("I", "{V}を(含む|含んでいる|持つ)", lambda a: Pred(lambda x, i: within(a, x) if inner(x.type) else None))
rule("I", "{N}を(含む|含んでいる|持つ)", lambda p: Pred(lambda x, i: some(x, p) if inner(x.type) else None))
rule("I", "{V}を含まない", lambda a: Pred(lambda x, i: (h := within(a, x)) and k.no(h) if inner(x.type) else None))
rule("I", "{V}(に|の中に)(含まれる|含まれている|存在する|ある|現れる|出現する)", lambda a: Pred(lambda x, i: within(x, a) if inner(a.type) else None))
rule("I", "{V}(に|の中に)(含まれない|含まれていない|存在しない|ない)", lambda a: Pred(lambda x, i: (h := within(x, a)) and k.no(h) if inner(a.type) else None))
for words, p in (("偶数(の)?(番目|位置|インデックス|添字|番号)", EVEN), ("奇数(の)?(番目|位置|インデックス|添字|番号)", ODD)):
    rule("I", words + "(に|で|の)(ある|位置する)?", lambda p=p: Pred(lambda x, i: p(i, None)))
    rule("I", words + "(値)?を持つ", lambda p=p: Pred(lambda x, i: p(i, None)))
rule("M", "{NA}(の|である|な|となる)", lambda p: p)
rule("M", "{NA}(ではない|でない|以外の)", negative)
rule("M", "{I}", lambda p: p)
rule("M", "{NA}(で|かつ|でかつ)(、)?{M}", also, 0.05)
rule("M", "{I}(かつ|、かつ)?{M}", also, 0.05)
rule("IS", "{NA}(である|だ|になる|となる|であること)?", lambda p: p)
rule("IS", "{NA}(ではない|でない)", negative)
rule("IS", "{I}", lambda p: p)
rule("IS", "{IS}(かつ|であり|で){IS}", also, 0.1)

# 並び（集まり）
rule("V", V + IN + ALL + N, keep)
rule("V", V + IN + ALL + "{M}" + ALL + N, lambda a, m, p: keep(a, also(m, p)))
rule("V", ALL + "{M}" + ALL + N, lambda m, p: ("implicit", also(m, p)), 0.6)
rule("V", ALL + N, lambda p: ("implicit", p), 0.8)
rule("V", "{V}(だけ|のみ|すべて|全て|のすべて|の全て|の一覧|の集まり|のリスト)", lambda a: a if inner(a.type) else None)
for words, test in (("(重複する|重複した|重複している|複数回(出現する|現れる)|繰り返される|繰り返し(の|出現する|現れる)|2回以上(出現する|現れる))", lambda n: compare(">", n, ONE)), ("((1度|1回|一度)(だけ|のみ|しか)?(出現する|現れる|登場する|出てくる)|重複しない|重複していない|重複のない|繰り返しのない|繰り返しでない|繰り返されない|単独で出現する)", lambda n: compare("==", n, ONE)),
                    ("奇数回(出現する|現れる)", lambda n: ODD(n, None)), ("偶数回(出現する|現れる)", lambda n: EVEN(n, None))):
    rule("V", V + IN + ALL + words + N, lambda a, p, test=test: (b := keep(a, p)) and repeated(b, test))
    rule("V", V + "(で|に)" + words + N, lambda a, p, test=test: (b := keep(a, p)) and repeated(b, test))
    rule("V", words + N, lambda p, test=test: ("implicit then", p, lambda b: repeated(b, test)), 0.6)
SINGLE = "(ユニークな|一意な|一意の|異なる|相異なる|固有の|別々の|重複のない|重複しない)"
rule("V", V + IN + ALL + SINGLE + N, lambda a, p: (b := keep(a, p)) and unique(b))
rule("V", SINGLE + N, lambda p: ("implicit then", p, unique), 0.6)
rule("V", "{V}(から|の)?(重複を|重複した要素を|重複する要素を|重複要素を)(除いた|取り除いた|削除した|排除した)(もの|リスト|配列)?", unique)
# 範囲
rule("V", "{V}から{V}(まで|の間|の範囲)(の間|の範囲)?(にある|に存在する|に含まれる|内)?(の)?" + ALL + N, lambda a, b, p: (r := close_range(a, b)) and keep(r, p))
rule("V", "{V}から{V}(まで|の間|の範囲)(の間|の範囲)?(にある|に存在する|に含まれる|内)?(の)?" + ALL + "{M}" + ALL + N, lambda a, b, m, p: (r := close_range(a, b)) and keep(r, also(m, p)))
rule("V", "{V}と{V}の(間|範囲)(にある|に存在する|に含まれる|内の|の)" + ALL + N, lambda a, b, p: (r := close_range(a, b)) and keep(r, p))
rule("V", "{V}と{V}の(間|範囲)(にある|に存在する|に含まれる|内の|の)" + ALL + "{M}" + ALL + N, lambda a, b, m, p: (r := close_range(a, b)) and keep(r, also(m, p)))
rule("V", "範囲\\[{V}{V}\\](に|内の|の)(含まれる|ある)?" + ALL + "{M}?" .replace("{M}?", "") + N, lambda a, b, p: (r := close_range(a, b)) and keep(r, p))
for words, high in (("以下の", ONE), ("未満の", ZERO), ("まで(の)?", ONE), ("より(も)?小さい", ZERO)):
    rule("V", V + words + ALL + N, lambda b, p, high=high: keep(span(ONE, plus(b, high)), p) if whole(b) else None, 0.1)
    rule("V", V + words + ALL + "{M}" + N, lambda b, m, p, high=high: keep(span(ONE, plus(b, high)), also(m, p)) if whole(b) else None, 0.1)
rule("V", "(最初|はじめ|先頭)の{V}個の(正の)?(自然数|整数|数)", lambda n: first(n, 1, 1))
rule("V", "{V}個の自然数", lambda n: first(n, 1, 1), 0.2)
rule("V", "(最初|はじめ|先頭)の{V}個の(正の)?偶数(の自然数|の整数)?", lambda n: first(n, 2, 2))
rule("V", "(最初|はじめ|先頭)の{V}個の(正の)?奇数(の自然数|の整数)?", lambda n: first(n, 1, 2))
rule("V", "{V}の倍数", lambda d: ("implicit", is_int(lambda x: divides(d, x))) if whole(d) else None, 0.4)
rule("V", V + IN + "{V}の倍数", lambda a, d: keep(a, is_int(lambda x: divides(d, x))) if whole(d) else None, 0.05)
rule("V", "{V}の" + ALL + "(正の)?約数", lambda n: comp(span(ONE, plus(n, ONE)), lambda d, i: divides(d, n)) if whole(n) else None)
rule("V", "{V}(自身|自分自身)(を除く|以外の)" + ALL + "(正の)?約数", lambda n: comp(span(ONE, n), lambda d, i: divides(d, n)) if whole(n) else None)
rule("V", "{V}の" + ALL + "素因数", lambda n: call("factors", n))
rule("V", "{V}の" + ALL + "(桁|位|桁の数字|桁の数|桁の値)", digits_of)
rule("V", "{V}" + IN + ALL + "数字", lambda n: digits_of(n), 0.2)
# 並びの一部
FRONT, BACK = "(最初|先頭|はじめ|前|初期)", "(最後|末尾|後ろ|終わり|最終)"
UNIT = "(要素|値|数|文字|項目|数字|単語)?"
rule("V", "{V}(の|から)" + FRONT + "の{V}(個|つ|文字)(の)?" + UNIT, lambda a, n: cut(a, ZERO, n) if inner(a.type) and whole(n) else None)
rule("V", "{V}(の|から)" + BACK + "の{V}(個|つ|文字)(の)?" + UNIT, lambda a, n: cut(a, minus(length(a), n), length(a)) if inner(a.type) and whole(n) else None)
rule("V", "{V}" + IN + "(最小|小さいほう|小さい方|小さい順)(の|から|に){V}(個|つ)(の)?" + UNIT, lambda a, n: cut(s, ZERO, n) if whole(n) and (s := call("sort", a)) else None)
rule("V", "{V}" + IN + "(最大|大きいほう|大きい方|大きい順)(の|から|に){V}(個|つ)(の)?" + UNIT, lambda a, n: cut(s, ZERO, n) if whole(n) and (s := descending(a)) else None)
# 1つの要素
rule("V", "{V}(の|内の|中の|から|の中の)" + FRONT + "の(要素|値|数|文字|項目|数字|単語)", lambda a: index(a, ZERO) if inner(a.type) else None)
rule("V", "{V}(の|内の|中の|から|の中の)" + BACK + "の(要素|値|数|文字|項目|数字|単語|桁)", lambda a: index(a, minus(length(a), ONE)) if inner(a.type) else None)
rule("V", "{V}" + IN + FRONT + "の{M}?".replace("{M}?", "") + N, lambda a, p: (b := keep(a, p)) and index(b, ZERO), 0.1)
rule("V", "{V}" + IN + BACK + "の" + N, lambda a, p: (b := keep(a, p)) and index(b, minus(length(b), ONE)), 0.1)
rule("V", "{V}" + IN + FRONT + "(の|に)(重複する|繰り返される|繰り返しの|繰り返し|重複した)" + N, lambda a, p: index(comp(a, lambda x, i: some(cut(a, ZERO, i), lambda y, j: compare("==", x, y))), ZERO) if inner(a.type) and (p(make(inner(a.type), "cell", 0), None)) else None)
rule("V", "{V}(の|内の|中の|から|の中の){V}番目の" + "(要素|値|数|文字|項目|数字|単語)", lambda a, n: index(a, minus(n, ONE)) if inner(a.type) and whole(n) else None)
rule("V", "{V}(の|内の|中の|から|の中の){V}番目の" + "(要素|値|数|文字|項目|数字|単語)", lambda a, n: index(a, n) if inner(a.type) and whole(n) else None, 0.3)
rule("V", "{V}(の|内の|中の|から|の中の){V}番目に(小さい|小さな)" + "(要素|値|数|項目|数字|もの)", lambda a, n: index(s, minus(n, ONE)) if whole(n) and (s := call("sort", a)) else None)
rule("V", "{V}(の|内の|中の|から|の中の){V}番目に(大きい|大きな)" + "(要素|値|数|項目|数字|もの)", lambda a, n: index(s, minus(n, ONE)) if whole(n) and (s := descending(a)) else None)
rule("V", "{V}(の|内の|中の|から|の中の){V}番目に(小さい|小さな)" + "(要素|値|数|項目|数字|もの)", lambda a, n: index(s, minus(n, ONE)) if whole(n) and (s := call("sort", unique(a))) else None, 0.2)
rule("V", "{V}(の|内の|中の|から|の中の){V}番目に(大きい|大きな)" + "(要素|値|数|項目|数字|もの)", lambda a, n: index(s, minus(n, ONE)) if whole(n) and (s := descending(unique(a))) else None, 0.2)
# まとめた値
BIG, SMALL = "(最大の|(最も|一番|いちばん)(大きな|大きい|多い|高い|重い|新しい))", "(最小の|(最も|一番|いちばん)(小さな|小さい|少ない|低い|軽い|古い))"
for words, name in ((BIG, "max"), (SMALL, "min")):
    rule("V", V + IN + words + N, lambda a, p, name=name: call(name, keep(a, p)))
    rule("V", V + IN + words + "{M}" + N, lambda a, m, p, name=name: call(name, keep(a, also(m, p))))
    rule("V", V + IN + "{M}" + words + N, lambda a, m, p, name=name: call(name, keep(a, also(m, p))))
    rule("V", V + IN + "{M}" + N + "(のうち|の中で)(、)?" + words + "(もの|値|数)", lambda a, m, p, name=name: call(name, keep(a, also(m, p))))
    rule("V", "{V}の" + words + "(約数)", lambda n, name=name: call(name, comp(span(ONE, plus(n, ONE)), lambda d, i: divides(d, n))) if whole(n) else None)
    rule("V", "{V}の" + words + "(素因数|素数の約数)", lambda n, name=name: call(name, call("factors", n)))
    rule("V", "{V}(以下|未満)の" + words + N, lambda n, p, name=name: call(name, keep(span(ONE, plus(n, ONE)), p)) if whole(n) else None, 0.2)
rule("V", "{V}(の|内の|中の|の中の|における|の中で)(最大値|最大数|最大の値|最大)", lambda a: call("max", a))
rule("V", "{V}(の|内の|中の|の中の|における|の中で)(最小値|最小数|最小の値|最小)", lambda a: call("min", a))
rule("V", "{V}(の|内の|中の|の中の|における|の中で)(最大要素|最大の要素)", lambda a: call("max", a))
rule("V", "{V}(の|内の|中の|の中の|における|の中で)(最小要素|最小の要素)", lambda a: call("min", a))
rule("V", "{V}の(和|合計|総和|合計値|総計|合計の値|足し算)", total)
rule("V", "{V}の(積|総積|掛け算|乗算)", lambda a: call("product", a))
rule("V", "{V}の(数|個数|総数|件数|カウント)", lambda a: length(a))
rule("V", "{V}の(平均|平均値)", lambda a: math("/", total(a), length(a)) if a.type == "seq<int>" else None)
rule("V", "{V}の(長さ|文字数|要素数|桁数|サイズ|大きさ)", length)
rule("V", "{V}の桁数", lambda n: length(digits_of(n)) if whole(n) else None)
rule("V", V + IN + "((最も|一番|いちばん)長い|最長の)" + "(文字列|単語|語|要素|リスト|サブリスト|もの)", by_length("max"))
rule("V", V + IN + "((最も|一番|いちばん)短い|最短の)" + "(文字列|単語|語|要素|リスト|サブリスト|もの)", by_length("min"))
rule("V", V + "の(最大の長さ|最大長|最長の長さ)", lambda a: call("max", each(a, length)) if inner(inner(a.type) or "") else None)
rule("V", V + "の(最小の長さ|最小長|最短の長さ)", lambda a: call("min", each(a, length)) if inner(inner(a.type) or "") else None)
rule("V", V + IN + "((最も|一番|いちばん)(多く|よく|頻繁に)(出現する|現れる|使われる|使われている|出てくる|登場する)|最頻の|最大の出現回数を持つ|最も出現回数の多い|最も頻度の高い|最大出現)" + "(要素|文字|単語|項目|値|数|文字列)", most)
rule("V", V + "(の中|内|中)?(の|での|における|に(現れる|出現する|含まれる))" + V + "の(出現回数|頻度|回数|個数|数|出現頻度)", copies)
rule("V", V + "(の中|内|中)?(の|での|における|に(現れる|出現する|含まれる))" + V + "の(出現回数|頻度|回数|個数|数)", lambda a, x: length(comp(span(ZERO, plus(minus(length(a), length(x)), ONE)), lambda i, _: compare("==", cut(a, i, plus(i, length(x))), x))) if a.type == x.type == TEXT else None)
rule("V", V + "が" + V + "(の中)?(に|で)(現れる|出現する|含まれる|見つかる)(回数|数|個数)", lambda x, a: copies(a, x))
rule("V", V + "(の中)?(の|における|での)" + V + "の(最初の)?(インデックス|位置|番号|添字)", lambda a, x: place(a, x))
rule("V", V + "(の中)?(の|における|での)" + V + "の最後の(インデックス|位置|番号|添字)", lambda a, x: place(a, x, True))
rule("V", V + "の(最大値|最大の値)の(インデックス位置|インデックス|位置|番号|添字)(すべて|のすべて)?", lambda a: (m := call("max", a)) and comp(a, lambda x, i: compare("==", x, m), lambda x, i: i))
rule("V", V + "の(最大値|最大の値)の(インデックス位置|インデックス|位置|番号|添字)", lambda a: (m := call("max", a)) and place(a, m), 0.1)
rule("V", V + "の(最小値|最小の値)の(インデックス位置|インデックス|位置|番号|添字)", lambda a: (m := call("min", a)) and place(a, m), 0.1)
# 数の計算
rule("V", "{V}の(和|合計|足し算)", lambda p: plus(a, b) if (a := two(p)[0]) and (b := two(p)[1]) and whole(a) else None)
rule("V", "{V}の(差|引き算)", lambda p: minus(*two(p)) if two(p)[0] and whole(two(p)[0]) else None)
rule("V", "{V}の(差|差の絶対値|絶対差|絶対値の差|絶対的な差)", lambda p: absolute(minus(*two(p))) if two(p)[0] and whole(two(p)[0]) else None, 0.05)
rule("V", "{V}を{V}で割った(ときの)?(余り|剰余)", lambda a, b: math("%", a, b))
rule("V", "{V}を{V}で割った(ときの)?(商|値|答え|結果)", lambda a, b: math("/", a, b))
rule("V", "{V}の(商|割り算|除算)", lambda p: math("/", *two(p)) if two(p)[0] else None)
rule("V", "{V}の(剰余|余り)", lambda p: math("%", *two(p)) if two(p)[0] else None)
rule("V", "{V}の(最大公約数|gcd|GCD|最大公約数\\(gcd\\))", lambda p: fold(p, lambda a, b: call("gcd", a, b)))
rule("V", "{V}の(最小公倍数|lcm|LCM)", lambda p: fold(p, lcm))
rule("V", "{V}の絶対値", lambda x: absolute(x) or each(x, absolute))
rule("V", "{V}の{V}乗", lambda x, n: power(x, n) if whole(n) and whole(x) else each(x, lambda y: power(y, n)) if whole(n) else None)
rule("V", "{V}の(平方|自乗)", lambda x: power(x, TWO) if whole(x) else each(x, lambda y: power(y, TWO)))
rule("V", "{V}の{V}倍", lambda x, n: times(x, n) if whole(x) else each(x, lambda y: times(y, n)))
rule("V", "{V}の階乗", lambda n: call("product", span(ONE, plus(n, ONE))) if whole(n) else None)
rule("V", "{V}番目のフィボナッチ数", lambda n: call("fibonacci", n))
rule("V", "{V}番目の三角数", lambda n: call("sum", span(ONE, plus(n, ONE))) if whole(n) else None)
rule("V", "{V}より大きい(次の)?(最小の)?完全平方数?", lambda n: index(comp(span(plus(n, ONE), plus(plus(times(n, TWO), num(4)), n)), lambda x, i: square(x)), ZERO) if whole(n) else None)
rule("V", "{V}の(下1桁|1の位|1の位の数|最後の桁|一の位)", lambda n: math("%", absolute(n), TEN) if whole(n) else each(n, lambda x: math("%", absolute(x), TEN)))
rule("V", "{V}の" + FRONT + "の桁", lambda n: index(digits_of(n), ZERO) if whole(n) else None)
rule("V", "{V}の(セットビット|立っているビット|1のビット)(の数|の合計|の総数)?", lambda n: total(call("digits", n, TWO)) if whole(n) else None)
rule("V", "{V}の(2進数|2進表現|2進数表現)", lambda n: base(n, 2))
rule("V", "{V}の(ascii値|ASCII値|ASCIIコード|asciiコード|文字コード)", lambda c: call("code", c) or (each(c, lambda x: call("code", x)) if c.type == TEXT else None))
rule("V", "{V}の(ascii値|ASCII値|ASCIIコード|asciiコード|文字コード)", lambda t: call("code", index(t, ZERO)) if t.type == TEXT else None, 0.2)
# 形
for words, build in (("正方形の面積", lambda a: times(a, a)), ("正方形の(周囲長|周囲の長さ|外周|周囲)", lambda a: times(num(4), a)), ("立方体の体積", lambda a: times(times(a, a), a)), ("立方体の表面積", lambda a: times(num(6), times(a, a))), ("円の直径", lambda a: times(TWO, a))):
    rule("V", words, lambda build=build: ("given", 1, build))
for words, build in (("長方形の面積", times), ("平行四辺形の面積", times), ("長方形の(周囲長|周囲の長さ|外周|周囲)", lambda a, b: times(TWO, plus(a, b))), ("三角形の面積", lambda a, b: math("/", times(a, b), TWO))):
    rule("V", words, lambda build=build: ("given", 2, build))
for words, build in (("直方体の体積", lambda a, b, c: times(times(a, b), c)), ("三角柱の体積", lambda a, b, c: math("/", times(times(a, b), c), TWO)), ("三角形の(周囲長|周囲の長さ|外周|周囲)", lambda a, b, c: plus(plus(a, b), c)), ("(直方体|立方体)の表面積", lambda a, b, c: times(TWO, plus(plus(times(a, b), times(b, c)), times(a, c))))):
    rule("V", words, lambda build=build: ("given", 3, build))
# 2つの並び
PAIRWISE = "(の)?(要素ごとの|各要素の|対応する要素の|要素の|同じ位置の要素の|要素単位の|インデックス単位の|インデックスごとの)?"
for words, op in (("(和|加算|足し算|合計)", "+"), ("(差|減算|引き算)", "-"), ("(積|乗算|掛け算)", "*"), ("(商|除算|割り算)", "/"), ("(剰余|モジュロ|モジュロ除算|余り)", "%")):
    rule("V", V + PAIRWISE + words, lambda p, op=op: zipped(*two(p), lambda x, y: math(op, x, y)) if two(p)[0] else None, 0.1)
rule("V", V + "(の)?(両方に)?(共通(する|の)?|両方に(ある|含まれる)|類似の|類似する)" + "(要素|値|数|文字|項目)", lambda p: comp(index(p, ZERO), lambda x, i: every(p, lambda a, j: within(x, a))) if inner(inner(p.type) or "") else None)
rule("V", V + "(の)?(共通(する|の)?|両方に(ある|含まれる)|類似の|類似する)" + "(要素|値|数|文字|項目)", lambda p: unique(comp(index(p, ZERO), lambda x, i: every(p, lambda a, j: within(x, a)))) if inner(inner(p.type) or "") else None, 0.05)
rule("V", V + "を(連結|結合|つなげ|つない|合わせ|マージ)(した|て|だ|たもの)(もの|リスト|文字列|配列)?", lambda p: call("join", p))
# 変えたもの
SORT_UP, SORT_DOWN = "(昇順|小さい順|低い順|少ない順|古い順|小さいものから大きいものの順|小さい方から大きい方|アルファベット順|数値順)", "(降順|大きい順|高い順|多い順|新しい順|大きいものから小さいものの順|大きい方から小さい方)"
DID = "(した|された|した結果の|したときの|した後の)(もの|リスト|配列|文字列|タプル)?"
WAYS = [("(を)?(" + SORT_UP + "(に|で|へと|へ)?)?(ソート|整列)", lambda a: call("sort", a), 0), ("を" + SORT_DOWN + "(に|で|へと|へ)?(ソート|整列)", descending, 0),
        ("を(逆順に|反転|逆に)", lambda a: call("reverse", a), 0), ("を大文字に(変換)?", lambda a: deep(a, lambda c: call("upper", c)), 0), ("を小文字に(変換)?", lambda a: deep(a, lambda c: call("lower", c)), 0),
        ("の大文字と小文字を(入れ替え|反転|逆に)", lambda a: deep(a, swapped_case), 0), ("を(1つの文字列に|文字列に|1つのリストに)?(連結|結合)", lambda a: call("join", a), 0),
        ("を(2進数|2進法|2進文字列|2進表現)に変換", lambda n: base(n, 2), 0), ("を(2進数|2進法)に変換", lambda n: as_number(base(n, 2)), 0.1), ("を8進数に変換", lambda n: base(n, 8), 0), ("を8進数に変換", lambda n: as_number(base(n, 8)), 0.1), ("を16進数に変換", lambda n: base(n, 16), 0),
        ("を文字列に変換", lambda n: base(n, 10), 0), ("を文字列に変換", lambda a: call("join", a), 0), ("を整数に変換", as_number, 0), ("を整数に変換", lambda a: as_number(call("join", each(a, lambda x: base(x, 10)))) if a.type == "seq<int>" else None, 0.1),
        ("を(リスト|文字のリスト|タプル)に変換", lambda a: a if inner(a.type) else None, 0.1), ("を単語(ごと)?に分割", lambda t: call("words", t), 0), ("を(空白|スペース)で分割", lambda t: call("words", t), 0), ("を(リスト|単語のリスト|文字列のリスト|タプル)に変換", lambda t: call("words", t), 0.1)]
for words, build, cost in WAYS:
    rule("V", V + words + DID, build, cost)
    rule("A", V + words + "(する|し|できる)?", build, cost)
rule("A", V + "(を|の)" + SORT_UP + "(に|で)?(並べ替える|並べる|並び替える)", lambda a: call("sort", a))
rule("A", V + "を(並べ替える|並び替える)", lambda a: call("sort", a), 0.1)
rule("A", V + "(を|の)" + SORT_DOWN + "(に|で)?(並べ替える|並べる|並び替える)", descending)
rule("V", V + "を" + SORT_UP + "(に|で)?(並べ替えた|並べた|並び替えた)(もの|リスト|配列)?", lambda a: call("sort", a))
rule("V", V + "を" + SORT_DOWN + "(に|で)?(並べ替えた|並べた|並び替えた)(もの|リスト|配列)?", descending)
TAKE = "(削除|除去|除外)"
OUT = "(を|だけを|のみを|をすべて|を全て)"
rule("V", V + "(から|の中の|内の|中の|の)" + ALL + N + OUT + "(除いた|取り除いた|" + TAKE + "した)(もの|リスト|配列|文字列)?", without)
rule("A", V + "(から|の中の|内の|中の|の)" + ALL + N + OUT + "(除く|取り除く|" + TAKE + "する)", without)
rule("V", V + "(から|の中の|内の|中の|の)" + ALL + "{M}" + N + OUT + "(除いた|取り除いた|" + TAKE + "した)(もの|リスト|配列|文字列)?", lambda a, m, p: without(a, also(m, p)))
rule("A", V + "(から|の中の|内の|中の|の)" + ALL + "{M}" + N + OUT + "(除く|取り除く|" + TAKE + "する)", lambda a, m, p: without(a, also(m, p)))
rule("A", V + "(から|の)?(重複|重複した要素|重複する要素|重複要素)を(除く|取り除く|" + TAKE + "する)", unique)
rule("A", V + "から{V}番目の(要素|文字|値)を(除く|取り除く|削除する)", lambda a, n: plus(cut(a, ZERO, minus(n, ONE)), cut(a, n, length(a))) if inner(a.type) and whole(n) else None)
rule("A", V + "から{V}番目の(要素|文字|値)を(除く|取り除く|削除する)", lambda a, n: plus(cut(a, ZERO, n), cut(a, plus(n, ONE), length(a))) if inner(a.type) and whole(n) else None, 0.2)
rule("A", V + "(に|の末尾に|の最後に){V}を(追加|付け加え|加え)(する|る)", lambda a, x: plus(a, x) if a.type == x.type and inner(a.type) else plus(a, make(a.type, "list", x)) if inner(a.type) == x.type else None)
rule("A", V + "に{V}を(加算する|加える|足す)", lambda a, b: plus(a, b) if whole(a) else None)
rule("A", V + "を{V}(だけ)?(左|左方向|左向き)(に|へ)?(回転|ローテーション|シフト)(させる|する)", lambda a, n: rotate(a, n))
rule("A", V + "を{V}(だけ)?(右|右方向|右向き)(に|へ)?(回転|ローテーション|シフト)(させる|する)", lambda a, n: rotate(a, n, False))
rule("A", V + "を左回転する", lambda a: ("with number", lambda n: rotate(a, n)))
rule("A", V + "を右回転する", lambda a: ("with number", lambda n: rotate(a, n, False)))
rule("A", V + "を(足す|加算する|足し合わせる)", lambda p: plus(*two(p)) if two(p)[0] and whole(two(p)[0]) else None)
rule("A", V + "を(掛ける|乗算する|掛け合わせる)", lambda p: call("product", p))
rule("A", V + "を(足す|加算する|足し合わせる)", lambda p: zipped(*two(p), plus) if two(p)[0] else None)
rule("A", V + "を(掛ける|乗算する|掛け合わせる)", lambda p: zipped(*two(p), times) if two(p)[0] else None)
rule("A", V + "を(加算する|合計する)", total)
rule("A", V + "を(連結|結合|マージ)する", lambda p: call("join", p))
rule("A", V + "を(1つの)?(ソートされた)?(リスト|配列|反復子)?(に)?(マージ|結合)する", lambda p: call("sort", call("join", p)) if inner(inner(p.type) or "") == "int" else None, 0.2)
rule("A", V + "を入れ替える", lambda p: call("reverse", p) if p.op == "list" else None)
AS = "(を|をすべて|を全て)"
rule("A", V + "(の中の|内の|中の|の)" + ALL + N + AS + V + "(に|で)(置き換える|置換する|変換する)", replaced)
rule("A", V + "(の中の|内の|中の|の)" + ALL + V + AS + V + "(に|で)(置き換える|置換する|変換する)", lambda a, x, y: replaced(a, lambda c, i: compare("==", c, x if c.type == x.type else index(x, ZERO) if inner(x.type) == c.type else x) if c.type in (x.type, inner(x.type)) else None, y if inner(a.type) == y.type else index(y, ZERO) if inner(y.type) == inner(a.type) else y))
rule("V", V + "の各(要素|値|数|数値)に{V}を(加えた|足した|加算した)(もの|リスト|配列)?", lambda a, n: each(a, lambda x: plus(x, n)))
rule("V", V + "の各(要素|値|数|数値)(に|を){V}(を掛けた|倍した|を乗じた)(もの|リスト|配列)?", lambda a, n: each(a, lambda x: times(x, n)))
rule("V", "各" + N + "の{V}乗", lambda p, n: ("implicit then", p, lambda a: each(a, lambda x: power(x, n))), 0.3)
rule("V", "各" + "(文字列|単語|要素|リスト)の長さ", lambda: ("implicit then", ANY, lambda a: each(a, length)), 0.3)

# すること
rule("A", V + "にアクセスする", lambda v: v)
rule("A", V + "(だけ|のみ)?(の値|の結果)?を(すべて|全て)?(求める|返す|計算する|見つける|取得する|得る|出力する|表示する|抽出する|選択する|絞り込む|生成する|作成する|作る|取り出す|検索する|選ぶ|探す|フィルタリングする|数え上げる|選び出す|特定する|見つけて返す|計算して返す|求めて返す|探して返す|実行する|生成して返す)", lambda v: v)
rule("A", V + "(に|だけに|のみに)(絞り込む|フィルタする|フィルタリングする)", lambda v: v if inner(v.type) else None)
rule("A", V + "を(数える|カウントする|計数する)", lambda a: length(a) or (a if whole(a) else None))
rule("A", V + "(が)?(いくつ|何個|何回)(ある|含まれている|含まれる|存在する|現れる)?か(を)?(数える|求める|返す|調べる)", lambda a: length(a) or (a if whole(a) else None))
rule("A", V + "が{V}(の中)?(に|で)(何回|いくつ)(見つかる|現れる|出現する|含まれる|ある)か(を)?(数える|求める|返す|調べる)", lambda x, a: length(comp(span(ZERO, plus(minus(length(a), length(x)), ONE)), lambda i, _: compare("==", cut(a, i, plus(i, length(x))), x))) if a.type == x.type and inner(a.type) else copies(a, x))
ASK = "(かどうか|か否か)(を)?(返す|チェックする|判定する|調べる|確認する|確かめる|判断する|評価する|検証する|検査する)"
rule("A", Q + ASK, lambda q: q)
IF = "(なら|ならば|であれば|である場合(は|に|には)?|場合(は|に|には)?|とき(は|に|には)?|ときは|時(は|に)?)"
ELSE = "((、)?(そうでなければ|そうでない場合は|それ以外は|それ以外の場合は|さもなければ|それ以外の場合|そうでない場合|それ以外なら|違えば|ない場合は|なければ|それ以外の場合に|そうでない場合に))"
rule("A", Q + IF + V + "(の値)?を(返し)?" + ELSE + V + "(の値)?を返す", k.choose)
rule("A", Q + IF + V + "を返す", lambda q, v: k.choose(q, v, FALSE) if v is TRUE else None, 0.2)
rule("O", Q + IF + V + "(を|と)(返す|する|返せ)", lambda q, v: ("case", q, v))
for words, v in (("(True|true|真)", TRUE), ("(False|false|偽)", FALSE)):
    rule("V", words, lambda v=v: v)

# 文の形の条件
rule("Q", V + "(が|は)" + "{IS}", lambda x, p: p(x, None))
rule("Q", V + "(が|は|の)(すべて|全て|どれも|みな)" + "{IS}", lambda a, p: every(a, p) if inner(a.type) else None)
rule("Q", "(すべての|全ての|どの)" + V + "(が|は|も)" + "{IS}", lambda a, p: every(a, p) if inner(a.type) else None)
rule("Q", V + "(が|は)" + "{IS}", lambda a, p: every(a, p) if inner(a.type) and a.type != TEXT else None, 0.4)
HAS = "(存在する|ある|含まれる|含まれている|見つかる|1つ以上ある|少なくとも1つある|存在している|あるか)"
rule("Q", V + "が(少なくとも1つ(は)?|1つでも|1つ以上)?" + HAS, lambda a: compare(">", length(a), ZERO) if inner(a.type) else None)
rule("Q", V + "が(1つも)?(存在しない|ない|含まれない|含まれていない|見つからない)", lambda a: compare("==", length(a), ZERO) if inner(a.type) else None)
rule("Q", V + "(の中に|内に|中に|に)" + V + "が(ある|存在する|含まれる|含まれている|あるか)", lambda a, x: within(x, a))
rule("Q", V + "(の中に|内に|中に|に)" + ALL + N + "が" + HAS, lambda a, p: some(a, p) if inner(a.type) else None)
rule("Q", V + "(の中に|内に|中に|に)" + ALL + "{M}" + N + "が" + HAS, lambda a, m, p: some(a, also(m, p)) if inner(a.type) else None)
rule("Q", V + "(の中に|内に|中に|に)?(に)?(重複する(要素|値|数|文字)|重複した(要素|値|数|文字)|重複|同じ(要素|値|数|文字))が" + HAS, lambda a: (d := distinct(a)) and k.no(d))
rule("Q", V + "(の中に|内に|中に|に)?(に)?(重複する(要素|値|数)|重複)が(ない|存在しない)", distinct)
rule("Q", V + "(が|は)(すべて|全て|互いに)?(一意|異なる|違う|ユニーク|重複しない)(である|で)?", distinct)
rule("Q", V + "(が|は)?(すべて|全て)(同じ|等しい)(である)?", lambda a: every(a, lambda x, i: compare("==", x, index(a, ZERO))) if inner(a.type) else None)
rule("Q", V + "(が|は)(" + SORT_UP + "に)?(ソートされている|ソート済みである|ソート済み|整列されている|並んでいる|整列している)", ordered("up", "<="))
rule("Q", V + "(が|は)" + SORT_DOWN + "に(ソートされている|ソート済みである|整列されている|並んでいる|整列している)", ordered("down", ">="))
rule("Q", V + "(が|は)単調(である|増加または減少である)?", lambda a: (u := ordered("up", "<=")(a)) and k.either(u, ordered("down", ">=")(a)))
rule("Q", V + "(が|は)(狭義に)?(増加している|増加傾向にある|単調増加している|単調に増加している)", ordered("strict", "<"), 0.1)
rule("Q", V + "(が|は)(増加している|増加傾向にある|単調増加している|単調に増加している)", ordered("up", "<="), 0.2)
rule("Q", V + "(が|は)(連続した|連続する)(数|整数|数字|値)(である|を含む|が含まれている)?", lambda a: neighbours(s, lambda x, y: compare("==", y, plus(x, ONE))) if a.type == "seq<int>" and (s := call("sort", a)) else None)
rule("Q", V + "に(連続した|連続する)(数|整数|数字|値)が(含まれている|含まれる)", lambda a: neighbours(s, lambda x, y: compare("==", y, plus(x, ONE))) if a.type == "seq<int>" and (s := call("sort", a)) else None)
rule("Q", V + "が(互いに)?(等しい|同じ(値)?(である)?|一致する)", lambda p: compare("==", *two(p)) if two(p)[0] else None)
rule("Q", V + "が(互いに)?(アナグラム|並べ替え|並び替え)(である)?", lambda p: same_order(call("sort", two(p)[0]), call("sort", two(p)[1])) if two(p)[0] else None)
rule("Q", V + "が(互いに)?(回転|回転したもの)(している|である)?", lambda p: k.both(compare("==", length(two(p)[0]), length(two(p)[1])), h) if two(p)[0] and inner(two(p)[0].type) and (h := part_of(two(p)[1], plus(two(p)[0], two(p)[0]))) else None)
rule("Q", V + "が(反対|異なる|逆)の符号(を持つ|である)", lambda p: compare("<", times(*two(p)), ZERO) if two(p)[0] and whole(two(p)[0]) else None)
rule("Q", V + "に(与えられた|指定された)?{V}が(含まれている|含まれる|存在する)", lambda a, b: part_of(b, a))
PAIR_SUM = "(の中に)?(和が|合計が|足して){V}(になる|に等しい|となる)(2つの(数|要素|整数|値)|数の組|ペア|2つの(数|要素)の組)"
rule("Q", V + PAIR_SUM + "が" + HAS, lambda a, s: some(a, lambda x, i: some(cut(a, ZERO, i), lambda y, j: compare("==", plus(x, y), s))) if a.type == "seq<int>" and whole(s) else None)
rule("Q", V + "(の中に)?2つの(要素|数|整数)の和が{V}になる(要素|数|整数|もの)が" + HAS, lambda a, s: some(a, lambda x, i: some(cut(a, ZERO, i), lambda y, j: compare("==", plus(x, y), s))) if a.type == "seq<int>" and whole(s) else None)
rule("Q", Q + "(、)?(かつ|であり|で、かつ|でかつ)(、)?" + Q, k.both)
rule("Q", Q + "(、)?(または|もしくは|か)(、)?" + Q, k.either, 0.1)
for words, build in (("三角形が(有効|成立する|成り立つ)(である)?", lambda a, b, c: k.both(compare(">", plus(a, b), c), k.both(compare(">", plus(b, c), a), compare(">", plus(a, c), b)))),):
    rule("Q", words, lambda build=build: ("given", 3, build))

# 2つ以上を並べて返す
for words, f in (("(和|合計|総和)と(積|総積)", lambda a: pack(total(a), call("product", a))), ("最大値と最小値", lambda a: pack(call("max", a), call("min", a))), ("最小値と最大値", lambda a: pack(call("min", a), call("max", a)))):
    rule("V", V + "(の中の|の中で|中の|内の|の)" + words, f)
rule("V", "{V}(からなる|を含む|を持つ|をそれぞれ持つ|をまとめた|の)(タプル|リスト|配列|組|ペア)", lambda p: p if p.op == "list" else None)
rule("V", V + IN + FRONT + "の{N}と{N}", lambda a, p, q: pack(scalar(a, p), scalar(a, q)))
rule("V", V + IN + FRONT + "の?(要素|値|データ|項目)と" + BACK + "の?(要素|値|データ|項目)", lambda a: pack(index(a, ZERO), index(a, minus(length(a), ONE))) if inner(a.type) else None)
rule("V", V + IN + "{N}(の数)?と{N}(の数)?の(数|個数)", lambda a, p, q: pack(length(keep(a, p)), length(keep(a, q))), 0.05)
rule("A", V + IN + "{N}と{N}を(数える|カウントする)", lambda a, p, q: pack(length(keep(a, p)), length(keep(a, q))))
rule("A", V + IN + "{N}(と)?{N}と?{N}を(数える|カウントする)", lambda a, p, q, r: pack(length(keep(a, p)), length(keep(a, q)), length(keep(a, r))))
# 並べて言った記号
rule("N", "{N}(と|や|または|および)?{N}", lambda p, q: any_of(p, q) if any(p.key == x.key for x in LISTED) or any(q.key == x.key for x in LISTED) else None, 0.05)
for c, words in ((",", "(コンマ|カンマ)"), (".", "(ドット|ピリオド)"), (":", "コロン"), ("-", "(ハイフン|ダッシュ)"), ("_", "(アンダースコア|下線)"), (" ", "(空白|スペース)")):
    rule("V", words, lambda c=c: k.char(c), 0.1)
    rule("V", words, lambda c=c: k.text(c), 0.12)
# 隣どうし・組
NEXT = "(の|から|の中の|内の|中の)?(隣接(する|した)?|隣り合う|隣同士の|連続(する|した)|ペアごとの)(要素|数|値|整数|文字|2つの要素|2つの数)?(の組|のペア|どうし|間|同士)?"
for words, f in (("(和|加算|合計)", plus), ("(積|乗算)", times), ("(差|差分)", lambda a, b: minus(b, a)), ("(絶対差|差の絶対値)", lambda a, b: absolute(minus(b, a)))):
    rule("V", V + NEXT + "(の)?(ごとの)?" + words, lambda a, f=f: adjacent(a, f))
    for big, name in (("(最大の|最大)", "max"), ("(最小の|最小)", "min")):
        rule("V", V + NEXT + "(の)?" + big + words, lambda a, f=f, name=name: call(name, adjacent(a, f)))
rule("A", V + NEXT + "を(加算する|足す)", lambda a: adjacent(a, plus))
rule("A", V + NEXT + "を(乗算する|掛ける)", lambda a: adjacent(a, times))
rule("A", V + NEXT + "を(連結する|結合する)", lambda a: adjacent(a, plus))
rule("V", V + IN + "(等しい|同じ)(要素|値|数)?の?(ペア|組)", lambda a: ("number", pairs(a, lambda x, y: compare("==", x, y))))
rule("V", V + "の(反転|転倒)(数|の数)?", lambda a: pairs(a, lambda x, y: compare(">", x, y)), 0.2)
rule("A", V + IN + "(等しい|同じ)(要素|値|数)?の?(ペア|組)を数える", lambda a: pairs(a, lambda x, y: compare("==", x, y)))
rule("A", V + "の(同じ|等しい)(ペア|組|要素)を数える", lambda p: length(keep(zipped(*two(p), lambda x, y: compare("==", x, y)), on("bool")(lambda x: x))) if two(p)[0] else None, 0.1)
rule("A", V + "の(反転|転倒)を数える", lambda a: pairs(a, lambda x, y: compare(">", x, y)))
# 中の並びの和など
for words, f in (("和", total), ("合計", total), ("積", lambda a: call("product", a)), ("長さ", length)):
    for big, name in (("(最大の|最大)", "max"), ("(最小の|最小)", "min")):
        rule("V", "{V}(の(中の)?(要素|組|ペア|タプル|リスト|サブリスト|行))?の" + big + words, lambda a, f=f, name=name: call(name, each(a, f)) if inner(inner(a.type) or "") else None)
# 目印（key）で選ぶ・並べる
for words, f in (("長さ", length), ("文字数", length), ("(要素の)?(和|合計)", total), ("絶対値", absolute), ("(各)?桁(数字)?の(和|合計)", lambda x: total(digits_of(x))), ("(最後の|末尾の)(要素|文字|桁)", lambda x: index(x, minus(length(x), ONE)) if inner(x.type) else math("%", absolute(x), TEN)), ("(最初の|先頭の)(要素|文字)", lambda x: index(x, ZERO) if inner(x.type) else None), ("(2番目の)(要素|文字)", lambda x: index(x, ONE) if inner(x.type) else None)):
    rule("K", words, lambda f=f: Pred(lambda x, i: f(x)))
rule("V", V + IN + "{K}が(最も大きい|最も長い|最大の|一番大きい|最も多い|最大である)" + N, lambda a, f, p: best(keep(a, p), lambda x: f(x, None), "max"))
rule("V", V + IN + "{K}が(最も小さい|最も短い|最小の|一番小さい|最も少ない|最小である)" + N, lambda a, f, p: best(keep(a, p), lambda x: f(x, None), "min"))
BY = "(で|によって|に基づいて|の順に|に従って|順に|を基準に)"
for words, down in (("(昇順に|昇順で|小さい順に|短い順に)?", False), ("(降順に|降順で|大きい順に|長い順に)", True)):
    for order in (V + "を{K}" + BY, V + "を{K}の" ):
        rule("A", order + words + "(ソートする|並べ替える|並び替える|並べる)", lambda a, f, down=down: by_key(a, lambda x: f(x, None), down))
    rule("A", "{K}" + BY + V + "を" + words + "(ソートする|並べ替える|並び替える|並べる)", lambda f, a, down=down: by_key(a, lambda x: f(x, None), down))
# 移す・分ける
rule("A", ALL + "{N}(を|が)" + V + "の(最後|末尾|後ろ)に(移動する|移動させる|移す)", lambda p, a: plus(comp(a, negative(p)), comp(a, p)) if inner(a.type) else None)
rule("A", ALL + "{N}(を|が)" + V + "の(最初|先頭|前)に(移動する|移動させる|移す)", lambda p, a: plus(comp(a, p), comp(a, negative(p))) if inner(a.type) else None)
rule("A", V + IN + ALL + "{N}を(最後|末尾|後ろ)に(移動する|移動させる|移す)", lambda a, p: plus(comp(a, negative(p)), comp(a, p)) if inner(a.type) else None)
rule("A", V + "の最後の要素を(最初|先頭)(の位置)?に(移動する|シフトする|移す)", lambda a: rotate(a, ONE, False))
rule("A", V + IN + "{V}(番目|の位置)?までの(要素|配列|部分)?を(反転する|反転させる|逆順にする)", lambda a, n: plus(call("reverse", cut(a, ZERO, n)), cut(a, n, length(a))) if whole(n) else None)
# 範囲の番号
SLICE = "(指定された|与えられた)?(範囲の)?(インデックス|添字|番号)(の)?(間の|の範囲の|範囲の)"
rule("V", "{M}{V}", lambda m, a: keep(a, m) if a.op == "comp" and a.args[0].op == "span" else None, 0.1)
rule("V", "{V}から{V}まで(の間)?(の(数|整数|自然数|値))?", close_range, 0.1)
rule("V", "{V}の間(にある|に存在する|に含まれる|の)" + ALL + N, lambda p, q: keep(pair_range(p), q))
rule("V", "{V}の間(にある|に存在する|に含まれる|の)" + ALL + "{M}" + N, lambda p, m, q: keep(pair_range(p), also(m, q)))
rule("V", V + "(の中の|の中で|内の|中の|の)?" + ALL + "(可能な)?(連続する|連続した)?(部分配列|部分列|部分リスト|部分文字列)", runs)
rule("V", ALL + "(可能な)?(連続する|連続した)?(部分配列|部分列|部分リスト|部分文字列)", lambda: ("implicit then", ANY, runs), 0.5)
for words, p in (("奇数長の", ODD), ("偶数長の", EVEN)):
    rule("V", ALL + words + "(部分配列|部分列|部分リスト|部分文字列)", lambda p=p: ("implicit then", ANY, lambda a: comp(runs(a), lambda x, i: p(length(x), None))), 0.4)
for words, f in (("(和|合計|総和)", total), ("(積)", lambda a: call("product", a)), ("長さ", length)):
    rule("V", "{V}の" + words + "(のリスト|の一覧)?", lambda a, f=f: each(a, f) if inner(inner(a.type) or "") else None, 0.1)
rule("V", "{V}の(和|合計|総和)", lambda a: total(each(a, total)) if inner(a.type) == "seq<int>" else None, 0.1)
rule("A", "{V}(番目|の位置|の番号)?までの(配列|リスト|要素|部分)を(反転する|反転させる|逆順にする)", lambda n: ("implicit then", ANY, lambda a: plus(call("reverse", cut(a, ZERO, n)), cut(a, n, length(a)))) if whole(n) else None)
rule("V", "{V}で(できる|作れる)最大の(数|整数)", lambda a: as_number(call("join", each(descending(a), lambda x: base(x, 10)))))
rule("A", "{K}が(最も大きい|最大の|最も長い)" + N + "を" + V + "(の中)?から(見つける|返す|選ぶ|取り出す)", lambda f, p, a: best(keep(a, p), lambda x: f(x, None), "max"))
rule("A", "{K}が(最も小さい|最小の|最も短い)" + N + "を" + V + "(の中)?から(見つける|返す|選ぶ|取り出す)", lambda f, p, a: best(keep(a, p), lambda x: f(x, None), "min"))
rule("V", "{N}(を|だけを|をすべて|を全て)(除いた|取り除いた|削除した|除外した)(もの|文字列|リスト|配列)", lambda p: ("implicit then", ANY, lambda a: without(a, p)), 0.3)
for more in ("(を含む|の|からなる)?", "(を含む)?長さ{V}の"):
    rule("V", V + more + "(ソート済みの|ソートされた|ソート済み|昇順の)(リスト|配列)", lambda a, *_: call("sort", a), 0.05)
rule("A", V + "を" + SORT_UP + "(で|に)?(返す|出力する|表示する)", lambda a: call("sort", a))
rule("A", V + "を" + SORT_DOWN + "(で|に)?(返す|出力する|表示する)", descending)
rule("A", V + "を(加える|総和する)", total, 0.1)
rule("A", V + "(に|が|には|は)?いくつの" + SINGLE + N + "が(含まれている|含まれる|ある)か(を)?(数える|求める|返す|調べる)", lambda a, p: length(unique(keep(a, p))))
rule("I", SORT_UP + "に(整列されている|ソートされている|並んでいる|整列している)", lambda: Pred(lambda x, i: ordered("up", "<=")(x)))
rule("I", SORT_DOWN + "に(整列されている|ソートされている|並んでいる|整列している)", lambda: Pred(lambda x, i: ordered("down", ">=")(x)))
rule("V", SLICE + V, lambda a: ("with numbers", lambda m, n: cut(a, m, plus(n, ONE))))
# 数のいろいろ
rule("V", "二項係数", lambda: ("given", 2, binomial))
rule("V", "{V}の?{V}乗和", lambda a, n: total(each(a, lambda x: power(x, n))) if whole(n) else None)
rule("V", "{V}の(平方和|2乗の和)", lambda a: total(each(a, lambda x: power(x, TWO))))
rule("V", "{V}から{V}までの(和|総和|合計)", lambda a, b: total(close_range(a, b)))
rule("V", "{V}から{V}までの(積|総積)", lambda a, b: call("product", close_range(a, b)))
rule("V", "{V}番目の{V}角(形数|数|形)", lambda n, s: polygon(s, n))
rule("V", "{V}番目の(リュカ|ルーカス)数", lambda n: k.choose(compare("==", n, ZERO), TWO, plus(call("fibonacci", minus(n, ONE)), call("fibonacci", plus(n, ONE)))) if whole(n) else None)
rule("V", "{V}番目の(素数)", lambda n: index(comp(span(TWO, plus(times(n, n), num(3))), lambda x, i: prime(x)), minus(n, ONE)) if whole(n) else None)
rule("V", "{V}番目の(偶数)", lambda n: times(TWO, n) if whole(n) else None)
rule("V", "{V}番目の(奇数)", lambda n: minus(times(TWO, n), ONE) if whole(n) else None)
rule("V", "{V}番目の(平方数|完全平方数?)", lambda n: times(n, n) if whole(n) else None)
for words, build in (("{V}以上の{V}の最小(の)?(べき乗|累乗)", lambda n, b: index(comp(comp(span(ZERO, plus(length(bits(absolute(n))), TWO)), None, lambda i, _: power2(b, i)), lambda x, i: compare(">=", x, n)), ZERO)),
                     ("{V}以下(の|である){V}の最大(の)?(べき乗|累乗)", lambda n, b: call("max", comp(comp(span(ZERO, plus(length(bits(absolute(n))), TWO)), None, lambda i, _: power2(b, i)), lambda x, i: compare("<=", x, n))))):
    rule("V", words, build)
rule("NA", "{V}の(べき乗|累乗|単純なべき乗)", lambda b: is_int(lambda x: some(span(ZERO, plus(length(bits(absolute(x))), ONE)), lambda i, _: compare("==", power2(b, i), x))) if whole(b) else None)
rule("V", "{V}の(gcd|GCD|最大公約数)", lambda a: call("gcd all", a) if a.op != "list" else None)
rule("V", "{V}の(lcm|LCM|最小公倍数)", lambda a: call("lcm all", a) if a.op != "list" else None)
rule("V", "{V}の(排他的論理和|xor|XOR)", lambda p: call("xor", *two(p)) if two(p)[0] and whole(two(p)[0]) else None)
rule("V", "{V}(の間|間)?のハミング距離", lambda p: total(bits(call("xor", *two(p)))) if two(p)[0] and whole(two(p)[0]) else length(keep(zipped(*two(p), lambda x, y: compare("!=", x, y)), on("bool")(lambda x: x))) if two(p)[0] else None)
rule("V", "{V}の(セットビット|立っているビット|1のビット)(の数|の合計|の総数)?", lambda v: per(v, lambda n: total(bits(n))), 0.01)
rule("V", "{V}の(未設定ビット|0のビット|立っていないビット|セットされていないビット)(の数|の合計|の総数)?", lambda v: per(v, lambda n: length(comp(bits(n), lambda x, i: compare("==", x, ZERO)))))
rule("A", "{V}の(セットビット|立っているビット|1のビット)(の合計|の数)?を(数える|カウントする)", lambda v: per(v, lambda n: total(bits(n))))
rule("A", "{V}の(未設定ビット|0のビット|立っていないビット|セットされていないビット)(の合計|の数)?を(数える|カウントする)", lambda v: per(v, lambda n: length(comp(bits(n), lambda x, i: compare("==", x, ZERO)))))
rule("A", "{V}の基数を{V}に変換する", lambda n, b: call("written", n, b) if whole(n) and whole(b) else None)
rule("A", "{V}を{V}進数(表記|表現)?に変換する", lambda n, b: call("written", n, b) if whole(n) and whole(b) else None, 0.05)
rule("V", "{V}(の中|中|内)?(に|で){V}(という|の)(数字|数|桁)が(現れる|出現する|含まれる)(回数|数|個数)", lambda a, d: per(a, lambda n: length(comp(digits_of(n), lambda x, i: compare("==", x, d)))) if whole(d) else None)
for words, p in (("(偶数桁|偶数の桁|偶数の数字)", EVEN), ("(奇数桁|奇数の桁|奇数の数字)", ODD)):
    rule("V", "{V}の" + words + "(数)?", lambda n, p=p: keep(digits_of(n), p) if whole(n) else None)
    rule("V", words + "(数)?", lambda p=p: ("given digits", p))
rule("I", "(高々|最大|多くとも){V}桁(まで)?の", lambda n: is_int(lambda x: compare("<=", length(digits_of(x)), n)) if whole(n) else None)
rule("I", "{V}桁の", lambda n: is_int(lambda x: compare("==", length(digits_of(x)), n)) if whole(n) else None)
# 並びのいろいろ
rule("V", V + "の(すべての|全ての|全)?(接頭辞)(のリスト)?", lambda a: comp(span(ONE, plus(length(a), ONE)), None, lambda n, _: cut(a, ZERO, n)) if inner(a.type) else None)
rule("V", V + "の(すべての|全ての|全)?(接尾辞)(のリスト)?", lambda a: comp(span(ZERO, length(a)), None, lambda n, _: cut(a, n, length(a))) if inner(a.type) else None)
for words, f in (("(最大値|ローリング最大値)", lambda a: call("max", a)), ("最小値", lambda a: call("min", a)), ("(和|合計|累積和)", total), ("(積|累積積)", lambda a: call("product", a))):
    rule("V", V + "(から|の)各(要素|位置|番号)(の|について|における)?(そこまでの|それまでの)" + words + "(のリスト)?", lambda a, f=f: comp(a, None, lambda x, i: f(cut(a, ZERO, plus(i, ONE)))))
rule("V", V + "の累積和", lambda a: comp(a, None, lambda x, i: total(cut(a, ZERO, plus(i, ONE)))))
rule("V", V + IN + "(最初に|はじめに)(重複する|繰り返される|2回現れる)" + N, lambda a, p: index(comp(a, lambda x, i: some(cut(a, ZERO, i), lambda y, j: compare("==", x, y))), ZERO) if p(make(inner(a.type), "cell", 0), None) else None)
rule("V", V + IN + "(重複する|繰り返される)最初の" + N, lambda a, p: index(comp(a, lambda x, i: some(cut(a, ZERO, i), lambda y, j: compare("==", x, y))), ZERO) if p(make(inner(a.type), "cell", 0), None) else None)
rule("V", V + IN + "(最初に)?(足りない|欠けている|含まれない|存在しない|ない)(最小の|最初の)?(正の数|正の整数|自然数)", lambda a: index(comp(span(ONE, plus(length(a), TWO)), lambda x, i: k.no(within(x, a))), ZERO) if a.type == "seq<int>" else None)
rule("V", "(最初に)?(足りない|欠けている|含まれない|存在しない)(最小の|最初の)?(正の数|正の整数|自然数)", lambda: ("implicit then", INT, lambda a: index(comp(span(ONE, plus(length(a), TWO)), lambda x, i: k.no(within(x, a))), ZERO)), 0.3)
rule("V", V + "(の中)?(の|における|での|で)(、)?{V}が最後に(出現する|現れる)(インデックス|位置|番号|添字)", lambda a, x: place(a, x, True))
rule("V", V + "(の中)?(の|における|での|で)(、)?{V}が最初に(出現する|現れる)(インデックス|位置|番号|添字)", lambda a, x: place(a, x))
rule("V", V + IN + "(最大値|最大の値|最大の要素)の(頻度|出現回数|個数|回数)", lambda a: (m := call("max", a)) and copies(a, m))
rule("V", V + IN + "(最小値|最小の値|最小の要素)の(頻度|出現回数|個数|回数)", lambda a: (m := call("min", a)) and copies(a, m))
rule("V", V + "からできる最大の(数|整数)", lambda a: as_number(call("join", each(descending(a), lambda x: base(x, 10)))))
rule("A", V + "(中の|内の|の中の|の|から)?(複数の|連続する|連続した|余分な)(空白|スペース)を(削除する|1つにする|1つの(空白|スペース)に置き換える|取り除く)", lambda a: comp(a, lambda c, i: k.no(k.both(compare(">", i, ZERO), k.both(compare("==", c, k.char(" ")), compare("==", index(a, minus(i, ONE)), k.char(" ")))))) if a.type == TEXT else None)
rule("A", V + "を(コピーする|複製する|そのまま返す)", lambda a: a if False else make(a.type, "+", a, make(a.type, "list")) if inner(a.type) else None)
rule("A", V + "(から|の中から|の中の|の|内の)" + "(重複する|複数回出現する|複数回現れる|繰り返される)" + N + OUT + "(除く|取り除く|" + TAKE + "する)", lambda a, p: repeated(a, lambda n: compare("==", n, ONE)))
rule("A", V + "(を|から|のうち){M}(もの|要素|文字列|値|数)(だけ|のみ)(に|を)(フィルタする|フィルタリングする|絞り込む|残す)", keep)
rule("A", V + "{M}(もの|要素|文字列|値|数)(だけ|のみ)?(に|を|で)(フィルタする|フィルタリングする|絞り込む|残す)", keep, 0.2)
rule("A", "{V}を(フィルタリングする|フィルタする|残す)", lambda v: v if inner(v.type) else None)
rule("A", V + "(の中の|内の|中の|の)(文字|空白|スペース)を(置換する|置き換える)", lambda a: ("with chars", lambda x, y: replaced(a, lambda c, i: compare("==", c, x), y)))
rule("V", V + "の各(リスト|サブリスト|行|タプル|要素|サブリスト)を" + SORT_UP + "?" .replace("?", "") + "(に)?ソート(した)?(もの)?", lambda a: each(a, lambda x: call("sort", x)))
rule("A", V + "の各(リスト|サブリスト|行|タプル|要素|サブリスト)を(昇順に)?ソートする", lambda a: each(a, lambda x: call("sort", x)))
rule("A", V + "の各(リスト|サブリスト|行|タプル|要素|単語|文字列)を(反転する|逆順にする|逆にする)", lambda a: each(a, lambda x: call("reverse", x)))
rule("A", V + "の各(リスト|サブリスト|行|タプル|要素|単語|文字列)に{V}を(追加する|加える)", lambda a, x: each(a, lambda y: plus(y, x) if y.type == x.type else plus(y, make(y.type, "list", x)) if inner(y.type) == x.type else None))
rule("A", V + "(に|へ)?(zipにする|zipする|組にする)", lambda p: comp(span(ZERO, length(two(p)[0])), None, lambda i, _: pack(index(two(p)[0], i), index(two(p)[1], i))) if two(p)[0] and inner(two(p)[0].type) else None)
rule("A", V + "を(数値として|数値順に|数として)(昇順に)?(ソートする|並べ替える)", lambda a: call("sort", each(a, as_number)))
# かどうか、の続き
rule("Q", "(すべての|全ての)" + N + "が(同じ|等しい)", lambda p: ("implicit then", p, lambda a: every(a, lambda x, i: compare("==", x, index(a, ZERO)))))
rule("Q", V + "が(同じ|等しい)(文字|文字の集まり|文字セット|文字の集合)から(構成される|できている|なる)", lambda p: same_set(*two(p)) if two(p)[0] else None)
rule("Q", V + "(の)?(末尾|最後|終わり)(に|が|は)" + N + "(がある|である|で終わる)?", lambda a, p: k.both(compare(">", length(a), ZERO), p(index(a, minus(length(a), ONE)), None)) if inner(a.type) else None, 0.1)
rule("Q", V + "(の)?(先頭|最初|はじめ)(に|が|は)" + N + "(がある|である|で始まる)?", lambda a, p: k.both(compare(">", length(a), ZERO), p(index(a, ZERO), None)) if inner(a.type) else None, 0.1)
rule("Q", V + "が(少なくとも)?1つ(以上)?の" + N + "と1つ(以上)?の" + N + "を(持つ|含む)", lambda a, p, q: k.both(some(a, letter(p)), some(a, q)) if inner(a.type) else None)
rule("Q", V + "が整数を表す", lambda t: k.both(compare(">", length(t), ZERO), every(t, DIGIT)) if t.type == TEXT else None)
for words, p in (("偶数(の)?(インデックス|番号|位置|添字)", EVEN), ("奇数(の)?(インデックス|番号|位置|添字)", ODD)):
    rule("Q", V + "の(すべての|全ての)" + words + "(が|に)" + N + "(を含む|である|がある)", lambda a, q, p=p: every(a, lambda x, i: k.either(k.no(p(i, None)), q(x, None))) if inner(a.type) else None)
rule("Q", V + "の各(要素|値)が" + V + "の対応する(要素|値|インデックス|位置の要素|インデックスの要素)より(も)?小さい", lambda a, b: every(zipped(a, b, lambda x, y: compare("<", x, y)), on("bool")(lambda x: x)))
rule("Q", V + "の各(要素|値)が" + V + "の対応する(要素|値|インデックス|位置の要素|インデックスの要素)より(も)?大きい", lambda a, b: every(zipped(a, b, lambda x, y: compare(">", x, y)), on("bool")(lambda x: x)))
rule("Q", "{IS}", lambda p: ("subject", p), 0.5)
rule("O", "(そのような|その|該当する|条件を満たす|条件に合う)?" + "(数|要素|値|もの|整数|文字列|文字|単語|母音|答え)が(ない|存在しない|見つからない|1つもない)" + IF + V + "を返す", lambda v: ("default", None, v))
rule("O", V + "が(ない|存在しない|見つからない|1つもない)" + IF + V + "を返す", lambda a, v: ("case", compare("==", length(a), ZERO), v) if inner(a.type) else None, 0.1)
for n, words in ((3, "3"), (4, "4"), (5, "5"), (6, "6"), (8, "8")):
    rule("V", f"(正)?{words}角形の(周囲長|周囲の長さ|外周|周囲)", lambda n=n: ("given", 1, lambda a: times(num(n), a)))
rule("V", "等差数列の和", lambda: ("given", 3, lambda a, n, d: math("/", times(n, plus(times(TWO, a), times(minus(n, ONE), d))), TWO)))
rule("V", "(等比数列|幾何級数)の{X}番目の項".replace("{X}", "(n|t-n|N)"), lambda: ("given", 3, lambda a, n, r: times(a, call("power", r, minus(n, ONE)))))
rule("V", "等差数列の(n|N)番目の項", lambda: ("given", 3, lambda a, n, d: plus(a, times(minus(n, ONE), d))))

# ふだんの言い方
rule("N", "(点|点数|得点|人|年齢|歳|金額|値段|気温|売上|売り上げ|体重|身長|日|件|個)", lambda: INT, 0.05)
rule("V", "{V}の(平均|平均値|平均点)", lambda a: math("/", total(a), length(a)) if a.type == "seq<int>" else None)
rule("V", "(平均|平均値|平均点)", lambda: ("implicit then", INT, lambda a: math("/", total(a), length(a)) if a.type == "seq<int>" else None), 0.5)
for words, f in (("(合計|総和|和)", total), ("(最大値|最高点|最高値)", lambda a: call("max", a)), ("(最小値|最低点|最低値)", lambda a: call("min", a)), ("(積)", lambda a: call("product", a))):
    rule("V", words, lambda f=f: ("implicit then", ANY, f), 0.7)
    rule("V", V + "の" + words, f, 0.02)
rule("V", "{M}(人数|件数|個数|数|回数|日数)", lambda m: ("implicit then", m, length), 0.4)
rule("V", V + IN + "{M}(人数|件数|個数|数|回数|日数)", lambda a, m: length(keep(a, m)), 0.3)
rule("V", "{M}(人|もの|点)の(人数|数|個数)", lambda m: ("implicit then", m, length), 0.4)
rule("V", "{V}(のうち|の中で|のうちで)?(の)?" + "(大きいほう|大きい方|大きいもの)", lambda p: call("max", p) if p.op == "list" else None)
rule("V", "{V}(のうち|の中で|のうちで)?(の)?" + "(小さいほう|小さい方|小さいもの)", lambda p: call("min", p) if p.op == "list" else None)
for words, op in (("以上", ">="), ("より大きく", ">"), ("を超え", ">")):
    for more, under in (("以下", "<="), ("未満", "<"), ("より小さい", "<")):
        rule("I" if more == "より小さい" else "NA", "{V}" + words + "(で|かつ|、)?{V}" + more, lambda a, b, op=op, under=under: is_int(lambda x: k.both(compare(op, x, a), compare(under, x, b))) if whole(a) and whole(b) else None)
rule("I", "{V}で割ると{V}(余る|あまる|になる)", lambda d, m: is_int(lambda x: compare("==", math("%", x, d), m)) if whole(d) and whole(m) else None)
rule("I", "{V}で割った(とき(の)?)?余りが{V}(になる|である|の)", lambda d, m: is_int(lambda x: compare("==", math("%", x, d), m)) if whole(d) and whole(m) else None)
rule("A", V + "の各(要素|値|数|数値)を{V}倍(にする|する)", lambda a, n: each(a, lambda x: times(x, n)))
rule("A", V + "の各(要素|値|数|数値)に{V}を(足す|加える|加算する)", lambda a, n: each(a, lambda x: plus(x, n)) if whole(n) else None)
rule("A", V + "の各(要素|値|数|数値)から{V}を引く", lambda a, n: each(a, lambda x: minus(x, n)) if whole(n) else None)
rule("A", V + "の各(要素|値|数|数値)を{V}乗(にする|する)", lambda a, n: each(a, lambda x: power(x, n)))
rule("A", V + "を(すべて|全部|それぞれ)?{V}倍(にする|する)", lambda a, n: each(a, lambda x: times(x, n)) if inner(a.type) else times(a, n))
rule("A", V + "を(逆|逆順|逆さま|反対)(に|の順に)?(する|並べる)", lambda a: call("reverse", a))
rule("V", V + "を(逆|逆順|逆さま|反対)(に|の順に)?(した|並べた)(もの|文字列|リスト)?", lambda a: call("reverse", a))
rule("A", V + "を(逆|逆順|逆さま|反対)に(して|し)返す", lambda a: call("reverse", a))
rule("A", V + "を" + SORT_UP + "(に|で)?(並べて|ソートして|並べ替えて)返す", lambda a: call("sort", a))
rule("A", V + "を" + SORT_DOWN + "(に|で)?(並べて|ソートして|並べ替えて)返す", descending)
rule("A", V + "を{V}回(繰り返す|くり返す|並べる)", lambda a, n: call("join", comp(span(ZERO, n), None, lambda i, _: a)) if inner(a.type) and whole(n) else None)
rule("V", V + "を{V}回(繰り返した|くり返した|並べた)(もの|文字列|リスト)?", lambda a, n: call("join", comp(span(ZERO, n), None, lambda i, _: a)) if inner(a.type) and whole(n) else None)
rule("V", V + "(の|から)?" + ALL + "(要素|値|数)?を(すべて|全て|全部)?(掛け合わせた|掛けた|かけ合わせた)(値|もの|数|結果)", lambda a: call("product", a))
rule("V", V + "(の|から)?" + ALL + "(要素|値|数)?を(すべて|全て|全部)?(足した|足し合わせた|合計した)(値|もの|数|結果)", total)
rule("V", "{N}を(除いた|除外した|取り除いた)(残りの)?(数の|値の|要素の)?" + "(合計|和)", lambda p: ("implicit then", ANY, lambda a: total(without(a, p))), 0.3)
rule("V", "{N}を(除いた|除外した|取り除いた)(残りの)?(数の|値の|要素の)?" + "(平均|平均値)", lambda p: ("implicit then", ANY, lambda a: math("/", total(without(a, p)), length(without(a, p)))), 0.3)
rule("V", V + "(の|から)" + FRONT + "(の|から){V}(個|つ|文字|番目まで)(の)?" + UNIT, lambda a, n: cut(a, ZERO, n) if inner(a.type) and whole(n) else None)
rule("V", V + "(の|から)" + BACK + "(の|から){V}(個|つ|文字)(の)?" + UNIT, lambda a, n: cut(a, minus(length(a), n), length(a)) if inner(a.type) and whole(n) else None)
for words, f in (("(最も|一番|いちばん)(長い|多い)", by_length("max")), ("(最も|一番|いちばん)短い", by_length("min"))):
    rule("V", words + "(文字列|単語|語|名前|リスト)", lambda f=f: ("implicit then", NESTED, f), 0.4)
    rule("V", V + IN + words + "(文字列|単語|語|名前|リスト|もの|要素)", f, 0.01)
for words, name in ((BIG, "max"), (SMALL, "min")):
    rule("V", words + N, lambda p, name=name: ("implicit then", p, lambda a: call(name, a)), 0.5)
    for where in (V + IN, ""):
        pass
    rule("V", V + IN + words + "(点|日|人|もの|値|要素|数)の(インデックス|位置|番号|添字)", lambda a, name=name: (m := call(name, a)) and place(a, m), 0.02)
rule("V", "偶数番目の(要素|値|数|文字)", lambda: ("implicit then", ANY, lambda a: comp(a, lambda x, i: ODD(i, None))), 0.55)
rule("V", "奇数番目の(要素|値|数|文字)", lambda: ("implicit then", ANY, lambda a: comp(a, lambda x, i: EVEN(i, None))), 0.55)
rule("V", V + IN + "偶数番目の(要素|値|数|文字)", lambda a: comp(a, lambda x, i: ODD(i, None)), 0.05)
rule("V", V + IN + "奇数番目の(要素|値|数|文字)", lambda a: comp(a, lambda x, i: EVEN(i, None)), 0.05)
rule("V", V + "に(共通する|共通の|両方に含まれる)" + "(要素|値|数|文字|単語|もの)", lambda p: unique(comp(index(p, ZERO), lambda x, i: every(p, lambda a, j: within(x, a)))) if inner(inner(p.type) or "") else None)
rule("V", V + "にあって{V}にない" + "(要素|値|数|文字|単語|もの)", lambda a, b: comp(a, lambda x, i: k.no(within(x, b))))
rule("A", V + "(の中)?(に|には){V}(が|は)(いくつ|何個|何回|何人)(ある|含まれている|含まれる|出てくる|いる|現れる)か(を)?(数える|求める|返す|調べる)", copies)
rule("A", V + "(の中)?(に|には)" + N + "(が|は)(いくつ|何個|何回|何人|何文字)(ある|含まれている|含まれる|出てくる|いる|現れる)か(を)?(数える|求める|返す|調べる)", lambda a, p: length(keep(a, p)))
rule("A", V + "(の中)?(に|には){M}" + N + "(が|は)(いくつ|何個|何回|何人|何文字)(ある|含まれている|含まれる|出てくる|いる|現れる)か(を)?(数える|求める|返す|調べる)", lambda a, m, p: length(keep(a, also(m, p))))
rule("Q", V + "(の中に|に)同じ(数|値|要素|文字|もの)が(2回以上|複数回|2つ以上|複数)" + "(出てくる|ある|含まれる|含まれている|現れる)", lambda a: (d := distinct(a)) and k.no(d))
rule("Q", V + "(の中に|に)同じ(数|値|要素|文字|もの)が(ない|1つもない)", distinct)
rule("Q", V + "(が|は)(空|空っぽ)(である)?", lambda a: compare("==", length(a), ZERO) if inner(a.type) else None)
rule("A", V + "(だけ|のみ)?(が|を)(教える|知る|出す|見る|集める|抜き出す|拾う|書き出す)", lambda v: v)
rule("A", Q + "か(を|どうかを)?(返す|チェックする|判定する|調べる|確認する|確かめる|判断する|評価する|教える)", lambda q: q)
rule("A", Q + "か(どうか)?", lambda q: q, 0.1)
rule("A", V + "(から|の中から|の)" + N + "(を|だけを|をすべて|を全部)(消す|なくす|捨てる)", without)
rule("A", V + "(に|の)(重複|同じ値|同じ数)を(なくす|1つにする|1つにまとめる|消す)", unique)

rule("V", "{N}(だけ|のみ)?を(すべて|全部)?(足した|合計した|足し合わせた)(合計|値|もの|数|結果)", lambda p: ("implicit then", p, total), 0.4)
rule("V", "{M}{N}(だけ|のみ)?を(すべて|全部)?(足した|合計した|足し合わせた)(合計|値|もの|数|結果)", lambda m, p: ("implicit then", also(m, p), total), 0.4)
rule("I", "{V}でも{V}でも割り切れる", lambda a, b: is_int(lambda x: k.both(divides(a, x), divides(b, x))) if whole(a) and whole(b) else None)
rule("NA", "(うるう年|閏年)", lambda: is_int(lambda x: k.both(divides(num(4), x), k.either(k.no(divides(num(100), x)), divides(num(400), x)))))
for words, name in (("大文字", "upper"), ("小文字", "lower")):
    for where, at in ((FRONT, lambda a: ZERO), (BACK, lambda a: minus(length(a), ONE))):
        rule("A", V + "の" + where + "の(1)?文字(だけ)?を" + words + "に(する|変換する|変える)", lambda a, name=name, at=at: comp(a, lambda c, i: TRUE, lambda c, i: k.choose(compare("==", i, at(a)), call(name, c), c)) if a.type == TEXT else None)
rule("V", V + IN + "(真ん中|中央)の(値|要素|文字|数)", lambda a: index(a, math("/", length(a), TWO)) if inner(a.type) else None)
rule("V", V + "の(中央値)", lambda a: index(call("sort", a), math("/", length(a), TWO)) if a.type == "seq<int>" else None)
rule("V", "{V}という(文字|単語|数|値|数字|文字列)", lambda v: v)
rule("A", V + "(から|の中から|の)?{V}" + OUT + "(除く|取り除く|消す|" + TAKE + "する)", lambda a, x: comp(a, lambda c, i: compare("!=", c, x)) if inner(a.type) == x.type else comp(a, lambda c, i: k.no(within(c, x))) if a.type == x.type else None, 0.1)
rule("V", V + "(から|の中から|の)?{V}" + OUT + "(除いた|取り除いた|消した|" + TAKE + "した)(もの|リスト|文字列|配列)", lambda a, x: comp(a, lambda c, i: compare("!=", c, x)) if inner(a.type) == x.type else comp(a, lambda c, i: k.no(within(c, x))) if a.type == x.type else None, 0.1)
for where, f in ((FRONT, lambda a: cut(a, ONE, length(a))), (BACK, lambda a: cut(a, ZERO, minus(length(a), ONE)))):
    WHAT = where + "の(要素|文字|値|数|1つ)を"
    rule("A", V + "(から|の)?" + WHAT + "(除く|取り除く|消す|" + TAKE + "する)", f)
    rule("V", V + "(から|の)?" + WHAT + "(除いた|取り除いた|消した|" + TAKE + "した)(もの|リスト|文字列|配列|残り)", f)
    rule("V", WHAT + "(除いた|取り除いた|消した|" + TAKE + "した)(もの|リスト|文字列|配列|残り)", lambda f=f: ("implicit then", ANY, f), 0.4)
    rule("V", ALL + N + "の" + where + "の(文字|要素|値)", lambda p, first=where == FRONT: ("implicit then", p, lambda a: each(a, lambda x: index(x, ZERO if first else minus(length(x), ONE)))), 0.4)
    rule("V", V + IN + "(各|すべての|全ての|それぞれの)" + N + "の" + where + "の(文字|要素|値)", lambda a, p, first=where == FRONT: each(keep(a, p), lambda x: index(x, ZERO if first else minus(length(x), ONE))))
trimmed = lambda a: cut(call("sort", a), ONE, minus(length(a), ONE))      # noqa: E731
for words, f in (("(平均|平均値|平均点)", lambda a: math("/", total(a), length(a))), ("(合計|和)", total)):
    rule("V", V + "(から|の)?(最大値|最高点)と(最小値|最低点)を(除いた|除外した|取り除いた)" + words, lambda a, f=f: f(trimmed(a)))
OFF = "を(除いた|除外した|取り除いた|抜いた|外した)(残りの|値の|数の|もの?の|中の|うちの)?"
rule("V", "{N}" + OFF + "{K}", lambda p, f: ("implicit then", ANY, lambda a: f(without(a, p), None) if without(a, p) else None), 0.35)
rule("V", V + "(から|の中から|の)?{N}" + OFF + "{K}", lambda a, p, f: f(r, None) if (r := without(a, p)) else None, 0.05)
rule("V", "{V}" + OFF + "{K}", lambda x, f: ("implicit then", ANY, lambda a: f(comp(a, lambda c, i: compare("!=", c, x)), None)) if x.op == "num" else None, 0.35)
rule("V", V + "(から|の中から|の)?{V}" + OFF + "{K}", lambda a, x, f: f(comp(a, lambda c, i: compare("!=", c, x)), None) if inner(a.type) == x.type else None, 0.05)
for WHAT, name in (("(最大値|最高点|一番大きい値|最も大きい値)", "max"), ("(最小値|最低点|一番小さい値|最も小さい値)", "min")):
    gone = lambda a, name=name: comp(a, lambda c, i: compare("!=", i, place(a, m))) if (m := call(name, a)) else None      # noqa: E731,B023
    rule("V", V + "(から|の中から|の)?" + WHAT + OFF + "{K}", lambda a, f, gone=gone: f(r, None) if (r := gone(a)) else None, 0.05)
    rule("V", WHAT + OFF + "{K}", lambda f, gone=gone: ("implicit then", ANY, lambda a: f(r, None) if (r := gone(a)) else None), 0.35)
rule("K", "{V}との差", lambda v: is_int(lambda x: absolute(minus(x, v))) if whole(v) else None)
rule("A", V + "の?{N}を(先に|前に|左に)(、)?{N}を(後に|後ろに|あとに|右に)(する|並べる|まとめる|置く|集める)", lambda a, p, q: plus(comp(a, p), comp(a, q)) if comp(a, p) and comp(a, q) else None)
rule("A", "{N}を(先に|前に|左に)(、)?{N}を(後に|後ろに|あとに|右に)(する|並べる|まとめる|置く|集める)", lambda p, q: ("implicit then", ANY, lambda a: plus(comp(a, p), comp(a, q)) if comp(a, p) and comp(a, q) else None), 0.3)
rule("V", "{V}から{V}まで(1つずつ|順に|1ずつ)?(減らした|減る|下がる|カウントダウンする|カウントダウンした|逆に数えた)(数|整数)?(の(リスト|配列|並び))?", lambda a, b: call("reverse", span(b, plus(a, ONE))) if whole(a) and whole(b) else None)
rule("A", "{V}から{V}まで(を)?(カウントダウン|逆に数え|1ずつ減ら)(する|る|す)", lambda a, b: call("reverse", span(b, plus(a, ONE))) if whole(a) and whole(b) else None)
rule("V", "{V}の倍数を(小さいほうから|小さい方から|小さい順に|最初から)?{V}(個|つ)(並べた|集めた)?(もの|リスト|配列)?", lambda n, m: comp(span(ONE, plus(m, ONE)), None, lambda i, _: times(i, n)) if whole(n) and whole(m) else None)
rule("A", "{V}の倍数を(小さいほうから|小さい方から|小さい順に|最初から)?{V}(個|つ)(並べる|集める|作る|求める)", lambda n, m: comp(span(ONE, plus(m, ONE)), None, lambda i, _: times(i, n)) if whole(n) and whole(m) else None)
padded = lambda a, n, x, front: (lambda w: plus(w, a) if front else plus(a, w))(call("join", comp(span(length(a), n), None, lambda i, _: make(a.type, "list", x)))) if inner(a.type) == x.type and whole(n) else None      # noqa: E731
as_char = lambda v: k.char(str(v.args[0])) if v.op == "num" and 0 <= v.args[0] < 10 else v if v.type == "char" else None                                      # noqa: E731
for words, front in (("(前|左|頭|先頭)", True), ("(後ろ|右|末尾|最後)", False)):
    rule("A", V + "の(長さ|文字数|桁数)が{V}(文字|桁)?になるまで{V}を" + words + "(に|から)(つける|付ける|足す|加える|埋める|入れる)", lambda a, n, x, front=front: padded(a, n, as_char(x), front) if a.type == TEXT and as_char(x) else padded(a, n, x, front))
    rule("A", V + "の?" + words + "(に|を|から){V}(を|で)(つけ|付け|足し|加え|埋め|入れ)て(、)?{V}(文字|桁)に(する|そろえる|揃える)", lambda a, x, n, front=front: padded(a, n, as_char(x), front) if a.type == TEXT and as_char(x) else padded(a, n, x, front))
rule("Q", "(同じ|等しい)" + "(値|数|数字|文字|もの|要素)が(隣り?(どうし|同士)?に|連続して|続けて|2つ以上)?(並んでいる|並ぶ|続いている|続く|隣り合う|隣り合っている)", lambda: ("implicit then", ANY, lambda a: some(span(ONE, length(a)), lambda i, _: compare("==", index(a, minus(i, ONE)), index(a, i)))), 0.2)
rule("Q", V + "(に|で|の中で|の中に)?(同じ|等しい)" + "(値|数|数字|文字|もの|要素)が(隣り?(どうし|同士)?に|連続して|続けて)?(並んでいる|並ぶ|続いている|続く|隣り合う|隣り合っている)(ところがある|場所がある|部分がある)?", lambda a: some(span(ONE, length(a)), lambda i, _: compare("==", index(a, minus(i, ONE)), index(a, i))) if inner(a.type) else None)
for words, op in (("(上がった|増えた|高くなった|大きくなった|上回った)", "<"), ("(下がった|減った|低くなった|小さくなった|下回った)", ">")):
    rule("V", "前の?(日|回|値|数|月|年|人|もの)?(より|から)?(も)?(\\w{1,3}が)?" + words + "(日|回|ところ|数|値|月|年)(の数|の回数|数|が何(日|回)あるか)", lambda op=op: ("implicit then", ANY, lambda a: length(comp(span(ONE, length(a)), lambda i, _: compare(op, index(a, minus(i, ONE)), index(a, i)))) if inner(a.type) == "int" else None), 0.3)
rule("V", V + "の(前半|前半分|最初の半分)", lambda a: cut(a, ZERO, math("/", length(a), TWO)) if inner(a.type) else None)
rule("V", V + "の(後半|後ろ半分|後半分|残りの半分)", lambda a: cut(a, math("/", length(a), TWO), length(a)) if inner(a.type) else None)
once = lambda a: comp(a, lambda x, i: k.either(compare("==", i, ZERO), compare("!=", x, index(a, minus(i, ONE)))))      # noqa: E731
SAME_RUN = "(同じ|等しい)(値|文字|数|要素|もの)が(続いている|続く|連続する|連続している)(ところ|部分|もの|場合)?(は|を)"
rule("A", SAME_RUN + "1つに(まとめる|する)", lambda: ("implicit then", ANY, once), 0.3)
rule("A", V + "(の|で|の中で|の中の)?(連続する|連続した|続いた)(重複|同じ値|同じ文字|同じ要素|重複要素|重複する要素)を(1つにまとめる|1つにする|" + TAKE + "する|取り除く|除く)", once)
rule("A", "{N}(は|を|だけを){V}に(する|変える|置き換える|変換する)", lambda p, v: ("implicit then", ANY, lambda a: replaced(a, p, v)), 0.3)
rule("A", "{N}はそのまま(で)?{N}(は|を){V}に(する|変える|置き換える|変換する)", lambda q, p, v: ("implicit then", ANY, lambda a: replaced(a, p, v)), 0.3)
rule("Q", V + "(が|は)" + N + "(だけ|のみ)(で|から)?(できている|構成されている|構成される|なる|なっている|である|を含む)?", lambda a, p: every(a, p) if inner(a.type) else None)
rule("A", V + "を(全部|すべて|全て)?(つなげ|つない|連結し|結合し|まとめ)(て|で)?(1つの)?(文字列|リスト|配列)に(する|まとめる)", lambda p: call("join", p))
rule("A", V + "を{V}乗する", lambda x, n: power(x, n) if whole(x) else each(x, lambda y: power(y, n)))
rule("A", V + "から{V}を引く", lambda a, b: minus(a, b) if whole(a) else None)
rule("A", V + "に{V}を掛ける", lambda a, b: times(a, b) if whole(a) else None)
rule("A", V + "を{V}で割る", lambda a, b: math("/", a, b) if whole(a) else None)
MANY = "(いくつ|何個|何回|何人|何文字|何日|何件|何回目|何単語)"
for more, build in (("", lambda a, p: length(keep(a, p))), ("{M}", lambda a, m, p: length(keep(a, also(m, p))))):
    rule("A", V + "(の中)?(で|では|のうち|に|には)" + more + N + "(が|は)" + MANY + "(ある|含まれている|含まれる|出てくる|いる|現れる)か(を)?(数える|求める|返す|調べる|教える)?", build)
    rule("A", more + N + "(が|は)" + MANY + "(ある|含まれている|含まれる|出てくる|いる|現れる)か(を)?(数える|求める|返す|調べる|教える)?", lambda *rest, build=build: ("implicit raw", build, rest), 0.4)

for words, op in (("以上", ">="), ("以下", "<="), ("未満", "<")):
    rule("NA", "{V}文字" + words, lambda n, op=op: on(TEXT)(lambda x: compare(op, length(x), n)) if whole(n) else None)
rule("V", "(各|それぞれの|すべての|全ての)" + N + "の{K}(のリスト|の一覧)?", lambda p, f: ("implicit then", p, lambda a: each(a, lambda x: f(x, None))), 0.3)
rule("V", V + IN + "(各|それぞれの)" + N + "の{K}(のリスト|の一覧)?", lambda a, p, f: each(keep(a, p), lambda x: f(x, None)))
rule("V", V + "を(順に|順番に)?(並べた|集めた|まとめた|入れた|格納した)(リスト|配列|もの|文字列)", lambda v: v if inner(v.type) else None)
rule("A", V + "を(リスト|配列|1つのリスト)に(する|まとめる|入れる)", lambda v: v if inner(v.type) else None)
rule("V", V + "を(入れ替えた)(リスト|配列|もの|組)", lambda p: call("reverse", p) if p.op == "list" else None)
COMES = "(に|で)(出てくる|現れる|見つかる|登場する)"
rule("V", V + IN + FRONT + COMES + N, lambda a, p: scalar(a, p))
rule("V", V + IN + FRONT + COMES + "{M}" + N, lambda a, m, p: scalar(a, also(m, p)))
rule("V", V + IN + FRONT + "の{M}" + N, lambda a, m, p: scalar(a, also(m, p)), 0.05)
rule("V", V + IN + BACK + COMES + N, lambda a, p: scalar(a, p, True))
rule("V", V + IN + BACK + COMES + "{M}" + N, lambda a, m, p: scalar(a, also(m, p), True))
backwards = lambda n: as_number(call("reverse", base(absolute(n), 10)))      # noqa: E731
rule("V", V + "の(各)?(桁|数字)を(逆|逆順|反対)に(した|並べた)(数|整数|もの|値)", backwards)
rule("V", "(各)?(桁|数字)を(逆|逆順|反対)に(した|並べた)(数|整数|もの|値)", lambda: ("with number", backwards), 0.2)
rule("A", V + "の(各)?(桁|数字)を(逆|逆順|反対)に(する|並べる)", backwards)
rule("A", V + "を{V}乗して(足す|合計する|足し合わせる|すべて足す|合計を求める)", lambda a, n: total(each(a, lambda x: power(x, n))) if whole(n) else None)
rule("V", "重複(を|した要素を|する要素を)(除いた|取り除いた|除く|なくした)(要素|値|数|もの|文字)?", lambda: ("implicit then", ANY, unique), 0.3)
rule("V", "(重複を除いた|重複なしの)" + N, lambda p: ("implicit then", p, unique), 0.25)
for words, name in (("(最大値|最高点|(最大の|一番大きい|いちばん大きい|最も大きい)(要素|値|数))", "max"), ("(最小値|最低点|(最小の|一番小さい|いちばん小さい|最も小さい)(要素|値|数))", "min")):
    gone = lambda a, name=name: plus(cut(a, ZERO, place(a, call(name, a))), cut(a, plus(place(a, call(name, a)), ONE), length(a)))      # noqa: E731
    rule("A", V + "(から|の)?" + words + "を1つ(だけ)?(除く|取り除く|消す|" + TAKE + "する)", gone)
    rule("A", V + "(から|の)?" + words + "を(すべて)?(除く|取り除く|消す|" + TAKE + "する)", lambda a, name=name: comp(a, lambda x, i: compare("!=", x, call(name, a))), 0.05)
rule("V", V + "の(累計|累積の合計|これまでの合計)", lambda a: comp(a, None, lambda x, i: total(cut(a, ZERO, plus(i, ONE)))))
for words in ("偶数番目", "奇数番目"):
    rule("V", V + "の" + words, lambda a, p=ODD if words[0] == "偶" else EVEN: comp(a, lambda x, i: p(i, None)), 0.1)
rule("Q", V + "の{K}が(すべて|全部|互いに)?(同じ|等しい|一致する)", lambda a, f: every(keys, lambda x, i: compare("==", x, index(keys, ZERO))) if (keys := each(a, lambda x: f(x, None))) else None)
rule("A", Q + "かどうかを(比べる|見る|知る|教える|答える)", lambda q: q)
rule("V", V + IN + "(前|直前|1つ前)の(値|要素|数|日|もの)より(も)?(大きい|大きく|増えた|増えている|高い|上がった|多い)(要素|値|数|日|もの)", lambda a: comp(a, lambda x, i: k.both(compare(">", i, ZERO), compare(">", x, index(a, minus(i, ONE))))))
rule("V", V + IN + "(前|直前|1つ前)の(値|要素|数|日|もの)より(も)?(小さい|小さく|減った|減っている|低い|下がった|少ない)(要素|値|数|日|もの)", lambda a: comp(a, lambda x, i: k.both(compare(">", i, ZERO), compare("<", x, index(a, minus(i, ONE))))))
rule("A", V + "を(すべて|全て|全部)?(順に|順番に)?並べる", lambda v: v if inner(v.type) and v.op != "var" else None, 0.05)
rule("A", V + "に(する|まとめる)", lambda v: v if inner(v.type) and v.op != "var" else None, 0.1)
rule("G", "(全員|みんな|人)", lambda: ANY)
rule("V", "(全員|みんな|すべて|全部)", lambda: ("implicit then", ANY, lambda a: a), 0.6)
rule("Q", "(全員|みんな|すべて|全部)が{IS}", lambda p: ("implicit then", ANY, lambda a: every(a, p)), 0.3)
rule("V", V + IN + "(上位|大きいほうから|大きい方から|大きい順に|高い順に){V}(個|つ|人|位|件|名)?(までの|の)?" + UNIT, lambda a, n: cut(s, ZERO, n) if whole(n) and (s := descending(a)) else None)
rule("V", V + IN + "(下位|小さいほうから|小さい方から|小さい順に|低い順に){V}(個|つ|人|位|件|名)?(までの|の)?" + UNIT, lambda a, n: cut(s, ZERO, n) if whole(n) and (s := call("sort", a)) else None)
for words, name in (("(最大値|最高点)", "max"), ("(最小値|最低点)", "min")):
    rule("V", V + IN + words + "が何番目(にある)?か", lambda a, name=name: (m := call(name, a)) and place(a, m))
    rule("V", V + IN + words + "が何番目(にある)?か", lambda a, name=name: (m := call(name, a)) and plus(place(a, m), ONE), 0.02)
rule("V", V + "(の中で|の中の|の)?{V}が何番目(にある)?か", place)
rule("V", V + "(の中で|の中の|の)?{V}が何番目(にある)?か", lambda a, x: plus(place(a, x), ONE), 0.02)
rule("I", "{V}が(付く|つく|ある|入る|入っている|含まれる|含まれている)", lambda a: Pred(lambda x, i: within(a, x) if inner(x.type) else None))
rule("A", V + "の(各)?(文字|要素|単語)?の?間に{V}を(入れる|はさむ|挟む)", lambda a, x: between_each(a, x))
rule("V", V + IN + BACK + "から{V}(番目|つ目|個目)の" + UNIT, lambda a, n: index(a, minus(length(a), n)) if whole(n) else None)
rule("V", V + "(の|から)?(前から|最初から|左から){V}(番目|つ目|個目)の" + UNIT, lambda a, n: index(a, minus(n, ONE)) if inner(a.type) and whole(n) else None)
rule("V", V + "(の|から)?{V}(番目|つ目|個目)までの?" + UNIT, lambda a, n: cut(a, ZERO, n) if inner(a.type) and whole(n) else None, 0.05)
rule("V", "{V}(番目|つ目|個目)までの?" + UNIT, lambda n: ("implicit raw", lambda a, n: cut(a, ZERO, n), (n,)) if whole(n) else None, 0.55)
rule("A", V + "{G}があれば(取り除く|除く|消す|削除する)", without, 0.05)
rule("A", V + "{G}があるなら(取り除く|除く|消す|削除する)", without, 0.05)
rule("A+", "{G}があるなら(取り除く|除く|消す|削除する)", lambda p: ("implicit raw", without, (p,)), 0.5)
rule("A", "{V}と{V}を入れ替える", lambda x, y: ("implicit then", ANY, lambda a: comp(a, None, lambda c, i: k.choose(compare("==", c, x), y, k.choose(compare("==", c, y), x, c)))) if x.op == y.op == "num" else None, 0.2)
rule("A", V + "の(単語の)?(順番|並び|順序)を(逆|反対)にする", lambda a: call("reverse", a))
rule("Q", V + "が{V}と{V}の(間|範囲)(にある|に入る|に入っている|に含まれる|内である)", lambda x, a, b: k.both(compare("<=", a, x), compare("<=", x, b)) if whole(x) else None)
rule("Q", V + "が{V}から{V}の(間|範囲)(にある|に入る|に入っている|に含まれる|内である)", lambda x, a, b: k.both(compare("<=", a, x), compare("<=", x, b)) if whole(x) else None)
rule("Q", V + IN + "(最大値|最小値|最高点|最低点)?{V}が{V}(回|個|つ)以上(出てくる|ある|含まれる|現れる)", lambda a, x, n: compare(">=", copies(a, x), n) if whole(n) else None)
for words, name in (("(最大値|最高点)", "max"), ("(最小値|最低点)", "min")):
    rule("Q", V + IN + words + "が{V}(回|個|つ)以上(出てくる|ある|含まれる|現れる)", lambda a, n, name=name: compare(">=", copies(a, call(name, a)), n) if whole(n) else None)
    rule("Q", V + IN + words + "が(1つだけ|1回だけ|1つしかない|1回しかない)(出てくる|ある|含まれる|現れる|である)?", lambda a, name=name: compare("==", copies(a, call(name, a)), ONE))
rule("Q", V + "の" + FRONT + "と" + BACK + "(の(文字|要素|値))?が(同じ|等しい|一致する)(文字|値|数)?(である)?", lambda a: compare("==", index(a, ZERO), index(a, minus(length(a), ONE))) if inner(a.type) else None)
rule("Q", "(2つの)?(数|数字|値)?を?足して{V}になる(組|ペア|組み合わせ|2つの数)が" + HAS, lambda s: ("implicit then", ANY, lambda a: some(a, lambda x, i: some(cut(a, ZERO, i), lambda y, j: compare("==", plus(x, y), s)))), 0.3)
rule("Q", V + "(に|の中に)" + "{G}が(含まれていない|含まれない|ない|1つもない|存在しない)", lambda a, p: every(a, negative(p)) if inner(a.type) else None)
rule("NA", "完全数", lambda: is_int(lambda n: k.both(compare(">", n, ONE), compare("==", call("sum", comp(span(ONE, n), lambda d, i: divides(d, n))), n))))
rule("V", V + "の(10|十)の位(の数字|の数)?", lambda n: math("%", math("/", absolute(n), TEN), TEN) if whole(n) else None)
rule("V", V + "の(100|百)の位(の数字|の数)?", lambda n: math("%", math("/", absolute(n), num(100)), TEN) if whole(n) else None)
for n, words in ((1, "(1の位|一の位)"), (10, "(10の位|十の位)"), (100, "(100の位|百の位)")):
    rule("V", words + "(の数字|の数)?", lambda n=n: ("with number", lambda x: math("%", math("/", absolute(x), num(n)), TEN)), 0.2)
rule("V", "空の(リスト|配列)", lambda: make("seq<int>", "list"))
rule("V", "空(の)?文字(列)?", lambda: k.text(""))
rule("A", Q + IF + V + "((、)?(そうでなければ|" + ELSE[1:-1] + "))" + V + "(を返す|にする)?", k.choose, 0.05)
rule("A", V + "(を|に)(そろえる|揃える|統一する)", lambda v: None)
rule("A", V + "を大文字に(そろえる|揃える|する|変える)", lambda a: deep(a, lambda c: call("upper", c)))
rule("A", V + "を小文字に(そろえる|揃える|する|変える)", lambda a: deep(a, lambda c: call("lower", c)))
rule("V", V + "の(各)?(値|要素|数)?(から){V}を引いた(値)?(もの|リスト|配列)?", lambda a, n: each(a, lambda x: minus(x, n)) if whole(n) else None)
rule("V", "(すべての|全ての|各)(値|要素|数)から{V}を引いた(値)?(の)?(もの|リスト|配列)?", lambda n: ("implicit raw", lambda a, n: each(a, lambda x: minus(x, n)), (n,)) if whole(n) else None, 0.4)
rule("V", V + "(の各(値|要素|数))?を{V}で割った(商|値|結果|余り)?の?(もの|リスト|配列)", lambda a, n: each(a, lambda x: math("/", x, n)) if whole(n) else None)
rule("V", V + "(の各(値|要素|数))?を{V}で割った余りの?(もの|リスト|配列)", lambda a, n: each(a, lambda x: math("%", x, n)) if whole(n) else None)
rule("A", V + "(だけ|のみ)(取り出す|返す|残す|選ぶ|抜き出す|表示する|集める)", lambda v: v if inner(v.type) else None)
rule("A", V + "を(順に)?(並べる|つなげる|つなぐ|くっつける)", lambda v: v if v.type == TEXT else call("join", v), 0.1)

# 呼び方だけの語（与えられた、整数の、…）
GIVEN = "(引数で与えられた|引数に与えられた|引数として与えられた|2つの数|2つの整数|2つの正の数|英単語の|与えられた|指定された|渡された|入力された|入力の|入力|引数の|引数|その|この|元の|整数の|整数|数値の|数の|数字の|文字列の|文字列|単語の|ソートされた|ソート済みの|空でない|正の整数の|正の|任意の|10進数の|10進|2進|非負の|要素の|値の|1つの|ある|特定の|入れ子になった|混合|複数の|複数の異なる|入れ子の|タプルの|リストの|バイナリ)"
rule("V", GIVEN + "{REF}", lambda v: v)
rule("V", "{REF}", lambda v: v)
rule("REF", GIVEN + "{REF}", lambda v: v)
rule("V", V + "と" + V, lambda a, b: make(f"seq<{a.type}>", "list", a, b) if a.type == b.type and a is not b else None, 0.05)
rule("V", V + "と" + V, lambda a, b: make(a.type, "list", *a.args, b) if a.op == "list" and inner(a.type) == b.type else None, 0.05)


@dataclass
class Asked:
    """読み取った頼み。"""
    expr: object                          # keisan.V か None
    unread: list = field(default_factory=list)      # 使わなかった文
    why: str = ""                         # 読めなかったわけ
    parted: tuple = ()                    # 答えが分かれる例 (引数, 答え, 別の答え)
    from_words: bool = False              # 並べ方を見ないで、出てくる語から組み立てたもの（推測）
    skipped: str = ""                     # 読めずに飛ばしたところ。空でなければ、推測


CONDITION = re.compile("偶数|奇数|正|負|素数|重複|最|各|全|倍数|約数|逆|異|同|共通|回文|大文字|小文字|母音|子音|番目|次|別|他|桁|順")


class Reader:
    """params: [(名前, 型)]。日本語の中の「リスト」「n」などが、どの引数かを決める。"""

    def __init__(self, params, result=None, focus=None):
        self.params, self.result = [(n, k.var(n, t)) for n, t in params], result
        self.lists = [v for _, v in self.params if inner(v.type) and v.type != TEXT]
        self.texts = [v for _, v in self.params if v.type == TEXT]
        self.ints = [v for _, v in self.params if v.type == "int"]
        self.words = {}
        if focus is not None:                                          # 「〜して、…」の続き。言われていないものは、前の結果
            kind = "texts" if focus.type == TEXT else "ints" if focus.type == "int" else "lists"
            setattr(self, kind, [focus] + [x for x in getattr(self, kind) if x not in k.free(focus)])
        self.focus = focus

    def refs(self, t, names):
        """文章の中で、引数を指す語 → [(始め, 終わり, 式, 点)]。"""
        out = []

        def add(pattern, group):
            for m in re.finditer(pattern, t):
                out.extend((m.start(), m.end(), v, 0.3 * n) for n, v in enumerate(group) if v is not None)
        add(r"(リストのリスト|2次元配列|2次元リスト|行列|入れ子リスト|ネストしたリスト|タプルのリスト|タプルリスト)", [v for v in self.lists if inner(inner(v.type))] or self.lists)
        add(r"(リスト|配列|タプル|組|シーケンス|数列|集合|データセット|並び|データ)", self.lists or self.texts)
        add(r"(文字列|単語|文章|テキスト|文|語|メッセージ|フレーズ)", self.texts)
        add(r"(文字列リスト|文字列配列|単語リスト|単語のリスト)", self.lists + [call("words", v) for v in self.texts])
        add(r"(別の|他の|もう1つの|2番目の|第2の|2つ目の)(リスト|配列|タプル)", self.lists[1:])
        add(r"(1番目の|最初の|第1の|1つ目の)(リスト|配列|タプル)", self.lists[:1])
        add(r"(サブリスト|部分リスト|部分配列)", self.lists[1:])
        add(r"(タプルリスト|入れ子リスト|リストのリスト|リスト|タプル|配列)", [call("join", v) for v in self.lists if inner(inner(v.type) or "")])
        add(r"((配列|リスト|タプル|シーケンス)(の)?(すべての|全ての)?要素)", self.lists)
        add(r"(偶数|奇数)", self.ints)
        add(r"(非負数|非負整数|正の整数|正の数)", self.ints)
        add(r"(?<![A-Za-z0-9_])[a-zA-Z](?![A-Za-z0-9_])", [v for v in self.ints] if self.ints else self.texts)
        for m in re.finditer(r"((?:[ァ-ヶー一-龠A-Za-z]{1,8}の){1,2})(リスト|配列|一覧|並び|表|列)", t):          # 「テストの点のリスト」。条件の語が混じるものは、呼び名とみない
            if len(self.lists) == 1 and not CONDITION.search(m[1]):
                out.append((m.start(), m.end(), self.lists[0], 0.2))
        for m in re.finditer(r"([A-Za-z0-9]+)(?=という|で始|で終|から始|を含)", t):
            out.append((m.start(), m.end(), k.char(m[1]) if len(m[1]) == 1 else k.text(m[1]), 0.05))
        for m in re.finditer("ゼロ", t):
            out.append((m.start(), m.end(), ZERO, 0.1))
        add(r"(整数|数値|数字|数|値|自然数|10進数|番号|引数)", self.ints)
        add(r"(文字|部分文字列|パターン)", self.texts[::-1])
        for count, group in ((n, g) for g in (self.ints, self.lists, self.texts) for n in [len(g)] if n > 1):
            both = make(f"seq<{group[0].type}>", "list", *group) if len({v.type for v in group}) == 1 else None
            if both and len(self.params) == count:                      # 「文字列の長さが同じか」のように、2つあることを言わないとき
                add(r"(文字列|単語)" if group is self.texts else r"(リスト|配列)" if group is self.lists else r"(数|整数|値)", [None] * 3 + [both])
            noun = "(整数|数値|数|数字|値|自然数)" if group is self.ints else "(リスト|配列|タプル|数列|集合)" if group is self.lists else "(文字列|単語|文)"
            if both:
                add(rf"{count}つの(与えられた|入力|正の|ソートされた|整数の|文字列)*{noun}", [both])
                out += [(m.start(), m.end(), both, 0.8) for m in re.finditer(rf"(与えられた){noun}", t)]
        if self.focus is not None:
            add(r"(それ(ら)?|その(結果|リスト|文字列|数|値)|結果|残り|残った(数|値|要素|もの|文字)|(取り出|選)(した|んだ)(数|値|要素|もの))", [self.focus])
        for shown, v in names.items():
            for m in re.finditer(rf"(?<![A-Za-z0-9_]){re.escape(shown)}(?![A-Za-z0-9_])", t):
                out.append((m.start(), m.end(), v, 0.0))
                if before := re.search(r"(リスト|配列|部分文字列|文字列|整数|数値|数|単語|正の整数|タプル|文字|物体|行列)(のリスト|リスト)?$", t[:m.start()]):
                    out.append((before.start(), m.end(), v, 0.0))
        for m in re.finditer(r"(?<![\d.])-?\d+", t):
            out.append((m.start(), m.end(), num(int(m[0])), 0.0))
        for m in re.finditer("[\ue000-\uf8ff]", t):
            s = self.words[m[0]]
            out.append((m.start(), m.end(), k.text(s), 0.0))
            if len(s) == 1:
                out.append((m.start(), m.end(), k.char(s), 0.0))
        return out

    def settle(self, found):
        """規則の答えのうち、引数が決まらないと値にならないもの → 値の一覧 [(値, 点)]。"""
        if not isinstance(found, tuple):
            return [(found, 0.0)] if found is not None else []
        kind, *rest = found
        if kind in ("case", "default"):
            return [(found, 0.0)] if found[1] is not None or kind == "default" else []
        ways = []                                                                     # [(作り方, 点)]
        if kind == "number":
            ways = [(lambda: rest[0], 0.0)]
        elif kind == "given" and len(self.ints) == rest[0]:                           # 「円の直径」のように、使う数を言わないもの
            ways = [(lambda order=order: rest[1](*order), 0.03 * j) for j, order in enumerate(itertools.permutations(self.ints))]
        elif kind == "with numbers":
            ways = [(lambda m=m, n=n: rest[0](m, n), 0.05 * j) for j, (m, n) in enumerate(itertools.permutations(self.ints, 2))]
        elif kind == "with chars":
            ways = [(lambda x=x, y=y: rest[0](index(x, ZERO), index(y, ZERO)), 0.05 * j) for j, (x, y) in enumerate(itertools.combinations(self.texts[1:], 2))]
        elif kind == "implicit raw":
            ways = [(lambda a=a: rest[0](a, *rest[1]), 0.3 * n) for n, a in enumerate([*self.lists, *self.texts])]
        elif kind == "given digits":
            ways = [(lambda n=n: keep(digits_of(n), rest[0]), 0.1) for n in self.ints]
        elif kind == "subject":
            ways = [(lambda v=v: rest[0](v, None), 0.1 * j) for j, (_, v) in enumerate(self.params)]
        elif kind == "with number":
            ways = [(lambda n=n: rest[0](n), 0.0) for n in self.ints]
        elif kind in ("implicit", "implicit then"):                                   # 「正の数の和」のように、どこの数かを言わないもの
            then = rest[1] if kind == "implicit then" else lambda a: a
            ways = [(lambda a=a: then(keep(a, rest[0])), 0.3 * n) for n, a in enumerate([*self.lists, *self.texts])]
            if rest[0](make("char", "cell", 0), None) is None:                        # 文章だけがあるときは、単語に分けて探す
                ways += [(lambda a=a: then(keep(call("words", a), rest[0])), 0.3) for a in self.texts]
        out = []
        for way, cost in ways:
            try:
                if (v := way()) is not None:
                    out.append((v, cost))
            except (AttributeError, TypeError, IndexError):
                continue
        return out

    def readings(self, t, start, names):
        """t（1文）を start として読む、すべての読み方 {式: 点}。"""
        size = len(t)
        there = {}
        for a, b, v, cost in self.refs(t, names):
            there.setdefault((a, b), []).append((v, cost))
        usable, spots = {}, {}                                                 # spots: 語の集まりの番号 → {始め: [終わり]}
        for i in range(size):
            for j in range(i + 1, min(size, i + LONGEST[0]) + 1):
                for n in PLACES.get(t[i:j], ()):
                    spots.setdefault(n, {}).setdefault(i, []).append(j)
        for r in RULES:
            if all(kind == "sort" or x in spots for kind, x in r.items):
                usable.setdefault(r.left, []).append(r)
        while True:                                                            # 使う種類の中に、作れないものがある規則は、はじめから外す
            alive = {s: [r for r in rs if all(kind == "word" or x == "REF" or x in usable for kind, x in r.items)] for s, rs in usable.items()}
            alive = {s: rs for s, rs in alive.items() if rs}
            if sum(map(len, alive.values())) == sum(map(len, usable.values())):
                break
            usable = alive
        memo = {}

        def trees(sort, i, j):
            key = sort, i, j
            if key in memo:
                return memo[key]
            memo[key] = found = {}
            if sort == "REF":
                for v, cost in there.get((i, j), ()):
                    found[v] = (v, min(cost, found.get(v, (v, 9e9))[1]))
            for r in usable.get(sort, ()):
                if len(r.items) == 1 and r.items[0] == ("sort", sort):
                    continue
                for parts, cost in split(r.items, 0, i, j):
                    try:
                        built = self.settle(r.build(*parts))
                    except (AttributeError, TypeError, IndexError):         # 型の合わない組み合わせ
                        continue
                    for v, more in built:
                        name = v.key if isinstance(v, Pred) else v
                        c = cost + r.cost + more
                        if name not in found or found[name][1] > c:
                            found[name] = (v, c)
            if len(found) > 60:                                                # 多すぎるときは、点のよいものだけ
                memo[key] = found = dict(sorted(found.items(), key=lambda x: x[1][1])[:60])
            return found

        def split(items, n, i, j):
            """items[n:] で t[i:j] を読む。"""
            if n == len(items):
                return [((), 0.0)] if i == j else []
            kind, x = items[n]
            if kind == "word":
                return [found for e in spots[x].get(i, ()) if e <= j for found in split(items, n + 1, e, j)]
            if n == len(items) - 1:
                return [((v,), c) for v, c in trees(x, i, j).values()] if i < j else []
            out = []
            stops = [p for p in spots[items[n + 1][1]] if i < p < j] if items[n + 1][0] == "word" else range(i + 1, j)
            for e in stops:
                rest = split(items, n + 1, e, j)
                if rest and (heads := trees(x, i, e)):
                    out += [((v, *more), c + d) for v, c in heads.values() for more, d in rest]
            return out
        return {v: c for v, c in trees(start, 0, size).values()} if size else {}


# ---- 文章の前後の片づけ ----
QUOTED = re.compile(r"""'([^'\n]*)'|"([^"\n]*)"|「([^」\n]*)」""")
CLEAN = [
    (r"(です|だ|である|でしょう)(?=$|。)", ""), (r"されています", "されている"), (r"しています", "している"), (r"であります", ""), (r"ありません", "ない"), (r"あります", "ある"), (r"含みます", "含む"), (r"(含ま|現|繰り返さ)れます", r"\1れる"),
    (r"(ください|下さい)$", ""), (r"返すこと$", "返す"), (r"(計算|判定|確認|チェック|作成|出力|削除|ソート|判断|評価|変換|連結)し$", r"\1する"), (r"返し$", "返す"), (r"(求め|数え|調べ|見つけ)$", r"\1る"),
    (r"((?:値|数|もの|合計|和|個数|リスト|平均|文字列|要素|答え|差|積))(がほしい|が欲しい|がいい|をお願い(します)?)$", r"\1を返す"), (r"(?<=[^、])(を|が)知る$", r"を求める"), (r"か知る$", "か調べる"),
]


def dictionary_form(t):
    """「〜を数えて」「〜を取り出したい」→「〜を数える」「〜を取り出す」。"""
    return next((t[:m.start()] + verb for pattern, verb in ENDINGS if (m := pattern.search(t))), t)


DROP = [
    r"^[A-Za-z_][A-Za-z_0-9]*(関数)?は、?", r"^(あなたの(タスク|仕事|課題)は|この(関数|課題|問題|タスク)(で)?は|関数は|注意[:：]?|ただし|ノート[:：]?|そして|また|なお|さらに|最後に)、?",
    r"(という|ような)?(簡単な|シンプルな)?(python|Python|パイソン)?(の)?(関数|プログラム|コード|メソッド)(を(書|作|実装|定義|完成|用意)[^、。]*|である|です)?$", r"(する|返す)?(こと|ことです|ことである|もの)$",
]
OPENING = re.compile(r"^.*?(が与えられたとき|が与えられた場合|が与えられたら|が与えられると|を受け取り|を引数に取り|を引数にとり|を引数として受け取り|を入力とし|を受け取って|が与えられ|に対して|について)、?")
MEANS = re.compile(r"^[^、。]*?(を使って|を用いて|を使用して|を使わずに|を利用して)、?")


def tidy(sentence):
    """1文から、値を言うところだけを残す。前置きを落とした形も、候補として返す。"""
    t = unicodedata.normalize("NFKC", sentence)
    t = re.sub(r"\((?![^()]*\d\s*,)[^()]*\)", "", t)
    t = re.sub(r"(?<=[^\x00-\x7f])\s+|\s+(?=[^\x00-\x7f])", "", t.strip()).rstrip("。.")
    t = re.sub(r"[ァ-ヶー・]+ソートで|の出現(?=を)|[^、を]*を(使わずに|使用せずに)|(?<=、)[^、]*(を使って|を用いて|を使用して)|(?<=、)関数は", "", t)
    t = re.sub(r"(?:閉区間|区間|範囲)?\[(\w+),(\w+)\](?=に|の|内)", r"\1から\2までの範囲", t).replace("の範囲内", "の範囲")
    t = re.sub(r"(?<!で)あれば", "あるなら", t)
    t = re.sub(r"ていれば", "ているなら", t)
    t = re.sub(r"(?<=[をにで])[^、をが]{1,15}ではなく、?", "", t)
    t = re.sub(r"(?<=[^、])(True|False|真|偽)$", r"\1を返す", t)
    t = re.sub(r"[一二三四五六七八九](?=つ|個|回|番目|乗|度|桁|の位|文字|(?<=[四五六七八九])角)", lambda m: str(NUMBERS[m[0]]), t).replace("二乗", "2乗").replace("三乗", "3乗").replace("ひとつ", "1つ").replace("ふたつ", "2つ")
    for x in DROP:
        t = re.sub(x, "", t)
    for old, new in CLEAN:
        t = re.sub(old, new, t)
    t = dictionary_form(t.strip())
    for old, new in CLEAN[-3:]:
        t = re.sub(old, new, t)
    t = re.sub(r"(?<=\d)(?!番目|文字|乗|倍|桁|つ|回)[^\W\d_A-Za-z]{1,2}?(?=以上|以下|未満|より|を超|に等|と同)", "", t)
    out = [t]
    for cut_off in (MEANS, OPENING):
        for one in list(out):
            if (m := cut_off.match(one)) and m.end() < len(one):
                out.append(one[m.end():])
    whole_ = [re.sub(r"[、,，]\s*", "", x) for x in out]
    return list(dict.fromkeys(x for x in whole_ if x))


EXAMPLE = re.compile(r"(?P<args>\((?:[^()]|\([^()]*\))*\))\s*(?:==>|=>|->|➞|→|==|=|は、?)\s*(?P<out>.+)$")


def literal(t):
    t = re.split(r"\s+(?:#|//)", t.strip())[0].strip()
    t = re.sub(r"\s*(を返す|です|になる|である)?[。.]?$", "", t)
    t = {"true": "True", "false": "False", "真": "True", "偽": "False"}.get(t, t)
    return ast.literal_eval(t)


def fixed(v):
    """例の値 → 式の計算で使う値。"""
    return tuple(v) if isinstance(v, str) else tuple(fixed(x) for x in v) if isinstance(v, (list, tuple)) else v


def type_of(values):
    """値の例から型を決める。文章は seq<char>。そろわなければ None。"""
    if all(isinstance(v, bool) for v in values):
        return "bool"
    if all(isinstance(v, int) and not isinstance(v, bool) for v in values):
        return "int"
    if all(isinstance(v, str) for v in values):
        return TEXT
    if all(isinstance(v, (list, tuple)) for v in values):
        rest = [x for v in values for x in v]
        found = type_of(rest) if rest else "int"
        return found and f"seq<{found}>"
    return None


def examples(prose, name):
    """文章の中の例と、例を除いた文章。([(引数, 答え)], 文章)。

    f(…) → 値 の行と、>>> f(…) の次の行の値。"""
    out, kept, lines = [], [], prose.split("\n")
    n = 0
    while n < len(lines):
        line = lines[n].strip()
        n += 1
        if re.match(r">>+", line):
            body = re.sub(r"^>+\s*", "", line)
            m = EXAMPLE.search(body) if re.search(r"\)\s*(==|=>|->|➞|→)", body) else None
            if m is None and n < len(lines) and (call_ := re.search(r"\(.*\)\s*$", body)):
                m = EXAMPLE.search(f"{call_[0].strip()} == {lines[n].strip()}")
                n += 1
        else:
            m = re.search(rf"(?:^|\s){re.escape(name)}\s*" + EXAMPLE.pattern, line) if name and name in line else None
        if m is None:
            if not re.match(r">>+", line):
                kept.append(lines[n - 1])
            continue
        try:
            args = ast.literal_eval(m["args"][:-1] + ",)" if m["args"] != "()" else "()")
            out.append((tuple(args), literal(m["out"])))
        except (ValueError, SyntaxError):
            continue
    return out, "\n".join(kept)


STOP = re.compile(r"^\s*(例|たとえば|例えば|Examples?|制約|制限|ノート|サンプル|入力|出力|解説|説明|\[input)", re.I)


def sentences(prose):
    """文章 → 文の一覧。「例:」から後ろは読まない。"""
    lines = []
    for line in prose.split("\n"):
        if STOP.match(line):
            break
        lines.append(line.strip())
    joined = re.sub(r"(?<=[^\x00-\x7f])\n(?=[^\x00-\x7f])", "", "\n".join(lines)).replace("\n", " ")
    return [x.strip() for x in re.split(r"(?<=[。．])", joined) if x.strip(" 。．")]


# ---- 選ぶ ----
def constants(e):
    return {x for a in e.args if isinstance(a, k.V) for x in constants(a)} | ({e.args[0]} if e.op == "num" else set())


def inputs(params, shown, seed=0, special=()):
    """答えが分かれるかを見るための入力。例を少し変えたものと、小さな値。"""
    r, out = random.Random(seed), [a for a, _ in shown]

    def near(v):
        if isinstance(v, bool):
            return r.random() < .5
        if isinstance(v, int):
            return r.choice([v, v + r.randint(-2, 2), r.randint(-3, 9), abs(v) // 2])
        if isinstance(v, str):
            return r.choice([v, v, r.choice("abzAZ 019,.")])
        v = [near(x) for x in v]
        if v and r.random() < .4:
            v.append(r.choice(v))
        if v and r.random() < .3:
            v.pop(r.randrange(len(v)))
        if r.random() < .2:
            r.shuffle(v)
        return tuple(v)

    def small(t):
        if t == "int":
            return r.choice([0, 1, 2, 3, 4, 5, 6, 7, 10, 12, 15, 25, -1, -4]) if not special or r.random() < .6 else r.choice(special) + r.randint(-1, 1)
        if t == "bool":
            return r.random() < .5
        if t == "char":
            return r.choice("aabbcAB 01eE,")
        return tuple(small(inner(t)) for _ in range(r.choice([0, 1, 2, 3, 4, 5, 6])))
    for a, _ in shown:
        out += [tuple(near(v) for v in a) for _ in range(25)]
    return out + [tuple(small(t) for _, t in params) for _ in range(60)]


def answer(e, params, args):
    """式の答え。決まらなければ None。"""
    try:
        return k.run(e, {n: v for (n, _), v in zip(params, args)}, 100_000)
    except (k.Stop, RecursionError, OverflowError, ValueError, KeyError):
        return None


def unused(e, params, shown):
    """式が使っていない引数。配列の長さを渡しているだけの整数は、数えない。"""
    names = {x.args[0] for x in k.free(e)}
    lengths = [n for n, (_, t) in enumerate(params) if inner(t)]
    return [name for n, (name, t) in enumerate(params) if name not in names
            and not (t == "int" and shown and any(all(a[n] == len(a[m]) for a, _ in shown) for m in lengths))]


def choose(found, params, shown, margin=0.25):
    """読み方 {式: 点} から1つを選ぶ。例に合わないものを捨て、残りの答えが同じかを見る。"""
    good = [(c + e.size * 1e-4, n, e) for n, (e, c) in enumerate(found.items()) if all(answer(e, params, a) == b for a, b in shown)]
    if not good:
        return Asked(None, why="例と合う読み方がない" if found else "言い方が分からない")
    full = [x for x in good if not unused(x[2], params, shown)]
    if not full:
        return Asked(None, why="使っていない引数がある: " + "、".join(unused(min(good)[2], params, shown)))
    good = sorted(full, key=lambda x: x[:2])
    best, cost = good[0][2], good[0][0]
    seen = []
    for args in inputs(params, shown, special=sorted(constants(best))):
        here = answer(best, params, args)
        seen += [here] if here is not None else []
        for c, _, other in good[1:12 if margin < 1 else 60]:
            if c - cost > margin:                                    # 遠い読み方は、比べない
                break
            if here is not None and (there := answer(other, params, args)) is not None and there != here:
                return Asked(None, why="2通りに読めて、答えが分かれる", parted=(args, here, there))
    if len(seen) > 20 and len(set(seen)) == 1:
        return Asked(None, why="いつも同じ答えになる読み方しかない")
    return Asked(best)


HARMLESS = re.compile(r"(与えられ(る|ます|た)|受け取(る|ります)|引数に(とる|取る|とります|取ります)|と仮定(する|して)|とします?|とみなし|前提と|保証され|前提として)[^、]{0,12}。?$")
TE = re.compile(r"(?<=[てで])(?:から|その後|それを|、)+|(?<=[て])(?=[^、くほもあいしみお返])|(?:、それを|(?<=し)、)")


def stages(sentence):
    """「〜して、〜する」を、することごとに分けた並び。[(点, [文])]"""
    parts, last = [], 0
    for m in TE.finditer(sentence):
        head = sentence[last:m.start()]
        head += "" if head[-1:] in ("て", "で") else "て"
        if any(p.search(head) for p, _ in ENDINGS):
            parts.append(head)
            last = m.end()
    return [(0.2, [*parts, sentence[last:]])] if parts and sentence[last:].strip(" 。") else []


def chain(steps, params, result, called, words):
    """順にすることを、前の結果を渡しながら読む。{式: 点}"""
    now = {None: 0.0}
    for n, step in enumerate(steps):
        after = {}
        for focus, cost in sorted(now.items(), key=lambda x: x[1])[:6]:
            reader = Reader(params, result, focus)
            reader.words = words
            for t in [x for y in tidy(step) for x in ([y] if focus is None else [y, "それを" + y, "それの" + y, "それ" + y, "それに" + y, "それから" + y, "それが" + y, *(["それの" + y[2:]] if y.startswith("その") else [])])]:
                for start, more in (("A", 0.0), ("V", 0.1)) + ((("Q", 0.2),) if n else ()):
                    for v, c in reader.readings(t, start, called).items() if len(t) <= 90 else ():
                        if (focus is None or uses(v, focus)) and not isinstance(v, tuple):
                            c += cost + more
                            if v not in after or after[v] > c:
                                after[v] = c
        now = after
    return {v: c for v, c in now.items() if result in (None, v.type)}


def uses(e, part):
    return e is part or any(isinstance(a, k.V) and uses(a, part) for a in e.args)


def understand(prose, params, shown, names=None, result=None, guess=False):
    """文章（例を除いたもの）→ Asked。params: [(名前, 型)]。shown: 例。names: 文章の中での引数の名前 → params の名前。

    guess なら、読めないときに、読めないところを飛ばした読み方と、出てくる語からの組み立て（suisoku.py）も試す（どちらも推測）。"""
    out = skipping(prose, params, shown, names, result, guess)
    if not guess or out.expr is not None or not shown or out.parted:
        return out
    from . import suisoku
    text = "。".join(x for x in sentences(prose) if not HARMLESS.search(x))
    words, called = {}, {**{n: n for n, _ in params}, **(names or {})}

    def keep_word(m):
        mark = chr(0xE000 + len(words))
        words[mark] = next(x for x in m.groups() if x is not None)
        return mark
    text = QUOTED.sub(keep_word, text)
    guessed = suisoku.guess(text, params, [(tuple(map(fixed, a)), fixed(o)) for a, o in shown], result or type_of([o for _, o in shown]), words, called)
    if guessed.expr is not None:
        guessed.skipped, guessed.from_words = "語の並べ方", True
        return guessed
    return guessed if guessed.parted else out


def skipping(prose, params, shown, names=None, result=None, guess=False):
    """文章（例を除いたもの）→ Asked。params: [(名前, 型)]。shown: 例。names: 文章の中での引数の名前 → params の名前。

    guess なら、読めないときに、読めないところを飛ばした読み方も探す（推測）。"""
    out = strict(prose, params, shown, names, result)
    if not guess or out.expr is not None or not shown or len(sentences(prose)) > 3:
        return out
    ways = {}
    for sentence in sentences(prose):
        for shorter, gone in shortened(sentence):
            if (got := strict(shorter, params, shown, names, result)).expr is not None:
                key = got.expr
                if key not in ways or len(ways[key][1]) > len(gone):
                    ways[key] = (got, gone)
    if not ways:
        return out
    fewest = min(len(gone) for _, gone in ways.values())
    near = [(got, gone) for got, gone in ways.values() if len(gone) <= fewest + 2]
    best = choose({got.expr: len(gone) * 0.01 for got, gone in near}, params, [(tuple(map(fixed, a)), fixed(o)) for a, o in shown])
    if best.expr is None:
        return Asked(None, out.unread, "読めないところを飛ばしても、1つに決まらない", best.parted)
    best.skipped = ways[best.expr][1]
    return best


CRITICAL = re.compile(r"ない|なく|以外|除|でも|だけ|のみ|または|もしくは|かつ|\d|偶数|奇数|素数|最|番目|逆|順|重複|異な|違|同じ|以上|以下|未満|より|超え|負|全|すべて|各|ごと|平均|合計|差|積|倍|乗|割")


def shortened(sentence):
    """1か所を飛ばした文。[(文, 飛ばしたところ)]。意味を変えそうな語（〜ない、〜以外、数など）は飛ばさない。"""
    marks = sorted({0, *(m.end() for m in re.finditer(r"[、のはがをにでと]|から|まで|した|する|って|って、|た(?=[一-龠])", sentence))})
    out = []
    for a, b in itertools.combinations(marks, 2):
        gone = sentence[a:b]
        if gone.strip("、") and len(gone) <= 14 and not CRITICAL.search(gone) and b < len(sentence):
            out.append((sentence[:a] + sentence[b:], gone))
    return out


def strict(prose, params, shown, names=None, result=None):
    """読めないところを飛ばさない読み方。"""
    reader = Reader(params, result)
    by_name = {n: v for n, v in reader.params}
    called = {**by_name, **{old: by_name[new] for old, new in (names or {}).items()}}
    result = result or (type_of([o for _, o in shown]) if shown else None)
    shown = [(tuple(map(fixed, a)), fixed(o)) for a, o in shown]
    text_type = result == TEXT
    main, cases, unread = {}, [], []
    for sentence in sentences(prose):
        kept = []

        def keep_word(m):
            kept.append(next(x for x in m.groups() if x is not None))
            mark = chr(0xE000 + len(reader.words))
            reader.words[mark] = kept[-1]
            return mark
        marked = QUOTED.sub(lambda m: m[0] if (m[3] or "") and re.search("[ぁ-ん]", m[3]) else keep_word(m), sentence)
        found, extra = {}, {}
        for cost, steps in stages(marked):                                   # 「AしてBする」は、Aの結果をBに渡す
            for v, c in chain(steps, params, result, called, reader.words).items():
                if v not in found or found[v] > c + cost:
                    found[v] = c + cost
        for t in tidy(marked):
            if len(t) > 90:
                continue
            for start, cost in (("A", 0.0), ("V", 0.1), ("Q", 0.2)):
                for v, c in reader.readings(t, start, called).items():
                    if text_type and v.type == "char":
                        v = make(TEXT, "list", v)
                    if result and v.type == f"seq<{result}>" and v.op != "list":                    # 1つだけを求めているとき
                        v, c = index(v, ZERO), c + 0.15
                    if result in (None, v.type) and v.op not in ("var", "num", "char", "text", "bool") and (v not in found or found[v] > c + cost):
                        found[v] = c + cost
            for v, c in reader.readings(t, "O", called).items():
                extra[v] = c
        if found and not main:
            main = found
        elif extra and any(v[2].type == (result or v[2].type) for v in extra):
            cases.append({v: c for v, c in extra.items() if v[2].type == (result or v[2].type)})
        else:
            unread.append(sentence)
    for options in cases:                                              # 「〜の場合は…を返す」は、ほかの文より先に当てはめる
        main = {(otherwise(e, v) if kind == "default" else k.choose(q, v, e)): c + d for e, c in main.items() for (kind, q, v), d in options.items() if v.type == e.type} or main
    out = choose(main, params, shown)
    out.unread = [x for x in unread if not HARMLESS.search(x)]
    if out.expr is not None and out.unread and len(shown) < 2:
        return Asked(None, out.unread, "読めない文があり、例も少ないので、作らない")
    return out
