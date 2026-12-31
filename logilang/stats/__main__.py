"""証明つきの統計の計算を、CSV か Excel（.xlsx）のデータで動かす。

  python -m logilang.stats 記述 データ.csv 列…           個数・平均・分散・標準偏差・中央値・最小・最大
  python -m logilang.stats 度数 データ.csv 列…           出てきた値と、その個数
  python -m logilang.stats 相関 データ.csv 列 列         共分散・相関係数
  python -m logilang.stats 相関表 データ.csv 列 列…      平均・標準偏差と、列どうしの相関の表（論文の形）
  python -m logilang.stats 回帰 データ.csv x y           y = 切片 + 傾き * x
  python -m logilang.stats 前後 データ.csv 前 後         同じ人の前と後を比べる（符号検定。p値は両側）
  python -m logilang.stats 群   データ.csv 値 組         組の平均の差・効果量（並べかえ検定。p値は両側。組が3つ以上なら、2つずつ全部）
  python -m logilang.stats 順位前後 データ.csv 前 後     前後と同じ。ただし、変化の大きさを順番に直して比べる（はずれ値に強い）
  python -m logilang.stats 順位群 データ.csv 値 組       群と同じ。ただし、値を順番に直して比べる
  python -m logilang.stats 割合群 データ.csv 列=値 組    その値になった人の割合を、組で比べる
  python -m logilang.stats t検定 データ.csv 値 組        2つの組の平均の差（正規分布を仮定する。何千人でも速い）
  python -m logilang.stats 対応t検定 データ.csv 前 後    同じ人の前と後（正規分布を仮定する）
  python -m logilang.stats 分散分析 データ.csv 値 組     3つ以上の組を1度に比べる（正規分布を仮定する。組の列を2つ書けば、2要因）
  python -m logilang.stats 対応分散分析 データ.csv 1回目 2回目 3回目   同じ人の、3つ以上の条件を1度に比べる
  python -m logilang.stats 重回帰 データ.csv 予測したい列 列…   いくつもの列から予測する（英語*時間 で、かけ合わせの効果も）
  python -m logilang.stats 階層的重回帰 データ.csv 予測したい列 列… + 足す列… + 足す列…   列を足したとき、予測がどれだけ良くなるか
  python -m logilang.stats カイ2乗 データ.csv 列 列      文字の列どうしの、クロス集計と検定
  python -m logilang.stats 信頼性 データ.csv 列 列…      クロンバックのアルファと、問いごとの相関
  python -m logilang.stats 尺度 データ.csv 得点の名前 Q1〜Q5 --逆転 Q3 --段階 1 5 --出力 新しい.csv   問いの平均を得点にする
  python -m logilang.stats 例 データ.csv                 列の一覧と、尋ね方の例
  python -m logilang.stats 聞く データ.csv               続けて尋ねる
  python -m logilang.stats 聞く データ.csv 問い          日本語で尋ねる（「後が前より高い人の割合は？」など）
"""

import argparse
import csv
import os
import re
import sys
import unicodedata
from concurrent.futures import ThreadPoolExecutor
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


def expand(names, fields):
    """「英語*勉強時間」を、英語・勉強時間・その積に分ける。(列の名前, 積の組)"""
    out, products = [names[0]], []
    for name in names[1:]:
        parts = [name] if name in fields else [x.strip() for x in name.replace("×", "*").split("*")]
        if len(parts) > 2:
            raise NotAllowed("かけ合わせられるのは、2つの列まで")
        if names[0] in parts:
            raise NotAllowed(f"予測したい列「{names[0]}」を、予測に使う側にも書いている")
        out += [x for x in dict.fromkeys(parts) if x not in out]
        products += [tuple(parts)] if len(parts) == 2 else []
    return out, products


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
        chances = between(lib, "p値（相関が 0 か。両側）", 1, len(xs) - 2, squared * (len(xs) - 2) / (1 - squared))
        paper([f"r({len(xs) - 2}) = {digits(r, 2, True)}"], *chances)
        print("  この p値は、「2つの列は関係がなく、正規分布に従う」と仮定したときの確率。仮定が合うかは、証明していない")


def correlations(lib, names, *columns, out=None):
    """相関表。論文の表の形（平均・標準偏差と、下半分の相関）。"""
    size, count = len(names), len(columns[0])
    if size > 20:
        raise NotAllowed("相関表に入れられる列は、20個まで")
    if count < 3:
        raise NotAllowed("行が足りない（3行以上が要る）")
    if flat := [n for n, xs in zip(names, columns) if len(set(xs)) == 1]:
        raise NotAllowed(f"列「{flat[0]}」の値が全部同じなので、相関を出せない")

    def one(pair):
        r, squared, _ = lib.call("jonela", columns[pair[0]], columns[pair[1]])
        high = normal.tail(lib, 1, count - 2, squared * (count - 2) / (1 - squared))[1] if squared < 1 else 0
        return digits(r, 2, True) + ("**" if high < Fraction(1, 100) else "*" if high < Fraction(5, 100) else "")
    pairs = [(i, j) for i in range(size) for j in range(i)]
    with ThreadPoolExecutor(min(4, os.cpu_count() or 1)) as pool:                    # 1つずつ別のプログラムとして動くので、同時に動かせる
        found, spreads = dict(zip(pairs, pool.map(one, pairs))), list(pool.map(lambda xs: lib.call("nejea", xs), columns))
    table = [["", "平均", "標準偏差", *(str(k + 1) for k in range(size - 1))]]
    for i, name in enumerate(names):
        deviation, _, mean = spreads[i]
        table.append([f"{i + 1}. {name}", digits(mean), digits(deviation), *(found[i, j] if j < i else "—" if j == i else "" for j in range(size - 1))])
    wide = lambda text: sum(2 if unicodedata.east_asian_width(c) in "WF" else 1 for c in text)      # noqa: E731
    widths = [max(wide(row[k]) for row in table) for k in range(len(table[0]))]
    print(f"相関表（{count}行）")
    for row in table:
        print("  " + "  ".join((x + " " * (w - wide(x))) if k == 0 else (" " * (w - wide(x)) + x) for k, (x, w) in enumerate(zip(row, widths))).rstrip())
    print(f"  * p < .05、** p < .01（両側）。{len(pairs)}組を1度に調べているので、関係がなくても、20組に1組ほどは * が付く。p値は正規分布を仮定したもの")
    if out:
        write_new(out, table)
        print(f"  {out} に書き出した")


def write_new(path, rows):
    """新しい CSV を作る。もうあるファイルには書かない。"""
    try:
        with open(path, "x", encoding="utf-8-sig", newline="") as f:
            csv.writer(f).writerows(rows)
    except FileExistsError:
        raise NotAllowed(f"{path} は、もうある。上書きはしないので、別の名前を書いてください") from None


def regression(lib, names, xs, ys):
    slope, intercept = lib.call("sulola", xs, ys)
    print(f"{names[1]} = 切片 + 傾き * {names[0]}（{len(xs)}組）")
    line("傾き", slope)
    line("切片", intercept)
    _, squared, _ = lib.call("jonela", xs, ys) if len(set(ys)) > 1 else (0, 1, 0)
    if len(xs) > 2 and squared < 1:
        between(lib, "p値（傾きが 0 か。両側）", 1, len(xs) - 2, squared * (len(xs) - 2) / (1 - squared))
        print("  この p値は、「直線からのずれは、どこでも同じばらつきの正規分布」と仮定したときの確率。仮定が合うかは、証明していない")


def design(lib, names, columns, products):
    """予測に使う列を作る。文字の列は、値ごとの 0・1 の列に分ける。(列の名前, 列, 説明, 数のまま使う列の名前)"""
    labels, used, notes, made = [], [], [], {}
    for name, values in zip(names[1:], columns):
        if all(isinstance(v, Fraction) for v in values):
            made[name] = [(name, values)]
            labels.append(name)
            used.append(values)
            continue
        base, parts = multi.spread(name, values)
        if not parts:
            raise NotAllowed(f"列「{name}」の値が1種類しかない")
        if len(parts) > 20:
            raise NotAllowed(f"文字の列「{name}」の値が{len(parts) + 1}種類ある。多すぎるので、まとめるか外す")
        notes.append(f"{name} は、「{base}」（いちばん多い値）を基準（0）にした")
        made[name] = parts
        labels += [n for n, _ in parts]
        used += [v for _, v in parts]
    plain = [n for n, parts in made.items() if parts[0][0] == n]
    if products:                                                          # 数の列は、平均からのずれに直してから掛ける（もとの列の係数が、「相手が平均のときの効き方」になる）
        middle = {n: lib.call("amosa", made[n][0][1])[0] if n in plain else Fraction(0) for pair in products for n in pair}
        notes.append("かけ合わせ（×）は、数の列を平均からのずれに直してから掛けた。もとの列の係数は、相手の列が平均（文字の列なら基準）のときの効き方")
    for a, b in products:
        for one, xs in made[a]:
            for two, zs in made[b]:
                labels.append(f"{one}×{two}")
                used.append([(x - middle[a]) * (z - middle[b]) for x, z in zip(xs, zs)])
    return labels, used, notes, plain


def by_steps(lib, names, steps, ys, *columns):
    """階層的重回帰。列を少しずつ足して、予測がどれだけ良くなったかを比べる。steps は、足す順の [(列の名前の一覧, 積の組の一覧)]。"""
    values, before, own, pairs = dict(zip(names[1:], columns)), None, [], []
    print(f"{names[0]} を、列を足しながら予測する（階層的重回帰。{len(ys)}行）")
    whole = None
    for k, (more, products) in enumerate(steps, 1):
        own, pairs = own + more, pairs + products
        labels, used, *_ = design(lib, [names[0], *own], [values[n] for n in own], pairs)
        fit = multi.fit(lib, labels, used, ys, only_gaps=True)
        if not fit.free or not fit.inside:
            raise NotAllowed("行が足りないか、ぴったり合っているので、比べられない")
        share, added = 1 - fit.inside / fit.whole, "・".join([*more, *map("×".join, products)])
        if before is None:
            up, gain, base = len(labels), share, fit.whole
        else:
            up, gain, base = len(labels) - len(before.names) + 1, share - whole, before.inside
        strength = (base - fit.inside) / up / (fit.inside / fit.free)
        low, high = normal.tail(lib, up, fit.free, strength)
        line(f"{k}段目（{added} を{'使う' if before is None else '足す'}）", f"R² {show(share)}、増えた分 ΔR² {show(gain)}、F = {show(strength)}（自由度 {up}、{fit.free}）、p値 {within(low, high)}")
        paper([f"ΔR² = {digits(gain, 2, True)}", f"ΔF({up}, {fit.free}) = {digits(strength)}"], low, high)
        before, whole = fit, share
    print("最後の段の係数:")
    regress_many(lib, [names[0], *own], ys, *(values[n] for n in own), products=pairs)


def regress_many(lib, names, ys, *columns, products=()):
    """重回帰。names の1つ目が、予測したい列。products は、かけ合わせる列の名前の組。"""
    labels, used, notes, plain = design(lib, names, columns, products)
    found = multi.fit(lib, labels, used, ys)
    print(f"{names[0]} を、{'・'.join([*names[1:], *map('×'.join, products)])} で予測する（重回帰。{len(ys)}行）")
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
    if plain and not products:
        parts = []
        for name in plain:
            square, slope = found.standard(name)
            size = lib.call("lusa", square)[0]
            parts.append(f"{name} {show(-size if slope < 0 else size, size ** 2 == square)}")
        line("標準化した係数 β（予測の強さを、列どうしで比べるとき）", "、".join(parts))
    alike = [f"{n} {show(found.inflation(n))}" for n in plain if found.inflation(n) > 10]
    if alike:
        line("ほかの列と似すぎている列（VIF が 10 より大きい）", "、".join(alike), "。係数が不安定になりやすい")
    line("決定係数 R²", 1 - found.inside / found.whole, "（予測で説明できた、ずれの割合）")
    if found.free and found.inside:
        up = len(found.slopes) - 1
        line("自由度を調整した R²", 1 - found.inside / found.free / (found.whole / (len(ys) - 1)))
        strength = (found.whole - found.inside) / up / (found.inside / found.free)
        line("F の値", strength, f"（自由度 {up}、{found.free}）")
        chances = between(lib, "p値（どの係数も 0 か）", up, found.free, strength)
        paper([f"R² = {digits(1 - found.inside / found.whole, 2, True)}", f"F({up}, {found.free}) = {digits(strength)}"], *chances)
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


def digits(x, places=2, below_one=False):
    """論文に書く形の数。below_one は、1 を超えない量（r や p）。はじめの 0 を書かない。"""
    n = abs(x) * 10 ** places
    n = n.numerator // n.denominator + (2 * (n.numerator % n.denominator) >= n.denominator)                     # 四捨五入
    text = f"{n // 10 ** places}.{n % 10 ** places:0{places}d}"
    return ("−" if x < 0 and n else "") + (text.removeprefix("0") if below_one else text)


def paper(parts, low, high):
    """論文に書く形の1行（APA の書き方）。p値の範囲が、小数第3位まで1つに決まらなければ、範囲で書く。"""
    a, b = digits(low, 3, True), digits(high, 3, True)
    if high < Fraction(1, 1000):
        p = "p < .001"
    elif a == "1.000":
        p = "p > .999"
    else:
        p = f"p = {a}" if a == b else f"p = {a}–{b}"
    print(f"  論文に書く形: {', '.join([*parts, p])}（t・F・p などの記号は、斜体にする）")


def between(lib, label, up, down, strength):
    """正規分布を仮定する検定の p値。"""
    low, high = normal.tail(lib, up, down, strength)
    line(label, within(low, high))
    return low, high


def t_groups(lib, names, xs, labels):
    if len(set(labels)) > 2:
        return one_way(lib, names, xs, labels)
    kinds, one, two = split(xs, labels)
    gap, square, down, error = normal.groups(lib, one, two)
    print(f"{names[0]} を {names[1]} で比べる（ウェルチの t 検定。{kinds[0]} {len(one)}個、{kinds[1]} {len(two)}個）")
    for kind, values in zip(kinds, (one, two)):
        deviation, variance, mean = lib.call("nejea", values)
        line(kind, f"平均 {show(mean)}、標準偏差 {show(deviation, deviation ** 2 == variance)}")
    t_lines(lib, f"平均の差（{kinds[0]} - {kinds[1]}）", gap, square, down, error)
    d, exact, *_ = lib.call("ejewa", one, two)
    line("効果量 d（差 ÷ 2組を合わせた標準偏差）", show(d, d ** 2 == exact))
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
    chances = between(lib, "p値（両側）", 1, down, square)
    paper([f"t({down if Fraction(down).denominator == 1 else digits(down)}) = {digits(-size if gap < 0 else size)}"], *chances)


def afterwards(lib, names, compare):
    """分散分析のあとに、どの2つの間に差があるかを、t 検定で比べる（ホルムの方法で直す）。compare(i, j) は (差, t の2乗, 自由度, …)。"""
    pairs = [(i, j) for i in range(len(names)) for j in range(i + 1, len(names))]
    if len(pairs) < 2 or len(pairs) > 45:
        return

    def one(pair):
        try:
            gap, square, down, _ = compare(*pair)
        except NotAllowed:                                                # 人数やばらつきが足りない組
            return None
        return pair, gap, *normal.tail(lib, 1, down, square)
    with ThreadPoolExecutor(min(4, os.cpu_count() or 1)) as pool:
        found = list(pool.map(one, pairs))
    if None in found:
        print("  2つずつの比較は、2人以上でばらつきのある組が足りないので、出さない")
        return
    better = {}
    for side in (2, 3):                                                   # p値は上下からはさんであるので、直すのも、上下それぞれ
        order = sorted(found, key=lambda f: f[side])
        for f, q in zip(order, lib.call("lepelo_semuna", [Fraction(f[side]) for f in order])[0]):
            better.setdefault(f[0], []).append(q)
    print(f"  2つずつの比較（t 検定。{len(pairs)}回比べるぶん、ホルムの方法で p値を直した）")
    for (i, j), gap, low, high in found:
        print(f"    {names[i]} と {names[j]}: 平均の差 {show(gap)}、直した p値 {within(*better[i, j])}（直す前 {within(low, high)}）")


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
    chances = between(lib, "p値", up, down, strength)
    paper([f"F({up}, {down}) = {digits(strength)}", f"η² = {digits(outside / (outside + inside), 2, True)}"], *chances)
    afterwards(lib, kinds, lambda i, j: normal.groups(lib, sets[i], sets[j]))
    print("  この p値は、「どの組も、同じばらつきの正規分布」と仮定したときの確率。仮定が合うかは、証明していない。2つずつの比較は、ばらつきが等しいとは仮定しない（ウェルチ）")


def two_way(lib, names, ys, ones, twos):
    """2要因の分散分析（タイプ II）。予測に使う列を増やしたときに、ずれの2乗の合計がどれだけ減るかを比べる。"""
    first, second = multi.spread(names[1], ones)[1], multi.spread(names[2], twos)[1]
    if not first or not second:
        raise NotAllowed(f"列「{names[2] if first else names[1]}」の値が1種類しかない")
    cells = {(a, b): [y for y, p, q in zip(ys, ones, twos) if (p, q) == (a, b)] for a in sorted(set(ones)) for b in sorted(set(twos))}
    if len(cells) > 60:
        raise NotAllowed("組み合わせが多すぎる（60通りまで）")
    if gone := [f"{a}・{b}" for (a, b), values in cells.items() if not values]:
        raise NotAllowed(f"1つもデータのない組み合わせがある（{'、'.join(gone[:5])}）ので、この検定はできない")
    both = [(f"{a}×{b}", [x * z for x, z in zip(xs, zs)]) for a, xs in first for b, zs in second]
    fit = lambda parts: multi.fit(lib, [n for n, _ in parts], [v for _, v in parts], ys, only_gaps=True)      # noqa: E731
    whole = fit(first + second + both)
    if not whole.free or not whole.inside:
        raise NotAllowed("組み合わせの中に、ばらつきがない（または、人数が足りない）")
    added, alone, other = fit(first + second), fit(second), fit(first)
    print(f"{names[0]} を {names[1]} と {names[2]} で比べる（2要因の分散分析。{len(ys)}個）")
    for (a, b), values in cells.items():
        line(f"{a}・{b}", f"平均 {show(lib.call('amosa', values)[0])}（{len(values)}個）")
    for name, gap, up in ((names[1], alone.inside - added.inside, len(first)), (names[2], other.inside - added.inside, len(second)), (f"{names[1]}×{names[2]}（組み合わせの効果）", added.inside - whole.inside, len(both))):
        strength = gap / up / (whole.inside / whole.free)
        low, high = normal.tail(lib, up, whole.free, strength)
        line(name, f"F = {show(strength)}（自由度 {up}、{whole.free}）、p値 {within(low, high)}、偏η² {show(gap / (gap + whole.inside))}")
        paper([f"F({up}, {whole.free}) = {digits(strength)}", f"ηp² = {digits(gap / (gap + whole.inside), 2, True)}"], low, high)
    if len({len(v) for v in cells.values()}) > 1:
        print("  組み合わせごとの数がそろっていないので、1つずつの効果は、もう片方の列のぶんを除いて計算した（タイプ II の平方和。ほかのソフトの初期設定とは、値が違うことがある）")
    print("  組み合わせの効果があるときは、1つずつの効果だけを見て決めない。p値は、「どの組み合わせも、同じばらつきの正規分布」と仮定したときのもの。仮定が合うかは、証明していない")


def repeated(lib, names, *columns):
    """対応のある分散分析（1要因）。同じ人が、いくつもの条件を受けたとき。"""
    people, k = len(columns[0]), len(columns)
    if people < 2:
        raise NotAllowed("人数が足りない")
    means, _, _, inside, outside = lib.call("tipeka_ekuka", columns)
    *_, persons = lib.call("tipeka_ekuka", [list(row) for row in zip(*columns)])
    left, up, down = inside - persons, k - 1, (k - 1) * (people - 1)                                         # 条件でも、人でも説明できないずれ
    if not left:
        raise NotAllowed("だれの変わり方も同じで、ばらつきがない")
    strength = (outside / up) / (left / down)
    print(f"{'・'.join(names)} の差（対応のある分散分析。{people}人）")
    for name, mean in zip(names, means):
        line(name, f"平均 {show(mean)}")
    line("F の値", strength, f"（自由度 {up}、{down}）")
    line("効果の大きさ 偏η²", outside / (outside + left))
    low, high = between(lib, "p値", up, down, strength)
    if k > 2:
        line("いちばん厳しく見た p値", within(*normal.tail(lib, 1, people - 1, strength)), f"（自由度 1、{people - 1}。条件どうしの差のばらつきが、組み合わせによって違う（球面性がない）ときの、最も控えめな値）")
    paper([f"F({up}, {down}) = {digits(strength)}", f"ηp² = {digits(outside / (outside + left), 2, True)}"], low, high)
    afterwards(lib, names, lambda i, j: normal.paired(lib, [y - x for x, y in zip(columns[j], columns[i])]))
    print("  p値は、「正規分布で、条件どうしの差のばらつきが、どの組み合わせでも同じ（球面性）」と仮定したときのもの。仮定が合うかは、証明していない。2つの p値で結論が変わるときは、球面性の検討が要る")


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
    low, high = normal.round_tail(lib, free, square)
    line("p値", within(low, high))
    paper([f"χ²({free}, N = {count}) = {digits(square)}", f"V = {digits(root, 2, True)}"], low, high)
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


def reliability(lib, names, *items):
    """戻り値は、1人ずつの合計。"""
    alpha, totals = lib.call("lejoa", items)
    print(f"{'、'.join(names)}（{len(items)}問、{len(items[0])}人）")
    line("クロンバックのアルファ", alpha)
    if len(items) < 3:
        return totals
    against = []
    print("  問いごとに見ると（ほかの問いの合計との相関、その問いを除いたときのアルファ）")
    for k, (name, xs) in enumerate(zip(names, items)):
        rest, others = [a - x for a, x in zip(totals, xs)], items[:k] + items[k + 1:]
        if len(set(xs)) == 1 or len(set(rest)) == 1:
            print(f"    {name}: 値が全部同じなので、出せない")
            continue
        r, squared, _ = lib.call("jonela", xs, rest)
        spread = len({sum(row) for row in zip(*others)}) > 1
        print(f"    {name}: 相関 {show(r, r * r == squared)}、除くと {show(lib.call('lejoa', others)[0]) if spread else '出せない'}")
        if r < 0:
            against.append(name)
    if against:
        print(f"  {'、'.join(against)} は、ほかの問いとの相関がマイナス。向きが逆の問い（逆転項目）でないか、確かめてください（「尺度」の --逆転 で向きをそろえられる）")
    return totals


def spread_out(names, fields):
    """「Q1〜Q5」を、ファイルの並び順で Q1 から Q5 までに広げる。"""
    out = []
    for name in names:
        ends = re.split("[〜～]", name) if name not in fields else [name]
        for e in ends:
            if e not in fields:
                raise NotAllowed(f"列「{e}」がない。ある列: {'、'.join(fields)}")
        a, b = fields.index(ends[0]), fields.index(ends[-1])
        if len(ends) > 2 or a > b:
            raise NotAllowed(f"「{name}」は、左の列から右の列への範囲になっていない")
        out += [f for f in fields[a:b + 1] if f not in out]
    return out


def scale(lib, path, title, names, turned, ends, out):
    """逆転項目の向きをそろえて、1人ずつの平均を、尺度の得点にする。得点の列を足した CSV を書き出せる。"""
    fields, rows, notes = data.read(path)
    names, turned = spread_out(names, fields), spread_out(turned, fields)
    if title in fields:
        raise NotAllowed(f"「{title}」という列は、もうある。得点に別の名前を付けてください")
    if len(names) < 2:
        raise NotAllowed("尺度には、問いの列が2つ以上いる")
    if set(turned) - set(names):
        raise NotAllowed(f"逆転項目の「{next(n for n in turned if n not in names)}」が、尺度の列に入っていない")
    for note in notes:
        print(f"（{note}）", file=sys.stderr)
    whole = {}
    for k, row in enumerate(rows):
        try:
            whole.update({k: [Fraction(row[n]) for n in names]} if all(row[n] for n in names) else {})
        except (ValueError, ZeroDivisionError):
            raise NotAllowed(f"{row.line}行目に、数として読めない値がある") from None
    if not whole:
        raise NotAllowed("使える行がない")
    seen = min(map(min, whole.values())), max(map(max, whole.values()))
    low, high = ends or seen
    if low >= high or seen[0] < low or seen[1] > high:
        raise NotAllowed(f"段階が {show(low)} から {show(high)} なのに、データには {show(seen[0])} から {show(seen[1])} の値がある")
    flip = [n in turned for n in names]
    whole = {k: [low + high - x if f else x for x, f in zip(xs, flip)] for k, xs in whole.items()}
    if turned:
        print(f"逆転項目 {'、'.join(turned)} は、{show(low + high)} から引いて向きをそろえた（段階は {show(low)} から {show(high)}{'' if ends else '。データの最小と最大から決めた。違えば --段階 で書く'}）")
    items = [list(c) for c in zip(*whole.values())]
    if len({sum(xs) for xs in whole.values()}) == 1:
        raise NotAllowed("だれの得点も同じになるので、尺度にできない")
    totals = reliability(lib, [f"{n}（逆転）" if f else n for n, f in zip(names, flip)], *items)
    scores = {k: a / len(names) for k, a in zip(whole, totals)}
    describe(lib, title, list(scores.values()))
    if len(whole) < len(rows):
        print(f"  （空の値がある {len(rows) - len(whole)}行は、得点を空にした）")
    if out:
        write_new(out, [[*fields, title], *([*(row.shown.get(n, row[n]) for n in fields), plain(scores[k]) if k in scores else ""] for k, row in enumerate(rows))])
        print(f"得点の列「{title}」を足して、{out} に書き出した（得点は、小数第10位で四捨五入）")


def plain(x):
    return str(x.numerator) if x.denominator == 1 else digits(x, 10).replace("−", "-").rstrip("0")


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
    ap.add_argument("what", choices=["記述", "度数", "相関", "相関表", "回帰", "前後", "群", "順位前後", "順位群", "割合群", "t検定", "対応t検定", "分散分析", "対応分散分析", "重回帰", "階層的重回帰", "カイ2乗", "信頼性", "尺度", "聞く", "例"])
    ap.add_argument("file")
    ap.add_argument("columns", nargs="*")
    ap.add_argument("--逆転", nargs="+", default=[], metavar="列", help="「尺度」で、向きが逆の問い")
    ap.add_argument("--段階", nargs=2, type=Fraction, metavar=("最小", "最大"), help="「尺度」で、答えの段階（たとえば 1 5）")
    ap.add_argument("--出力", metavar="新しい.csv", help="「尺度」で得点の列を足した CSV、「相関表」で表の CSV の置き場所")
    args = ap.parse_args(argv)
    names, extra = args.columns, vars(args)
    if args.what != "尺度" and (extra["逆転"] or extra["段階"] or extra["出力"] and args.what != "相関表"):
        print("--逆転・--段階 は「尺度」で、--出力 は「尺度」と「相関表」で使う", file=sys.stderr)
        return 2
    if args.what == "尺度" and len(names) < 2:
        print("「尺度」には、得点の名前と、問いの列を渡す（たとえば 困難感 Q1〜Q5）", file=sys.stderr)
        return 2
    if args.what in ("記述", "度数") and not names:
        print(f"「{args.what}」には、列の名前を1つ以上渡す（列の一覧は「例」で見られる）", file=sys.stderr)
        return 2
    if args.what not in ("記述", "度数", "重回帰", "信頼性", "尺度", "聞く", "例", "対応分散分析", "相関表", "階層的重回帰") and len(names) != 2 and not (args.what == "分散分析" and len(names) == 3) or args.what in ("重回帰", "信頼性", "対応分散分析", "相関表") and len(names) < 2 and not (args.what in ("信頼性", "相関表") and names and re.search("[〜～]", names[0])):
        print(f"「{args.what}」に渡す列は、{'2つか3つ' if args.what == '分散分析' else '2つ以上' if args.what in ('重回帰', '信頼性', '対応分散分析', '相関表') else 'ちょうど2つ'}", file=sys.stderr)
        return 2
    try:
        if args.what == "聞く":
            fields, rows, notes = data.read(args.file)
            table = kiku.Table(fields, rows)
            for note in notes:
                print(f"（{note}）", file=sys.stderr)
            tests = {"前後": paired, "群": groups, "順位前後": ranked_paired, "順位群": ranked_groups, "割合群": rates, "t前後": t_paired, "t群": t_groups, "分散群": one_way, "2要因": two_way, "くり返し": repeated, "相関表": correlations, "信頼性": reliability, "重回帰": regress_many, "カイ2乗": cross}
            lib = Library(say=lambda text: print(text, file=sys.stderr))
            if names:
                return kiku.ask(table, "".join(names), lib, show, tests=tests)
            print("問いを書いて、Enter を押してください。何も書かずに Enter で終わります。")
            while question := prompt():
                kiku.ask(table, question, lib, show, tests=tests)
            return 0
        if args.what == "例":
            return guide(args.file)
        if args.what == "尺度":
            scale(Library(say=lambda text: print(text, file=sys.stderr)), args.file, names[0], names[1:], extra["逆転"], extra["段階"], extra["出力"])
            return 0
        if args.what in ("相関表", "信頼性"):
            names = spread_out(names, data.read(args.file)[0])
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
        elif args.what == "階層的重回帰":
            fields, groups_, steps = data.read(args.file)[0], [[]], []
            for name in names[1:]:
                groups_ += [[]] if name in ("+", "＋") else []
                groups_[-1] += [name] if name not in ("+", "＋") else []
            if len(groups_) < 2 or not all(groups_):
                raise NotAllowed("足す順に、+ で区切って書く（たとえば 困難感 経験年数 性別 + 形成的評価 + 形成的評価*経験年数）")
            seen = [names[0]]
            for more in groups_:
                every, products = expand([names[0], *more], fields)
                steps.append(([n for n in every[1:] if n not in seen], products))
                seen += steps[-1][0]
            if any(not own and not products for own, products in steps):
                raise NotAllowed("前の段と同じ列しかない段がある")
            table, dropped = columns(args.file, seen, text=seen[1:])
            by_steps(Library(say=lambda text: print(text, file=sys.stderr)), seen, steps, table[0], *map(numeric, table[1:]))
            if dropped:
                print(f"  （空の値がある {dropped}行は除いた）")
            return 0
        elif args.what == "重回帰":
            names, products = expand(names, data.read(args.file)[0])
            table, dropped = columns(args.file, names, text=names[1:])
            lib = Library(say=lambda text: print(text, file=sys.stderr))
            regress_many(lib, names, table[0], *map(numeric, table[1:]), products=products)
            if dropped:
                print(f"  （空の値がある {dropped}行は除いた）")
            return 0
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
            elif args.what == "相関表":
                correlations(lib, names, *values, out=extra["出力"])
            elif args.what == "信頼性":
                reliability(lib, names, *values)
            else:
                {"相関": correlation, "回帰": regression, "カイ2乗": cross, "前後": paired, "群": groups, "順位前後": ranked_paired, "順位群": ranked_groups, "割合群": rates, "t検定": t_groups, "対応t検定": t_paired, "対応分散分析": repeated, "分散分析": one_way if len(names) == 2 else two_way}[args.what](lib, names, *values)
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
