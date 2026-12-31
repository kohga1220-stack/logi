"""証明つきの統計の計算を、CSV のデータで動かす。

  python -m logilang.stats 記述 データ.csv 列…           個数・平均・分散・標準偏差・中央値・最小・最大
  python -m logilang.stats 度数 データ.csv 列…           出てきた値と、その個数
  python -m logilang.stats 相関 データ.csv 列 列         共分散・相関係数
  python -m logilang.stats 回帰 データ.csv x y           y = 切片 + 傾き * x
  python -m logilang.stats 前後 データ.csv 前 後         同じ人の前と後を比べる（符号検定。p値は両側）
  python -m logilang.stats 群   データ.csv 値 組         組の平均の差・効果量（並べかえ検定。p値は両側。組が3つ以上なら、2つずつ全部）
  python -m logilang.stats 順位前後 データ.csv 前 後     前後と同じ。ただし、変化の大きさを順番に直して比べる（はずれ値に強い）
  python -m logilang.stats 順位群 データ.csv 値 組       群と同じ。ただし、値を順番に直して比べる
  python -m logilang.stats 割合群 データ.csv 列=値 組    その値になった人の割合を、組で比べる
  python -m logilang.stats t検定 データ.csv 値 組        2つの組の平均の差（正規分布を仮定する。何千人でも速い）
  python -m logilang.stats 対応t検定 データ.csv 前 後    同じ人の前と後（正規分布を仮定する）
  python -m logilang.stats 分散分析 データ.csv 値 組     3つ以上の組を1度に比べる（正規分布を仮定する）
  python -m logilang.stats 信頼性 データ.csv 列 列…      クロンバックのアルファ
  python -m logilang.stats 例 データ.csv                 列の一覧と、尋ね方の例
  python -m logilang.stats 聞く データ.csv               続けて尋ねる
  python -m logilang.stats 聞く データ.csv 問い          日本語で尋ねる（「後が前より高い人の割合は？」など）
"""

import argparse
import sys
from fractions import Fraction
from math import gcd, lcm

from ..errors import ToolMissing
from . import data, kiku, multi, normal
from .call import Library, NotAllowed

LIMIT = 90                      # 並べかえ検定にかかる時間の見込み（秒）の上限。見込みは、作り手の Linux で計った時間に合わせた、おおよその値


def number(text):
    """小数の文字を、そのままの分数にする。0.1 は、ちょうど 1/10。"""
    return Fraction(text.strip())


def columns(path, names, text=()):
    """選んだ列を、行をそろえて読む。どれかが空の行は除く。戻り値は (列の一覧, 除いた行の数)。"""
    fields, table, notes = data.read(path)
    missing = [n for n in names if n not in fields]
    if missing:
        raise NotAllowed(f"列「{missing[0]}」がない。ある列: {'、'.join(fields)}")
    for note in notes:
        print(f"（{note}）", file=sys.stderr)
    rows, dropped = [], 0
    for row in table:
        values = [row[n] for n in names]
        if not all(values):
            dropped += 1
            continue
        try:
            rows.append([v if n in text else number(v) for n, v in zip(names, values)])
        except (ValueError, ZeroDivisionError):
            raise NotAllowed(f"{row.line}行目に、数として読めない値がある: {'、'.join(values)}") from None
    if not rows:
        raise NotAllowed("使える行がない")
    return [list(c) for c in zip(*rows)], dropped


def numeric(values):
    """全部が数として読める列は、数にする。そうでなければ、文字のまま。"""
    try:
        return [number(v) for v in values]
    except (ValueError, ZeroDivisionError):
        return values


def show(x, exact=True):
    """見せるときだけ、小数第6位までに丸める。ちょうどその値でないとき（exact が偽のときも）は「約」を付ける。"""
    if isinstance(x, int):
        return str(x)
    text = f"{x.numerator / x.denominator:.6f}" if abs(x) < 10**9 else f"{float(x):.6g}"
    exact = exact and Fraction(text) == x
    text = text.rstrip("0").rstrip(".") if "." in text else text
    return ("" if exact else "約 ") + text


def line(label, value, note=""):
    print(f"  {label}: {value if isinstance(value, str) else show(value)}{note}")


def describe(lib, name, xs):
    print(f"{name}（{len(xs)}個）")
    middle, ordered = lib.call("newia", xs)
    if len(xs) > 1:
        deviation, variance, mean = lib.call("nejea", xs)
        line("平均", mean)
        line("分散（個数 - 1 で割る）", variance)
        line("標準偏差", show(deviation, deviation ** 2 == variance))
    else:
        line("平均", lib.call("amosa", xs)[0])
    line("中央値", middle)
    line("最小", ordered[0])
    line("最大", ordered[-1])


def frequency(lib, name, xs):
    print(f"{name}（{len(xs)}個）")
    for value, count in sorted(zip(*lib.call("jokeka", xs))):
        line(show(value), f"{count}個（{show(Fraction(100 * count, len(xs)))}%）")


def correlation(lib, names, xs, ys):
    r, squared, _ = lib.call("jonela", xs, ys)
    print(f"{names[0]} と {names[1]}（{len(xs)}組）")
    line("共分散（個数 - 1 で割る）", lib.call("mopama", xs, ys)[0])
    line("相関係数 r", show(r, r ** 2 == squared))
    line("r の2乗", squared)
    if len(xs) > 2 and squared < 1:
        between(lib, "p値（相関が 0 か。両側）", 1, len(xs) - 2, squared * (len(xs) - 2) / (1 - squared))
        print("  この p値は、「2つの列は関係がなく、正規分布に従う」と仮定したときの確率。仮定が合うかは、証明していない")


def regression(lib, names, xs, ys):
    slope, intercept = lib.call("sulola", xs, ys)
    print(f"{names[1]} = 切片 + 傾き * {names[0]}（{len(xs)}組）")
    line("傾き", slope)
    line("切片", intercept)
    _, squared, _ = lib.call("jonela", xs, ys) if len(set(ys)) > 1 else (0, 1, 0)
    if len(xs) > 2 and squared < 1:
        between(lib, "p値（傾きが 0 か。両側）", 1, len(xs) - 2, squared * (len(xs) - 2) / (1 - squared))
        print("  この p値は、「直線からのずれは、どこでも同じばらつきの正規分布」と仮定したときの確率。仮定が合うかは、証明していない")


def regress_many(lib, names, ys, *columns):
    """重回帰。names の1つ目が、予測したい列。文字の列は、値ごとの 0・1 の列に分ける。"""
    labels, used, notes = [], [], []
    for name, values in zip(names[1:], columns):
        if all(isinstance(v, Fraction) for v in values):
            labels.append(name)
            used.append(values)
            continue
        base, parts = multi.spread(name, values)
        if not parts:
            raise NotAllowed(f"列「{name}」の値が1種類しかない")
        if len(parts) > 20:
            raise NotAllowed(f"文字の列「{name}」の値が{len(parts) + 1}種類ある。多すぎるので、まとめるか外す")
        notes.append(f"{name} は、「{base}」を基準（0）にした")
        labels += [n for n, _ in parts]
        used += [v for _, v in parts]
    found = multi.fit(lib, labels, used, ys)
    print(f"{names[0]} を、{'・'.join(names[1:])} で予測する（重回帰。{len(ys)}行）")
    if found.free and found.inside:
        need, root = normal.critical(lib, found.free), lambda x: (lib.call("lusa", x * 10 ** 12)[0] + Fraction(1, 10 ** 6)) / 10 ** 6
        for name, slope, error in zip(found.names, found.slopes, found.errors):
            reach = need * root(error)
            low, high = normal.tail(lib, 1, found.free, slope ** 2 / error)
            line(name, f"{show(slope)}（95%信頼区間 {show(slope - reach)} から {show(slope + reach)}、p値 {within(low, high)}）")
    else:
        for name, slope in zip(found.names, found.slopes):
            line(name, slope)
        print("  （行が足りないか、ぴったり合っているので、範囲と p値は出さない）")
    for note in notes:
        print(f"  {note}")
    line("決定係数 R²", 1 - found.inside / found.whole, "（予測で説明できた、ずれの割合）")
    if found.free and found.inside:
        up = len(found.slopes) - 1
        line("自由度を調整した R²", 1 - found.inside / found.free / (found.whole / (len(ys) - 1)))
        strength = (found.whole - found.inside) / up / (found.inside / found.free)
        line("F の値", strength, f"（自由度 {up}、{found.free}）")
        between(lib, "p値（どの係数も 0 か）", up, found.free, strength)
        print("  範囲と p値は、「予測からのずれは、どこでも同じばらつきの正規分布」と仮定したときのもの。仮定が合うかは、証明していない")


def paired(lib, names, xs, ys):
    p, up, down = lib.call("jouma_ekuka", xs, ys)
    print(f"{names[0]} から {names[1]} への変化（{len(xs)}組）")
    line("増えた", f"{up}組")
    line("減った", f"{down}組")
    line("同じ（検定では使わない）", f"{len(xs) - up - down}組")
    change = [y - x for x, y in zip(xs, ys)]
    line("変化の平均", lib.call("amosa", change)[0])
    span(lib, change)
    chance("p値（符号検定・両側）", p, "（増えたか減ったかだけを見る）")
    whole, step, _ = aligned([Fraction(0), *map(abs, change)])
    try:
        heavy(len(xs), sum(whole))
        p, extreme, every = lib.call("wewuma_lasi_ekuka", change, whole[1:], step)
        chance("p値（並べかえ検定・両側）", p, f"（変化の大きさも見る。{many(every)}の符号の付け方のうち {many(extreme)}）")
    except NotAllowed as why:                                         # 符号検定の答えは、もう出ている
        print(f"  並べかえ検定は、しない: {why}")
    print("  どちらの p値も、「増えるのと減るのは半々で、組どうしは関係がない」と仮定したときの確率（並べかえ検定では、変化の大きさごとに半々）。仮定が合うかは、証明していない")


def aligned(xs):
    """値を、0 以上の整数にそろえる。(整数, ko, la)。もとの値 = ko × 整数 + la。合っていることは、手順の前提条件で確かめる。"""
    low, scale = min(xs), lcm(*(x.denominator for x in xs))
    whole = [int((x - low) * scale) for x in xs]
    step = gcd(*whole) or 1
    return [n // step for n in whole], Fraction(step, scale), low


def many(n):
    return f"{n:,} 通り" if n < 10 ** 15 else f"約 {n:.2e} 通り" if n < 10 ** 300 else f"{len(str(n))}けたの数の通り"


def cost(people, total, few=0):
    """並べかえ検定1回の、時間の見込み（秒）。total は整数にそろえた値の合計、few は少ないほうの組の人数。"""
    return 0.6 * (people * total / 2.5e6) ** 1.5 + people ** 2 * few * total / 7e9


def heavy(people, total, few=0):
    """時間の見込みが長すぎれば、断る。"""
    seconds = cost(people, total, few)
    if seconds > LIMIT:
        raise NotAllowed(f"人数が多いか、値が細かすぎて、並べかえ検定の数え上げに時間がかかりすぎる（およそ{show(max(2, round(seconds / 60)))}分の見込み）。値を丸める（たとえば整数にする）と、数えられることがある。t検定なら、人数が多くても計算できる（正規分布を仮定する）")


def small(p):
    """p値。とても小さいときは、0 と見せない。"""
    return show(p) if p >= Fraction(1, 10 ** 6) else f"0.000001 より小さい（約 {p.numerator / p.denominator:.2g}）"


def chance(label, p, note=""):
    line(label, small(p), note)


def split(xs, labels):
    kinds = sorted(set(labels))
    if len(kinds) != 2:
        raise NotAllowed(f"組が、2つ以上要る（{len(kinds)}つしかない: {'、'.join(kinds)}）")
    return kinds, *([x for x, k in zip(xs, labels) if k == kind] for kind in kinds)


def shuffle(lib, one, two):
    """2つの組の並べかえ検定。(p値, 実際以上に開く分け方の数, 全部の数, 平均の差)"""
    if len(one) > len(two):                                           # 少ないほうを1つ目にすると、速い
        p, extreme, every, gap = shuffle(lib, two, one)
        return p, extreme, every, -gap
    one, two = sorted(one), sorted(two)                               # 組の中の並びは、答えに関係しない。小さい順だと、少し速い
    whole, step, low = aligned(one + two)
    heavy(len(whole), sum(whole), len(one))
    return lib.call("wewuma_konimo", one, two, whole, step, low)


def edge(lib, name, one, two):
    """差の範囲の、下の端。「差は la だ」と仮定した片側の検定（p値は la とともに増えることを証明ずみ）で、p値が 0.025 以下になる、いちばん大きい la。
    前と後のときは、two を空にする。戻り値は (la, 刻み)。人数が少なくて決まらないとき、時間がかかりすぎるときは None。"""
    everyone = one + two or [Fraction(0)]
    unit = aligned(everyone if two else [Fraction(0), *one])[1]
    start = min(one) - (max(two) if two else 0) - unit                   # ここでは、実際の分け方が、いちばん端になる
    middle = Fraction(sum(one), len(one)) - (Fraction(sum(two), len(two)) if two else 0)

    def share(la):
        moved = [x - la for x in one]
        whole, step, low = aligned(moved + two if two else [Fraction(0), *map(abs, moved)])
        extreme, every = lib.call(name, one, two, la, whole, step, low) if two else lib.call(name, one, la, whole[1:], step)
        return Fraction(extreme, every)

    # 刻みは、差のばらつき（標準誤差）の4分の1より細かくする。3秒ほどで済むなら、もっと細かくする
    spread = sum(sum((float(x) - sum(map(float, xs)) / len(xs)) ** 2 for x in xs) / len(xs) ** 2 for xs in (one, two) if xs) ** 0.5
    first, wide = float(middle - start) - 1.96 * spread, max(spread / 4, float(unit) / 100)          # 端の見当と、その前後を探す幅。見当が外れても、答えは変わらない

    def seconds(fine):                                                # 端を探すのに、およそ何秒かかるか
        moved = [x - start - unit / fine for x in one]
        whole = aligned(moved + two if two else [Fraction(0), *map(abs, moved)])[0]
        return (3 + int(2 * wide / float(unit) * fine).bit_length()) * (0.15 + cost(len(everyone), sum(whole), min(len(one), len(two))))
    choices = (1000, 500, 200, 100, 50, 40, 25, 20, 10, 8, 5, 4, 2, 1)
    enough = [k for k in choices if float(unit) / k <= max(spread / 4, float(unit) / 1000)]
    fine = next((k for k in enough if seconds(k) <= 3), enough[-1])
    if seconds(fine) > 40 or share(start) > Fraction(25, 1000):
        return None
    if seconds(fine) > 5:
        print(f"信頼区間を計算しています（片側に、およそ{round(seconds(fine))}秒）…", file=sys.stderr)
    step, last = unit / fine, int((middle - start) / unit * fine) + 1
    out = lambda k: share(start + step * k) <= Fraction(25, 1000)      # noqa: E731
    low, high, jump = max(0, int((first - wide) / float(step))), min(last, int((first + wide) / float(step)) + 1), max(1, int(wide / float(step)))
    while low > 0 and not out(low):                                    # low では p値が 0.025 以下、high ではそれより大きい、というところまで広げる
        low, high, jump = max(0, low - jump), low, 2 * jump
    while high < last and out(high):
        low, high, jump = high, min(last, high + jump), 2 * jump
    while high - low > 1:
        k = (low + high) // 2
        low, high = (k, high) if out(k) else (low, k)
    return start + step * low, step


def span(lib, one, two=()):
    """差（変化）の 95% 信頼区間を書く。"""
    two = list(two)
    first = edge(lib, "lana_ekuka" if two else "lana_lasi_ekuka", one, two)
    second = edge(lib, "lana_ekuka", two, one) if two else edge(lib, "lana_lasi_ekuka", [-x for x in one], [])
    if first is None or second is None:
        line("95%信頼区間", "出さない（人数が少なすぎて決まらないか、多くて時間がかかりすぎる）")
        return
    line("95%信頼区間", f"{show(first[0])} から {show(-second[0])} まで", f"（{show(max(first[1], second[1]))} 刻みで、広いほうに取った）")


def every_pair(lib, names, xs, labels, how):
    """組が3つ以上のとき。どの2つの組も比べ、比べる回数が増えたぶん p値を直す（ホルムの方法）。how は「平均」「順位」「割合」。"""
    kinds = sorted(set(labels))
    pairs = [(a, b) for i, a in enumerate(kinds) for b in kinds[i + 1:]]
    if len(pairs) > 45:
        raise NotAllowed(f"組が多すぎる（{len(kinds)}つ。10までにする）")
    values = {k: [x for x, own in zip(xs, labels) if own == k] for k in kinds}
    print(f"{names[0]}{'の割合' if how == '割合' else ''}を {names[1]} で{'、順位にして' if how == '順位' else ''}比べる（どの2つの組も。{len(pairs)}回）")
    for k in kinds:
        middle = lib.call("newia", values[k])[0] if how == "順位" else lib.call("amosa", values[k])[0]
        line(k, f"{show(100 * middle)}%（{len(values[k])}個のうち {sum(values[k])}個）" if how == "割合" else f"{'中央値' if how == '順位' else '平均'} {show(middle)}（{len(values[k])}個）")
    found = []
    for a, b in pairs:
        one, two = values[a], values[b]
        if how == "順位":
            ranks, = lib.call("jewuna_semuna", one + two)
            one, two = list(ranks[:len(one)]), list(ranks[len(one):])
        p, _, _, gap = shuffle(lib, one, two)
        if how == "順位":
            said = f"{a}のほうが大きい確率 {show(lib.call('wino_natopa', values[a], values[b])[0])}"
        else:
            said = f"差 {show(100 * gap)} ポイント" if how == "割合" else f"平均の差 {show(gap)}"
        found.append((p, f"{a} と {b}", said))
    found.sort(key=lambda f: f[0])
    better, = lib.call("lepelo_semuna", [f[0] for f in found])
    for (p, pair, said), q in zip(found, better):
        line(pair, f"{said}、直した p値 {small(q)}", f"（直す前 {small(p)}）")
    print("  p値は、2つずつの並べかえ検定（両側）。「直した」は、ホルムの方法。直した p値が 0.05 以下のものだけを選べば、本当は差のない組を1つでも選んでしまう確率は、全体で 0.05 以下（この性質は、知られた結果で、ここでは証明していない）")
    print("  この p値は、「どちらの組に入ったかは、値と関係がない」と仮定したときの確率。仮定が合うかは、証明していない")


def within(low, high):
    """上と下からはさんだ p値。見せる桁で同じなら1つにする。"""
    a, b = small(low), small(high)
    return a if a == b and a.startswith(("約", "0.000001")) else f"約 {a}" if a == b else f"{a} から {b} の間" if high >= Fraction(1, 10 ** 6) else "0.000001 より小さい"


def between(lib, label, up, down, strength):
    """正規分布を仮定する検定の p値。"""
    line(label, within(*normal.tail(lib, up, down, strength)))


def t_groups(lib, names, xs, labels):
    if len(set(labels)) > 2:
        return one_way(lib, names, xs, labels)
    kinds, one, two = split(xs, labels)
    gap, square, down, error = normal.groups(lib, one, two)
    print(f"{names[0]} を {names[1]} で比べる（ウェルチの t 検定。{kinds[0]} {len(one)}個、{kinds[1]} {len(two)}個）")
    t_lines(lib, f"平均の差（{kinds[0]} - {kinds[1]}）", gap, square, down, error)
    print("  この p値と範囲は、「どちらの組も正規分布」と仮定したときのもの（組が30人ずつくらいあれば、少しずれていても大きくは変わらない）。仮定が合うかは、証明していない")


def t_paired(lib, names, xs, ys):
    gap, square, down, error = normal.paired(lib, [y - x for x, y in zip(xs, ys)])
    print(f"{names[0]} から {names[1]} への変化（対応のある t 検定。{len(xs)}組）")
    t_lines(lib, "変化の平均", gap, square, down, error)
    print("  この p値と範囲は、「変化は正規分布」と仮定したときのもの。仮定が合うかは、証明していない")


def t_lines(lib, label, gap, square, down, error):
    line(label, gap)
    root = lambda x: lib.call("lusa", x)[0]      # noqa: E731
    reach = normal.critical(lib, down) * (root(error * 10 ** 12) + Fraction(1, 10 ** 6)) / 10 ** 6          # 平方根は切り捨てなので、1刻み足して広いほうに取る
    line("95%信頼区間", f"{show(gap - reach)} から {show(gap + reach)} まで")
    size = root(square)
    line("t の値", show(-size if gap < 0 else size, size ** 2 == square), f"（自由度 {show(down)}）")
    between(lib, "p値（両側）", 1, down, square)


def one_way(lib, names, xs, labels):
    kinds = sorted(set(labels))
    sets = [[x for x, k in zip(xs, labels) if k == kind] for kind in kinds]
    if len(kinds) < 2:
        raise NotAllowed("組が、2つ以上要る")
    means, outside, inside, up, down, strength = normal.variance(lib, sets)
    print(f"{names[0]} を {names[1]} で比べる（1要因の分散分析。{len(kinds)}組、{len(xs)}個）")
    for kind, mean, values in zip(kinds, means, sets):
        line(kind, f"平均 {show(mean)}（{len(values)}個）")
    line("ずれの2乗の合計", f"組の間 {show(outside)}、組の中 {show(inside)}")
    line("F の値", strength, f"（自由度 {up}、{down}）")
    line("効果の大きさ η²（全体のずれのうち、組の間の割合）", outside / (outside + inside))
    between(lib, "p値", up, down, strength)
    print("  この p値は、「どの組も、同じばらつきの正規分布」と仮定したときの確率。仮定が合うかは、証明していない。差があると言えても、どの組の間かは分からない（それは「群」で比べる）")


def cross(lib, names, ones, twos):
    """クロス集計と、カイ2乗検定。"""
    a, b = sorted(set(ones)), sorted(set(twos))
    if min(len(a), len(b)) < 2:
        raise NotAllowed(f"列「{names[0] if len(a) < 2 else names[1]}」の値が1種類しかない")
    if max(len(a), len(b)) > 30:
        raise NotAllowed("値の種類が多すぎる（30種類まで）")
    count = len(ones)
    cells = [[sum(x == p and y == q for x, y in zip(ones, twos)) for q in b] for p in a]
    fine, square, one, two = lib.call("konimo_ekuka", [a.index(x) for x in ones], [b.index(x) for x in twos], len(a), len(b))
    if not fine or list(one) != [sum(row) for row in cells]:
        raise RuntimeError("数えた結果が合わない")
    print(f"{names[0]} と {names[1]} の関係（カイ2乗検定。{count}行）")
    for p, row in zip(a, cells):
        line(p, "、".join(f"{q} {n}" for q, n in zip(b, row)) + f"（計 {sum(row)}）")
    free = (len(a) - 1) * (len(b) - 1)
    line("カイ2乗の値", square, f"（自由度 {free}）")
    strength = square / (count * (min(len(a), len(b)) - 1))
    root = lib.call("lusa", strength)[0]
    line("関係の強さ（クラメールの V。0 から 1）", show(root, root ** 2 == strength))
    line("p値", within(*normal.round_tail(lib, free, square)))
    print("  この p値は、「2つの列は関係がない」と仮定し、人数が多いときに成り立つ近似で出したもの。近似がどれだけ合うかは、証明していない")
    few = sum(Fraction(p * q, count) < 5 for p in one for q in two)
    if few * 5 > len(a) * len(b):
        print(f"  見込みの人数が5より少ないますが、{len(a) * len(b)}ますのうち {few}ますある。近似が合わないおそれがあるので、値をまとめるか、「割合群」で比べる")


def groups(lib, names, xs, labels):
    if len(set(labels)) > 2:
        return every_pair(lib, names, xs, labels, "平均")
    kinds, one, two = split(xs, labels)
    p, extreme, every, gap = shuffle(lib, one, two)
    print(f"{names[0]} を {names[1]} で比べる（{kinds[0]} {len(one)}個、{kinds[1]} {len(two)}個）")
    line(f"平均の差（{kinds[0]} - {kinds[1]}）", gap)
    span(lib, one, two)
    if len(set(one)) > 1 or len(set(two)) > 1:
        d, square, *_ = lib.call("ejewa", one, two)
        line("効果量 d（差 ÷ 2組を合わせた標準偏差）", show(d, d ** 2 == square))
    chance("p値（並べかえ検定・両側）", p, f"（{many(every)}の分け方のうち {many(extreme)}）")
    print("  この p値は、「どちらの組に入ったかは、値と関係がない」と仮定したときの確率。仮定が合うかは、証明していない")


def ranked_groups(lib, names, xs, labels):
    """ウィルコクソンの順位和検定（マン・ホイットニーの U 検定）の、正確な p値。同じ値があってもよい。"""
    if len(set(labels)) > 2:
        return every_pair(lib, names, xs, labels, "順位")
    kinds, one, two = split(xs, labels)
    ranks, = lib.call("jewuna_semuna", one + two)
    first, second = list(ranks[:len(one)]), list(ranks[len(one):])
    p, extreme, every, _ = shuffle(lib, first, second)
    print(f"{names[0]} を {names[1]} で、順位にして比べる（{kinds[0]} {len(one)}個、{kinds[1]} {len(two)}個）")
    for kind, values, order in zip(kinds, (one, two), (first, second)):
        line(f"{kind}の中央値", lib.call("newia", values)[0])
        line(f"{kind}の順位の平均", lib.call("amosa", order)[0], "（小さいほうから1番、2番…）")
    line(f"{kinds[0]}と{kinds[1]}から1つずつ選んだとき、{kinds[0]}のほうが大きい確率", lib.call("wino_natopa", one, two)[0], "（同じ値は半分と数える。0.5 なら差がない）")
    chance("p値（順位の並べかえ検定・両側）", p, f"（{many(every)}の分け方のうち {many(extreme)}）")
    print("  この p値は、「どちらの組に入ったかは、値と関係がない」と仮定したときの確率。仮定が合うかは、証明していない")


def ranked_paired(lib, names, xs, ys):
    """ウィルコクソンの符号つき順位検定の、正確な p値。変わらなかった組は除く。同じ大きさの変化があってもよい。"""
    change = [y - x for x, y in zip(xs, ys) if x != y]
    print(f"{names[0]} から {names[1]} への変化を、大きさの順位にして比べる（{len(xs)}組）")
    line("同じ（使わない）", f"{len(xs) - len(change)}組")
    if not change:
        raise NotAllowed("値が変わった組が1つもない")
    ranks, = lib.call("jewuna_semuna", [abs(d) for d in change])
    signed = [r if d > 0 else -r for r, d in zip(ranks, change)]
    line("増えた組の順位の合計", sum(r for r in signed if r > 0), f"（{sum(d > 0 for d in change)}組）")
    line("減った組の順位の合計", -sum(r for r in signed if r < 0), f"（{sum(d < 0 for d in change)}組）")
    whole, step, _ = aligned([Fraction(0), *ranks])
    heavy(len(whole), sum(whole))
    p, extreme, every = lib.call("wewuma_lasi_ekuka", signed, whole[1:], step)
    chance("p値（符号つき順位の並べかえ検定・両側）", p, f"（{many(every)}の符号の付け方のうち {many(extreme)}）")
    print("  この p値は、「変化の大きさごとに、増えるのと減るのは半々で、組どうしは関係がない」と仮定したときの確率。仮定が合うかは、証明していない")


def rates(lib, names, xs, labels):
    """2つの組の割合を比べる。値は 1（なった）と 0（ならなかった）。"""
    if len(set(labels)) > 2:
        return every_pair(lib, names, xs, labels, "割合")
    kinds, one, two = split(xs, labels)
    p, extreme, every, gap = shuffle(lib, one, two)
    print(f"{names[0]} の割合を、{names[1]} で比べる")
    for kind, values in zip(kinds, (one, two)):
        line(kind, f"{show(100 * lib.call('amosa', values)[0])}%（{len(values)}個のうち {sum(values)}個）")
    line(f"割合の差（{kinds[0]} - {kinds[1]}）", f"{show(100 * gap)} ポイント")
    chance("p値（並べかえ検定・両側）", p, f"（{many(every)}の分け方のうち {many(extreme)}）")
    print("  この p値は、「どちらの組に入ったかは、結果と関係がない」と仮定したときの確率。仮定が合うかは、証明していない")


def reliability(lib, names, items):
    alpha, _ = lib.call("lejoa", items)
    print(f"{'、'.join(names)}（{len(items)}問、{len(items[0])}人）")
    line("クロンバックのアルファ", alpha)


def prompt():
    try:
        return input("問い> ").strip()
    except EOFError:
        return ""


def guide(path):
    """列の一覧と、このデータで尋ねられる問いの例。計算はしない。"""
    fields, rows, notes = data.read(path)
    table = kiku.Table(fields, rows)
    print(f"{len(rows)}行、{len(fields)}列")
    for note in notes:
        print(f"  （{note}）")
    for name in fields:
        cells = [r[name] for r in rows if r[name]]
        blank = f"、空 {len(rows) - len(cells)}個" if len(cells) < len(rows) else ""
        if name in table.numeric:
            print(f"  {name}: 数（{show(min(map(Fraction, cells)))} から {show(max(map(Fraction, cells)))}{blank}）")
        else:
            kinds = list(dict.fromkeys(cells))
            print(f"  {name}: 文字（{'、'.join(kinds[:5])}{f' など {len(kinds)}種類' if len(kinds) > 5 else ''}{blank}）")
    print("尋ね方の例:")
    for question in kiku.examples(table):
        print(f"  python -m logilang.stats 聞く {path} \"{question}\"")
    return 0


def main(argv=None):
    ap = argparse.ArgumentParser(prog="python -m logilang.stats", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("what", choices=["記述", "度数", "相関", "回帰", "前後", "群", "順位前後", "順位群", "割合群", "t検定", "対応t検定", "分散分析", "重回帰", "カイ2乗", "信頼性", "聞く", "例"])
    ap.add_argument("file")
    ap.add_argument("columns", nargs="*")
    args = ap.parse_args(argv)
    names = args.columns
    if args.what in ("記述", "度数") and not names:
        print(f"「{args.what}」には、列の名前を1つ以上渡す（列の一覧は「例」で見られる）", file=sys.stderr)
        return 2
    if args.what not in ("記述", "度数", "重回帰", "信頼性", "聞く", "例") and len(names) != 2 or args.what in ("重回帰", "信頼性") and len(names) < 2:
        print(f"「{args.what}」に渡す列は、{'2つ以上' if args.what in ('重回帰', '信頼性') else 'ちょうど2つ'}", file=sys.stderr)
        return 2
    try:
        if args.what == "聞く":
            fields, rows, notes = data.read(args.file)
            table = kiku.Table(fields, rows)
            for note in notes:
                print(f"（{note}）", file=sys.stderr)
            tests = {"前後": paired, "群": groups, "順位前後": ranked_paired, "順位群": ranked_groups, "割合群": rates, "t前後": t_paired, "t群": t_groups, "分散群": one_way, "重回帰": regress_many, "カイ2乗": cross}
            lib = Library(say=lambda text: print(text, file=sys.stderr))
            if names:
                return kiku.ask(table, "".join(names), lib, show, tests=tests)
            print("問いを書いて、Enter を押してください。何も書かずに Enter で終わります。")
            while question := prompt():
                kiku.ask(table, question, lib, show, tests=tests)
            return 0
        if args.what == "例":
            return guide(args.file)
        if args.what in ("記述", "度数"):                       # 1列ずつ、空の所だけを除く
            pieces = [columns(args.file, [n]) for n in names]
        elif args.what == "割合群":
            column, sign, wanted = names[0].partition("=")
            if not sign:
                raise NotAllowed("1つ目は「列=値」の形で書く（たとえば 合否=合格）")
            (values, labels), dropped = columns(args.file, [column, names[1]], text=[column, names[1]])
            if wanted not in values:
                raise NotAllowed(f"列「{column}」に「{wanted}」という値がない。ある値: {'、'.join(sorted(set(values))[:10])}")
            pieces = [([[Fraction(v == wanted) for v in values], labels], dropped)]
        elif args.what == "重回帰":
            table, dropped = columns(args.file, names, text=names[1:])
            pieces = [([table[0], *map(numeric, table[1:])], dropped)]
        elif args.what == "カイ2乗":
            pieces = [columns(args.file, names, text=names)]
        else:
            pieces = [columns(args.file, names, text=names[1:] if args.what.endswith("群") or args.what in ("t検定", "分散分析") else ())]
        lib = Library(say=lambda text: print(text, file=sys.stderr))
        for k, (values, dropped) in enumerate(pieces):
            if args.what == "記述":
                describe(lib, names[k], values[0])
            elif args.what == "度数":
                frequency(lib, names[k], values[0])
            elif args.what == "信頼性":
                reliability(lib, names, values)
            else:
                {"相関": correlation, "回帰": regression, "重回帰": regress_many, "カイ2乗": cross, "前後": paired, "群": groups, "順位前後": ranked_paired, "順位群": ranked_groups, "割合群": rates, "t検定": t_groups, "対応t検定": t_paired, "分散分析": one_way}[args.what](lib, names, *values)
            if dropped:
                print(f"  （空の値がある {dropped}行は除いた）")
        return 0
    except NotAllowed as e:
        print(e, file=sys.stderr)
        return 1
    except OSError as e:
        print(f"読めません: {e}", file=sys.stderr)
        return 2
    except ToolMissing as e:
        print(e, file=sys.stderr)
        return 3
    except RuntimeError as e:
        print(e, file=sys.stderr)
        return 4


if __name__ == "__main__":
    sys.exit(main())
