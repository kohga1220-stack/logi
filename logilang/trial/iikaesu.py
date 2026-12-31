"""tanomi.py が作った式を、日本語で言い返す（頼みごとが、思ったとおりに伝わったかを、人が確かめるため）。

式から決まった形で作るので、読み方が1つなら、文も1つになる。繰り返しの中の値は、外から順に x・y・z… と呼ぶ。
"""

from . import keisan as k
from .keisan import TRUE, V, inner

LETTERS = "xyzuvw"
OF = {"sum": "の合計", "product": "を全部かけた数", "max": "の最大の値", "min": "の最小の値", "sort": "を小さい順に並べたもの", "reverse": "を逆の順に並べたもの", "join": "を1つにつなげたもの",
      "gcd all": "の最大公約数", "lcm all": "の最小公倍数", "read": "を数として読んだもの", "words": "を空白で区切った単語の並び", "upper": "を大文字にしたもの", "lower": "を小文字にしたもの",
      "code": "の文字コード", "factors": "の素因数を小さい順に並べたもの"}
TWO = {"gcd": "{}と{}の最大公約数", "power": "{}の{}乗", "xor": "{}と{}の、ビットごとの排他的論理和", "digits": "{}を{}進数で書いたときの、各桁の数字の並び", "written": "{}を{}進数で書いた文字"}
MATH = {"+": "＋", "-": "−", "*": "×"}
SAID = {"==": ("{}は{}と同じ", "{}は{}と違う"), "!=": ("{}は{}と違う", "{}は{}と同じ"), "<": ("{}は{}より小さい", "{}は{}以上"), "<=": ("{}は{}以下", "{}は{}より大きい"),
        ">": ("{}は{}より大きい", "{}は{}以下"), ">=": ("{}は{}以上", "{}は{}より小さい")}


def call(level, names):
    """外から level 番目の、繰り返しの値の呼び方。引数と同じ名前は使わない。"""
    free = [x for x in LETTERS if x not in names.get("used", ())]
    return free[level] if level < len(free) else f"値{level}"


def many(e):
    """文章か、並びか。"""
    return "文字" if inner(e.type) == "char" else "値"


def rest(t):
    """「〜もの」の前に置く形。"""
    return t + ("である" if t.endswith(("以上", "以下", "未満", "と同じ", "）", "真", "偽")) else "")


def known(e):
    """決まった組み合わせ。(種類, 値…) か None。"""
    op, a = e.op, e.args
    if op == "if" and a[0].op == "<" and a[0].args[1] is k.num(0) and a[1].op == "neg" and a[1].args[0] is a[0].args[0] is a[2]:
        return "abs", a[2]
    if op == "comp" and a[3].op == "cell" and a[3].args[0] == a[1] and a[2].op == "every":            # 前に出てきた値は、とらない
        inside = a[2].args[0]
        if inside.op == "comp" and inside.args[0].op == "cut" and inside.args[0].args[0] is a[0] and inside.args[0].args[1] is k.num(0) and inside.args[0].args[2].op == "at" and inside.args[3].op == "!=" \
                and {x.op for x in inside.args[3].args} == {"cell"} and {x.args[0] for x in inside.args[3].args} == {a[1], inside.args[1]}:
            return "unique", a[0]
    if op == "idx" and a[1] is k.num(0) and a[0].op == "comp" and a[0].args[3].op == "at" and a[0].args[2].op == "==" and a[0].args[2].args[0].op == "cell":
        return "place", a[0].args[0], a[0].args[2].args[1]
    return None


def say(e, names, depth=0):
    """値を言う名詞の形。names: 繰り返しの (種類, 番号) → 呼び方。"""
    if found := known(e):
        first, *more = [say(x, names, depth) for x in found[1:]]
        return {"abs": f"{first}の絶対値", "unique": f"（{first}から重複を除いたもの）", "place": f"（{first}の中で、{more[0] if more else ''}がはじめて出る番号（0から））"}[found[0]]
    s = lambda x: say(x, names, depth)      # noqa: E731
    op, a = e.op, e.args
    if op in ("cell", "at"):
        return names[op, a[0]]
    if op in ("var", "num"):
        return str(a[0])
    if op == "char":
        return "空白" if a[0] == " " else f"「{a[0]}」"
    if op == "text":
        return f"「{a[0]}」" if a[0] else "空の文字列"
    if op == "neg":
        return f"−({s(a[0])})"
    if op == "len":
        if a[0].op == "comp" and a[0].args[3].op == "cell" and a[0].args[2] is not TRUE:
            return s(a[0]) + "の個数"
        return s(a[0]) + ("の長さ" if inner(a[0].type) == "char" else "の個数")
    if op == "list":
        return "空の並び" if not a else s(a[0]) if len(a) == 1 and e.type == "seq<char>" else "[" + "、".join(map(s, a)) + "]"
    if op == "idx":
        if a[1].op == "num" or a[1].op == "at":
            return f"{s(a[0])}の先頭の{many(a[0])}" if a[1] is k.num(0) else f"{s(a[0])}の{a[1].args[0] + 1}番目の{many(a[0])}" if a[1].op == "num" else f"{s(a[0])}の（{s(a[1])}＋1）番目の{many(a[0])}"
        if a[1].op == "-" and a[1].args[0].op == "len" and a[1].args[0].args[0] is a[0] and a[1].args[1].op == "num":
            back = a[1].args[1].args[0]
            return f"{s(a[0])}の" + ("最後" if back == 1 else f"後ろから{back}番目") + f"の{many(a[0])}"
        if a[1].op == "-" and a[1].args[1] is k.num(1):
            return f"{s(a[0])}の{s(a[1].args[0])}番目の{many(a[0])}"
        return f"{s(a[0])}の（{s(a[1])}＋1）番目の{many(a[0])}"
    if op == "cut":
        low, high = a[1], a[2]
        if low is k.num(0):
            return f"{s(a[0])}のうち、{names['cell', high.args[0]]}より前の部分" if high.op == "at" and ("cell", high.args[0]) in names else f"{s(a[0])}のはじめの{s(high)}個"
        if high.op == "len" and high.args[0] is a[0]:
            if low.op == "-" and low.args[0] is high:
                return f"{s(a[0])}の最後の{s(low.args[1])}個"
            return f"{s(a[0])}から、はじめの{s(low)}個を除いた残り"
        return f"{s(a[0])}の、{s(low)}個目の次から{s(high)}個目まで"
    if op == "span":
        high = a[1].args[0] if a[1].op == "+" and a[1].args[1] is k.num(1) else None
        return f"{s(a[0])}から{s(high)}までの整数" if high is not None else f"{s(a[0])}以上{s(a[1])}未満の整数"
    if op == "comp":
        source, level, cond, item = a
        x = call(depth, names)
        inside = {**names, ("cell", level): x, ("at", level): f"{x}の番号（0から）"}
        chosen = "" if cond is TRUE else f"、{rest(claim(cond, inside, depth + 1))}もの"
        if item.op == "cell" and item.args[0] == level:
            return f"（{s(source)}の中の{many(source)} {x} のうち{chosen}）"
        changed = say(item, inside, depth + 1) if item.type != "bool" else f"「{claim(item, inside, depth + 1)}」かどうか"
        return f"（{s(source)}の中の{many(source)} {x} {'のうち' + chosen if chosen else 'のそれぞれ'}を、{changed}に変えたもの）"
    if op == "call":
        return s(a[1]) + OF[a[0]] if a[0] in OF else f"フィボナッチ数の{s(a[1])}番目（0番目が0）" if a[0] == "fibonacci" else TWO[a[0]].format(s(a[1]), s(a[2]))
    if op == "if":
        return f"（{claim(a[0], names, depth)}なら{s(a[1])}、そうでなければ{s(a[2])}）"
    if op == "+" and inner(e.type):
        return f"（{s(a[0])}の後ろに、{s(a[1])}をつなげたもの）"
    if op == "/":
        if a[0].op == "call" and a[0].args[0] == "sum" and a[1].op == "len" and a[1].args[0] is a[0].args[1]:
            return s(a[0].args[1]) + "の平均（小数は切り下げ）"
        return f"（{s(a[0])}÷{s(a[1])}、小数は切り下げ）"
    if op == "%":
        return f"（{s(a[0])}を{s(a[1])}で割った余り）"
    if op in MATH:
        return f"（{s(a[0])}{MATH[op]}{s(a[1])}）"
    return f"「{claim(e, names, depth)}」かどうか"


def claim(e, names, depth=0, no=False):
    """真か偽かを言う文の形。no なら、その否定。"""
    s = lambda x: say(x, names, depth)      # noqa: E731
    op, a = e.op, e.args
    if op == "bool":
        return "いつも正しい" if a[0] != no else "いつも正しくない"
    if op == "not":
        return claim(a[0], names, depth, not no)
    if op == "==>":
        return f"{claim(a[0], names, depth)}のに、{claim(a[1], names, depth, True)}" if no else f"（{claim(a[0], names, depth)}ときは、{claim(a[1], names, depth)}）"
    if op in ("&&", "||"):
        if (op == "&&") and a[0].op in ("<=", "<") and a[1].op in ("<=", "<") and a[0].args[1] is a[1].args[0] and not no:
            x, y = a[0], a[1]
            return f"{s(x.args[1])}は{s(x.args[0])}{'以上' if x.op == '<=' else 'より大きく、'}{s(y.args[1])}{'以下' if y.op == '<=' else '未満'}"
        left, right = claim(a[0], names, depth, no), claim(a[1], names, depth, no)
        return f"（{left}、かつ、{right}）" if (op == "&&") != no else f"（{left}、または、{right}）"
    if op in ("every", "some"):
        source, level, _, item = a[0].args if a[0].op == "comp" else (a[0], 1 + a[0].level, TRUE, k.make("bool", "cell", 1 + a[0].level))
        x = call(depth, names)
        inside = {**names, ("cell", level): x, ("at", level): f"{x}の番号（0から）"}
        if (op == "every") != no:
            return f"{s(source)}の中のどの{many(source)} {x} も、{claim(item, inside, depth + 1, no)}"
        return f"{s(source)}の中に、{rest(claim(item, inside, depth + 1, no))}{many(source)} {x} がある"
    if op in SAID:
        left, right = a
        if op in ("==", "!=") and left.op == "%" and right is k.num(0):
            return f"{s(left.args[0])}は{s(left.args[1])}で割り切れ" + ("ない" if (op == "!=") != no else "る")
        return SAID[op][no].format(s(left), s(right))
    if op == "if" and {a[1], a[2]} == {TRUE, k.FALSE}:
        return claim(a[0], names, depth, no != (a[1] is k.FALSE))
    if op == "if":
        return f"（{claim(a[0], names, depth)}なら「{claim(a[1], names, depth, no)}」、そうでなければ「{claim(a[2], names, depth, no)}」）"
    return s(e) + ("は偽" if no else "は真")


def back(e):
    """式 → 日本語の1文。"""
    names = {"used": {x.args[0] for x in k.free(e)}}
    if e.type == "bool":
        return f"「{strip(claim(e, names))}」なら真、そうでなければ偽。"
    return f"{strip(say(e, names))}。"


def strip(t):
    """全体を囲むだけの括弧を外す。"""
    depth = 0
    for n, c in enumerate(t):
        depth += (c == "（") - (c == "）")
        if not depth and n < len(t) - 1:
            return t
    return t[1:-1] if t.startswith("（") else t


__all__ = ["V", "back"]
