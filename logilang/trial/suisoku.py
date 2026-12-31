"""並べ方が分からない頼みごとから、出てくる語だけを手がかりに、式を推測する（推測）。

tanomi.py は、語の並べ方の規則に合う文だけを読む。こちらは並べ方を見ない。文に出てくる語（「奇数」「足す」など）を部品とみて、
**部品をちょうど1回ずつ使って作れる式**のうち、例に合うものを、小さい順に探す。並べ方を見ないで部品から組み立てる考え方は、
Pasupat & Liang (2015) の floating parser から借りた。

読んだのではなく当てたものなので、いつも推測として扱い、使った語と、日本語の読み返しを見せて、人に確かめてもらう。
"""

import re
from dataclasses import dataclass

from . import keisan as k
from . import tanomi as t
from .keisan import FALSE, TRUE, call, comp, compare, every, index, inner, length, math, num, some, span
from .tanomi import ONE, TEXT, TWO, ZERO, Pred, minus, plus, total, whole


@dataclass
class Part:
    """部品。sort: f（1つの値 → 値）、p（条件）、c（数 → 条件）、b（2つの値 → 値）、v（値）、not（条件の裏返し）"""
    sort: str
    build: object
    word: str = ""
    weak: bool = False                    # 使わなくてもよい（「単語のリスト」の「単語」のように、値の説明かもしれない語）


def f(*ways):
    return [Part("f", w) for w in ways]


def pred(p):
    return [Part("p", p)]


def cmp(op):
    return [Part("c", lambda v, op=op: t.is_int(lambda x: compare(op, x, v)) if whole(v) else None)]


average = lambda a: math("/", total(a), length(a)) if a.type == "seq<int>" else None      # noqa: E731
size = lambda v: length(v) if inner(v.type) else None                                     # noqa: E731
upto = lambda n: span(ONE, plus(n, ONE)) if whole(n) else None                            # noqa: E731
last = lambda a: index(a, minus(length(a), ONE)) if inner(a.type) else None               # noqa: E731
first = lambda a: index(a, ZERO) if inner(a.type) else None                               # noqa: E731
up = lambda a: call("sort", a)                                                            # noqa: E731
apart = lambda a, b: t.absolute(minus(a, b)) if whole(a) else None                        # noqa: E731
longest = {name: Part("f", t.by_length(name)) for name in ("max", "min")}
by = lambda key, name: lambda a: t.best(a, key, name) if inner(a.type) else None          # noqa: E731

def wide(way):
    """リストと数のときは、1つずつに当てる。"""
    return lambda a, b: t.each(a, lambda x: way(x, b)) if inner(a.type) and whole(b) else way(a, b) if whole(a) and whole(b) else None


edge = lambda a: k.choose(compare("<", length(a), TWO), a, plus(plus(k.make(a.type, "list", last(a)), t.cut(a, ONE, minus(length(a), ONE))), k.make(a.type, "list", first(a)))) if inner(a.type) else None      # noqa: E731
repeat = lambda a, n: call("join", comp(span(ZERO, n), None, lambda i, _: a)) if inner(a.type) and whole(n) else None                                                     # noqa: E731
rising = lambda op: lambda a: every(t.adjacent(a, lambda x, y: minus(y, x)), lambda d, i: compare(op, d, ZERO)) if a.type == "seq<int>" else None                # noqa: E731
drop_at = lambda a, i: plus(t.cut(a, ZERO, i), t.cut(a, plus(i, ONE), length(a))) if inner(a.type) and whole(i) else None                                            # noqa: E731

# 語 → 部品の候補（どれか1つを使う）。上から順に、長い言い方を先に探す
WORDS = [
    (r"(先頭|最初|両端)と?(最後|末尾)?を(入れ替え|交換)\w*", f(edge)), (r"(連続して|だんだん|ずっと|常に)?(増えている|増え続けて|上がっている|前の\w+より大きい|昇順(になっ|であ|にな)\w*|小さい順に(なっ|並ん)\w*)", f(rising(">"), rising(">="))), (r"(連続して|だんだん|ずっと|常に)?(減っている|減り続けて|下がっている|前の\w+より小さい|降順(になっ|であ|にな)\w*|大きい順に(なっ|並ん)\w*)", f(rising("<"), rising("<="))),
    (r"(すべて|全て|全部|みんな|どれも)(の値|の要素)?が?(同じ|等しい)", f(lambda a: every(a, lambda x, i: compare("==", x, first(a))))),
    (r"番目を(取り除|除|消|削除|外)\w*", [Part("b", lambda a, n: drop_at(a, minus(n, ONE)) if whole(n) else None), Part("b", drop_at)]),
    (r"(回|つ)(くり返|繰り返|並べ|つなげ)\w*", [Part("b", repeat)]),
    (r"平均(値|点)?", f(average)), (r"(平均|それ)?との?差|の差|引いた|引く|の差分", [Part("b", wide(minus)), Part("b", wide(apart))]),
    (r"(いちばん|一番|最も|もっとも)長い|最長", [longest["max"], *f(lambda a: call("max", t.each(a, length)))]), (r"(いちばん|一番|最も|もっとも)短い|最短", [longest["min"], *f(lambda a: call("min", t.each(a, length)))]),
    (r"(いちばん|一番|最も|もっとも)(多く|よく)(出てくる|出る|現れる|使われる|使われている|登場する)|最頻", f(t.most)),
    (r"(いちばん|一番|最も|もっとも)(大きい|大きな|高い|多い|重い|古い)|最大(値|の)?|最高(点|の|気温)?", f(lambda a: call("max", a), by(total, "max"), by(length, "max"))),
    (r"(いちばん|一番|最も|もっとも)(小さい|小さな|低い|少ない|軽い|若い)|最小(値|の)?|最低(点|の|気温)?", f(lambda a: call("min", a), by(total, "min"), by(length, "min"))),
    (r"合計(値|点)?|総和|足した|足して|足す|足し合わせ(た|て|る)|(?<=の)和", [*f(total), Part("b", plus)]), (r"掛け合わせ(た|て|る)|掛けた|掛けて|掛ける|(?<=の)積", [*f(lambda a: call("product", a)), Part("b", t.times)]),
    (r"累計|累積", f(lambda a: comp(a, None, lambda x, i: total(t.cut(a, ZERO, plus(i, ONE)))))),
    (r"(人|個|件|日|つ|科目|回|教科)の(点数|合計|平均|値)?(?=の?平均)", []), (r"^(\d+|2)(人|個|件|日|つ|科目)の(点数|値|数|点)?", []), (r"単語数|語数", f(lambda a: length(call("words", a)) if a.type == TEXT else length(a) if inner(a.type) else None)), (r"(大きい|高い|多い)(ほう|方)から(小さい|低い|少ない)(ほう|方)を引\w*", f(lambda a: minus(call("max", a), call("min", a)))),
    (r"(個|人|件|日|文字|単語|回|本|枚|匹|要素)数|(いくつ|何個|何人|何回|何日|何件|何文字|何本|何単語|何枚)|数え(て|る|た)|長さ|(?<=の)数(?=を|は|が|$)", f(size)),
    (r"(大きい|高い|多い|長い|強い)(ほうから|方から|順)|降順", f(t.descending, lambda a: t.by_key(a, length, True))), (r"(小さい|低い|少ない|短い|弱い|若い)(ほうから|方から|順)|昇順|並べ替え(て|る|た)", f(up, lambda a: t.by_key(a, length))),
    (r"0を除いた|0以外の?", pred(t.is_int(lambda x: compare("!=", x, ZERO)))), (r"(大きい|高い|多い)(ほう|方)の?(数|値)?(?=から|を)", f(lambda a: call("max", a))), (r"(小さい|低い|少ない)(ほう|方)の?(数|値)?(?=から|を)", f(lambda a: call("min", a))),
    (r"逆(順|さま|向き)?(に|の順)?|後ろから並べ|ひっくり返", f(lambda a: call("reverse", a), lambda n: t.as_number(call("reverse", t.base(t.absolute(n), 10))))),
    (r"(重複|かぶり|同じ値|同じもの|だぶり)(を|は|の)?(なくし|除い|取り除い|1つに|消し|まとめ|除く|なし|ない(?=ように))(て|た|する)?|種類|ユニーク|異なる", f(t.unique)),
    (r"(最初|はじめ|先頭|頭)(の|に|を|から)?", f(first, lambda a: t.each(a, first))), (r"(最後|末尾|終わり|うしろ)(の|に|を|から)?", f(last, lambda a: t.each(a, last))),
    (r"以外|除い(て|た)|取り除い(て|た)|取り除く|除く|消し(て|た)|消す|外し(て|た)|でない|ではない|じゃない|ない(?=もの|数|値)", [Part("not", None)]),
    (r"正の(数|値|整数)?|プラスの(数|値)?|0より大きい(数|値)?", pred(t.POSITIVE)), (r"負の(数|値|整数)?|マイナスの(数|値)?|0より小さい(数|値)?|0未満の?(数|値)?", pred(t.NEGATIVE)),
    (r"偶数(番目|の位置)の?", pred(Pred(lambda x, i: t.ODD(i, None)))), (r"奇数(番目|の位置)の?", pred(Pred(lambda x, i: t.EVEN(i, None)))), (r"偶数", pred(t.EVEN)), (r"奇数", pred(t.ODD)), (r"素数", pred(t.PRIME)), (r"平方数", pred(t.SQUARE)), (r"回文", pred(t.PALINDROME)),
    (r"母音", pred(t.VOWEL)), (r"子音", pred(t.CONSONANT)), (r"大文字(にし|に変|にそろ)\w*", f(lambda a: t.deep(a, lambda c: call("upper", c)))), (r"小文字(にし|に変|にそろ)\w*", f(lambda a: t.deep(a, lambda c: call("lower", c)))), (r"大文字", pred(t.UPPER)), (r"小文字", pred(t.LOWER)),
    (r"空白|スペース", [*pred(t.SPACE), Part("v", k.char(" ")), *f(lambda a: call("words", a))]), (r"単語", [Part("f", lambda a: call("words", a), weak=True)]), (r"数字(?=の(合計|和))", f(lambda a: total(t.each(t.keep(a, t.DIGIT), t.as_number)))), (r"数字", [Part("p", t.DIGIT, weak=True)]), (r"英字|アルファベット", pred(t.LETTER)),
    (r"重複|同じ(数|値|文字|もの)?が(2回|複数|2つ)", f(lambda a: k.no(d) if (d := t.distinct(a)) else None)),
    (r"の?倍数|割り切れる", [Part("c", lambda d: t.is_int(lambda x: t.divides(d, x)) if whole(d) else None)]), (r"約数", f(lambda n: comp(span(ONE, plus(n, ONE)), lambda d, i: t.divides(d, n)) if whole(n) else None)), (r"素因数", f(lambda n: call("factors", n))),
    (r"以上", cmp(">=")), (r"以下", cmp("<=")), (r"未満|より(も)?(小さい|小さく|低い|低く|少ない|少なく|下)|を下回", cmp("<")), (r"より(も)?(大きい|大きく|高い|高く|多い|多く|上)|を?超え(る|た|て|ている)|を上回", cmp(">")),
    (r"より(も)?長い", [Part("c", lambda n: Pred(lambda x, i: compare(">", length(x), n) if inner(x.type) and whole(n) else None))]), (r"より(も)?短い", [Part("c", lambda n: Pred(lambda x, i: compare("<", length(x), n) if inner(x.type) and whole(n) else None))]),
    (r"で始まる|から始まる", [Part("c", lambda a: Pred(lambda x, i: t.starts(x, a) if inner(x.type) else None))]), (r"で終わる", [Part("c", lambda a: Pred(lambda x, i: t.ends(x, a) if inner(x.type) else None))]),
    (r"を含む|が(入っている|含まれる|含まれている|つく|付く)", [Part("c", lambda a: Pred(lambda x, i: t.within(a, x) if inner(x.type) else None)), *pred(Pred(lambda x, i: None))]),
    (r"(と)?(同じ|等しい|一致)", [Part("b", lambda a, b: compare("==", a, b)), Part("c", lambda v: Pred(lambda x, i: compare("==", x, v)))]),
    (r"各?桁|それぞれの位|各位", f(t.digits_of)), (r"2乗|平方(?!数)|自乗", f(lambda x: t.power(x, TWO) if whole(x) else t.each(x, lambda y: t.power(y, TWO)))), (r"3乗|立方", f(lambda x: t.power(x, num(3)) if whole(x) else t.each(x, lambda y: t.power(y, num(3))))),
    (r"2倍の長さ|2回(くり返|繰り返)\w*", f(lambda a: repeat(a, TWO))), (r"2倍|倍にし|倍にする", f(lambda x: t.times(x, TWO) if whole(x) else t.each(x, lambda y: t.times(y, TWO)))), (r"半分", f(lambda x: math("/", x, TWO) if whole(x) else None, lambda a: t.cut(a, ZERO, math("/", length(a), TWO)) if inner(a.type) else None)),
    (r"絶対値", f(lambda x: t.absolute(x) if whole(x) else t.each(x, t.absolute))), (r"階乗", f(lambda n: call("product", upto(n)) if whole(n) else None)), (r"余り|あまり|割った余り", [Part("b", lambda a, b: math("%", a, b))]), (r"割った|割る|商", [Part("b", lambda a, b: math("/", a, b)), Part("b", lambda a, n: t.each(a, lambda x: math("/", x, n)) if whole(n) and inner(a.type) else None)]),
    (r"1から|まで", f(upto)), (r"共通|両方", [Part("b", lambda a, b: comp(a, lambda x, i: t.within(x, b)) if inner(a.type) == inner(b.type) else None)]), (r"つなげ(て|た|る)|つない(で|だ)|連結|くっつけ(て|た|る)", [*f(lambda a: call("join", a)), Part("b", lambda a, b: plus(a, b) if inner(a.type) else None)]),
    (r"何番目|番号|位置|インデックス", [Part("place", None)]), (r"番目", [Part("b", lambda a, n: index(a, minus(n, ONE)) if inner(a.type) and whole(n) else None)]),
    (r"(隣|となり)(どうし|同士|合う|の)?", f(lambda a: t.adjacent(a, minus), lambda a: t.adjacent(a, lambda x, y: minus(y, x)), lambda a: t.adjacent(a, apart))),
    (r"(だけ|のみ)?(残す|取り出す|抜き出す|選ぶ|集める)", []),
]
WORDS = [(re.compile(pattern), parts) for pattern, parts in WORDS]
IGNORED = re.compile(r"[、。\s]")


PLAIN = re.compile(r"与えられた|整数|要素|配列|リスト|文字列|文字|文章|単語|関数|結果|値|数|点数|点|人|もの|中|内|全部|全体|英|書|返|求|調|確|教|知|計算|表示|出力|判定|判断|使|作|見|並|出|入|番|順|全|残|選|集|取|抜|変|直|何|個|件|日|回|本|枚|合計|[A-Za-z0-9_]+")
CONTENT = re.compile(r"[一-龠々]+|[ァ-ヶー]{2,}")


def parts_of(sentence, unknown):
    """文に出てくる部品。[[候補]]。同じところは、1度だけ数える。部品でも、ありふれた語でもないものは、unknown に足す。"""
    s = IGNORED.sub("", sentence)
    taken, found = [False] * len(s), []
    for pattern, options in WORDS:
        for m in pattern.finditer(s):
            if m.end() > m.start() and not any(taken[m.start():m.end()]):
                taken[m.start():m.end()] = [True] * (m.end() - m.start())
                if options:
                    found.append((m.start(), [Part(o.sort, o.build, m[0], o.weak) for o in options]))
    for m in re.finditer(r"-?\d+", s):
        if not any(taken[m.start():m.end()]):
            found.append((m.start(), [Part("v", num(int(m[0])), m[0])]))
    left = "".join(" " if used else c for c, used in zip(s, taken))
    unknown += CONTENT.findall(PLAIN.sub(" ", left))
    for m in re.finditer("[\ue000-\uf8ff]", s):
        found.append((m.start(), [Part("v", None, m[0])]))
    return [options for _, options in sorted(found, key=lambda x: x[0])]


def tried(way, *args):
    try:
        return way(*args)
    except (TypeError, AttributeError, IndexError):
        return None


def guess(sentence, params, shown, result, words=None, called=None, most=4000):
    """例に合う式を、小さい順に探す。(tanomi.Asked, 使った語)。shown は、式の計算で使う値に直してあるもの。"""
    sentence = sentence.replace("一つ", "1つ").replace("二つ", "2つ").replace("一番", "いちばん").replace("半角", "")
    for name in sorted(called or {}, key=len, reverse=True):         # 引数の名前は、語として数えない（「点数」など）。使ったかどうかは、choose が見る
        if len(name) > 1 or name.isascii():
            sentence = re.sub(rf"(?<![A-Za-z0-9_]){re.escape(name)}(?![A-Za-z0-9_])(?=番目)", "", sentence) if name.isascii() else sentence
    marks = {m: s for m, s in (words or {}).items()}
    variables = [k.var(n, kind) for n, kind in params]
    unknown = []
    pieces = parts_of(sentence, unknown)
    for name in called or {}:
        unknown = [x for x in unknown if x not in name]
    if unknown and len(shown) < 2:                                   # 知らない語があって、例も1つなら、当て推量にしかならない
        return t.Asked(None, why="分からない語がある: " + "、".join(unknown))
    for options in pieces:
        for o in options:
            if o.sort == "v" and o.build is None:
                o.build = k.char(marks[o.word]) if len(marks.get(o.word, "")) == 1 else k.text(marks.get(o.word, ""))
    if not pieces or len(pieces) > 7:
        return t.Asked(None, why="言い方が分からない")
    weak = sum(1 << n for n, options in enumerate(pieces) if any(o.weak for o in options))
    for n, options in enumerate(pieces):                             # 同じ語が2回出るときは、1回だけ使ってもよい
        weak |= sum(1 << m for m in range(n) if pieces[m][0].word == options[0].word and options[0].sort not in ("v",))
    everything = (1 << len(pieces)) - 1
    items = {}                                                      # (式か条件, 使った部品) → 大きさ
    order = []

    def add(v, mask, cost):
        if v is None or isinstance(v, k.V) and v.size > 60:
            return
        key = (v if isinstance(v, k.V) else v.key, mask)
        if key not in items:
            items[key] = cost
            order.append((v, mask, cost))
    for v in variables:
        add(v, 0, 0)
    if len(variables) > 1 and len({v.type for v in variables}) == 1:
        add(t.pack(*variables), 0, 0.1)
    for n, options in enumerate(pieces):
        for o in options:
            if o.sort in ("v", "p"):
                add(o.build, 1 << n, 1)
    done = 0
    while done < len(order) and len(order) < most:
        v, mask, cost = order[done]
        done += 1
        for n, options in enumerate(pieces):
            if mask >> n & 1:
                continue
            for j, o in enumerate(options):
                c = cost + 1 + 0.1 * j
                if o.sort == "f" and isinstance(v, k.V):
                    add(tried(o.build, v), mask | 1 << n, c)
                elif o.sort == "c" and isinstance(v, k.V) and (p := tried(o.build, v)) is not None and any(p.key):
                    add(p, mask | 1 << n, c)
                elif o.sort == "not" and isinstance(v, Pred):
                    add(t.negative(v), mask | 1 << n, c)
                elif o.sort == "place" and isinstance(v, k.V) and v.op in ("call", "idx") and isinstance(v.args[0 if v.op == "idx" else 1], k.V):
                    a = v.args[0 if v.op == "idx" else 1]
                    add(tried(t.place, a, v), mask | 1 << n, c)
                    add(tried(lambda: plus(t.place(a, v), ONE)), mask | 1 << n, c + 0.1)
        for w, other, more in order[:done]:                          # 2つを組み合わせる
            if mask & other:
                continue
            both, c = mask | other, cost + more
            for a, b in ((v, w), (w, v)):
                if isinstance(a, k.V) and isinstance(b, Pred) and b is not a:
                    if inner(a.type):
                        add(tried(t.keep, a, b), both, c + 1)
                        if result == "bool":
                            add(tried(every, a, b), both, c + 1.2)
                            add(tried(some, a, b), both, c + 1.4)
                    elif result == "bool":
                        add(tried(b, a, None), both, c + 1)
                elif isinstance(a, Pred) and isinstance(b, Pred) and a is v:
                    add(t.also(a, b), both, c + 1)
                elif isinstance(a, k.V) and isinstance(b, k.V):
                    for n, options in enumerate(pieces):
                        if not both >> n & 1:
                            for j, o in enumerate(options):
                                if o.sort == "b":
                                    add(tried(o.build, a, b), both | 1 << n, c + 1 + 0.1 * j + (0.05 if a is w else 0))
    found = {}
    for v, mask, cost in order:
        if mask | weak == everything and isinstance(v, k.V):
            cost += 1.5 * bin(everything & ~mask).count("1")
            for e, more in ((v, 0), (tried(first, v), 0.5)) if inner(v.type) == result else ((v, 0),):
                if e is not None and e.type == result and e.op not in ("var", "num"):
                    found[e] = min(cost + more, found.get(e, 99))
    return t.choose(found, params, shown, margin=1.6)


__all__ = ["FALSE", "TRUE", "TEXT", "guess"]
