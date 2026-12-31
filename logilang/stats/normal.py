"""正規分布を仮定する検定（t 検定・分散分析・相関）。人数が多くても、すぐに計算できる。

p値は、F 分布の右はしの面積（t 検定は、F = t の2乗、分子の自由度 1）。この面積は不完全ベータ関数の値で、足し算の公式で書ける
（漸化式は、たとえば DLMF 8.17(iv) にある）。
公式の値を、証明ずみの手順が上と下からはさむ。どちらかの自由度が偶数なら lase_ekuka、どちらも奇数なら lase_seke。
カイ2乗検定の p値は、カイ2乗分布の右はしの面積。同じように、konupo_ekuka（自由度が偶数）と konupo_seke（奇数）がはさむ。
自由度が整数でないとき（ウェルチの t 検定）は、すぐ下とすぐ上の整数の自由度ではさむ（t 分布では、自由度が増えると右はしは小さくなる）。
公式が、それぞれの分布の面積と等しいことは、ここでは証明していない。
"""

from fractions import Fraction
from math import floor

from .call import NotAllowed

FINE = 10 ** 30


def exact(lib, up, down, share):
    """share = 誤差 ÷ (誤差 + 効果)。(下, 上)"""
    if down % 2 == up % 2 == 1:
        low, high, *_ = lib.call("lase_seke", down // 2, up // 2, share, 110, FINE)
    elif down % 2 == 0:
        low, high, *_ = lib.call("lase_ekuka", up % 2 == 1, up // 2, share, down // 2, FINE)
    else:
        low, high, *_ = lib.call("lase_ekuka", True, down // 2, 1 - share, up // 2, FINE)
        low, high = 1 - high, 1 - low
    return max(Fraction(0), low), min(Fraction(1), high)


def tail(lib, up, down, strength):
    """F 分布（自由度 up・down）で、strength（F の値）以上になる確率。(下, 上)。down は、分数でもよい（t 検定のときだけ）。"""
    def at(n):
        share = Fraction(n) / (n + up * strength)
        if share.denominator < 10 ** 24:
            return exact(lib, up, n, share)
        rough = Fraction(floor(share * 10 ** 20), 10 ** 20)             # 長い分数は、20桁に丸めた前後の2つではさむ
        return exact(lib, up, n, rough)[0], exact(lib, up, n, min(Fraction(1), rough + Fraction(1, 10 ** 20)))[1]
    if down == int(down):
        return at(int(down))
    return at(floor(down) + 1)[0], at(floor(down))[1]


def round_tail(lib, free, square):
    """カイ2乗分布（自由度 free）で、square 以上になる確率。(下, 上)"""
    def at(half):
        more = 2 * floor(half) + 140                                      # ここから先の項は、1つごとに半分以下になる
        if free % 2 == 0:
            return lib.call("konupo_ekuka", free // 2, half, more, FINE)[:2]
        return lib.call("konupo_seke", free // 2, half, more, FINE)[:2]
    half = square / 2
    if half > 2000:                                                       # 大きすぎるときは、2000 のときの値を上限にする（値が大きいほど、確率は小さい）
        return Fraction(0), min(Fraction(1), max(at(Fraction(2000))[1], Fraction(1, 10 ** 28)))
    low = high = half
    if half.denominator > 10 ** 24:
        low = Fraction(floor(half * 10 ** 20), 10 ** 20)
        high = low + Fraction(1, 10 ** 20)
    return max(Fraction(0), at(high)[0]), min(Fraction(1), at(low)[1])


def critical(lib, down):
    """両側 5% になる t の値を、大きいほうに取ったもの（0.0001 刻み）。"""
    z, v = 1.959964, float(down)
    guess = z + (z ** 3 + z) / (4 * v) + (5 * z ** 5 + 16 * z ** 3 + 3 * z) / (96 * v ** 2) + (3 * z ** 7 + 19 * z ** 5 + 17 * z ** 3 - 15 * z) / (384 * v ** 3)
    enough = lambda k: tail(lib, 1, down, Fraction(k, 10000) ** 2)[1] <= Fraction(5, 100)      # noqa: E731
    low, high, jump = int(guess * 10000), int(guess * 10000) + 1, 2
    while not enough(high):
        low, high, jump = high, high + jump, 2 * jump
    jump = 2
    while enough(low):
        low, high, jump = max(0, low - jump), low, 2 * jump
    while high - low > 1:
        middle = (low + high) // 2
        low, high = (low, middle) if enough(middle) else (middle, high)
    return Fraction(high, 10000)


def groups(lib, one, two):
    """ウェルチの t 検定（ばらつきが等しいとは仮定しない）。(差, t の2乗, 自由度, 標準誤差の2乗)"""
    if min(len(one), len(two)) < 2:
        raise NotAllowed("どの組にも、2人以上が要る")
    (a, mean_a), (b, mean_b) = lib.call("jatoa", one), lib.call("jatoa", two)
    a, b = a / len(one), b / len(two)
    if a + b == 0:
        raise NotAllowed("どちらの組にも、ばらつきがない")
    return mean_a - mean_b, (mean_a - mean_b) ** 2 / (a + b), (a + b) ** 2 / (a ** 2 / (len(one) - 1) + b ** 2 / (len(two) - 1)), a + b


def paired(lib, change):
    if len(change) < 2:
        raise NotAllowed("2組以上が要る")
    spread, mean = lib.call("jatoa", change)
    if spread == 0:
        raise NotAllowed("変化に、ばらつきがない")
    return mean, mean ** 2 * len(change) / spread, len(change) - 1, spread / len(change)


def variance(lib, sets):
    """1要因の分散分析。(組の平均, 組の間のずれ, 組の中のずれ, 自由度2つ, F)"""
    means, _, people, inside, between = lib.call("tipeka_ekuka", sets)
    up, down = len(sets) - 1, people - len(sets)
    if down < 1 or inside == 0:
        raise NotAllowed("組の中に、ばらつきがない（または、人数が足りない）")
    return means, between, inside, up, down, (between / up) / (inside / down)
