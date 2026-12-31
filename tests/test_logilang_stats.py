"""証明つきの統計の計算（logilang/stats）が、ほかの計算（Python の statistics と、総当たり）と合うか。データは、どれも作り物。"""

import csv
import random
import re
import shutil
import statistics
from fractions import Fraction
from itertools import combinations
from math import comb, exp, lgamma, log
from pathlib import Path

import pytest

from logilang.stats import __main__ as cli
from logilang.stats import call, multi, normal

EXAMPLE = Path(call.HERE) / "example.csv"
MICRO = Fraction(1, 1_000_000)


@pytest.fixture(scope="module")
def lib(tmp_path_factory):
    if shutil.which("dafny") is None:
        pytest.skip("dafny が入っていない")
    with pytest.MonkeyPatch.context() as patch:
        patch.setenv("LOGI_CACHE", str(tmp_path_factory.mktemp("cache")))
        said = []
        made = call.Library(say=said.append)
        assert said[-1].startswith("証明: 合格")
        patch.setattr(cli, "Library", lambda say: made)
        call.Library(say=said.append)                             # 2回目は、前の結果を使う
        assert said[-1].startswith("証明: 済み")
        yield made


def lists(seed, pair=False):
    """整数も小数も負の数も同じ値もある、作り物の列。"""
    r = random.Random(seed)
    n = r.randint(3, 12)
    values = [[Fraction(r.randint(-30, 30), r.choice([1, 1, 2, 10])) for _ in range(n)] for _ in range(2)]
    for v in values:
        v[0] = v[1] + 1                                           # ばらつきのない列は、相関にも回帰にも渡せない
    return values if pair else values[0]


@pytest.mark.parametrize("seed", range(6))
def test_one_column_agrees_with_python(lib, seed):
    xs = lists(seed)
    deviation, variance, mean = lib.call("nejea", xs)
    assert (mean, variance) == (statistics.mean(xs), statistics.variance(xs))
    assert deviation ** 2 <= variance < (deviation + MICRO) ** 2
    middle, ordered = lib.call("newia", xs)
    assert middle == statistics.median(xs) and list(ordered) == sorted(xs)
    values, counts = lib.call("jokeka", xs)
    assert dict(zip(values, counts)) == {x: xs.count(x) for x in xs} and len(values) == len(set(xs))


@pytest.mark.parametrize("seed", range(6))
def test_two_columns_agree_with_python(lib, seed):
    xs, ys = lists(seed, pair=True)
    assert lib.call("mopama", xs, ys)[0] == sum((x - statistics.mean(xs)) * (y - statistics.mean(ys)) for x, y in zip(xs, ys)) / (len(xs) - 1)
    r, squared, _ = lib.call("jonela", xs, ys)
    assert abs(float(r) - statistics.correlation(xs, ys)) < 2e-6 and abs(float(squared) - statistics.correlation(xs, ys) ** 2) < 1e-9
    slope, intercept = lib.call("sulola", xs, ys)
    line = statistics.linear_regression([float(x) for x in xs], [float(y) for y in ys])
    assert abs(float(slope) - line.slope) < 1e-9 and abs(float(intercept) - line.intercept) < 1e-9


@pytest.mark.parametrize("seed", range(4))
def test_probabilities_agree_with_counting_every_case(lib, seed):
    xs, ys = lists(seed, pair=True)
    p, up, down = lib.call("jouma_ekuka", xs, ys)
    n, big = up + down, max(up, down)
    assert (up, down) == (sum(y > x for x, y in zip(xs, ys)), sum(y < x for x, y in zip(xs, ys)))
    assert p == min(Fraction(1), 2 * Fraction(sum(bin(k).count("1") >= big for k in range(2 ** n)), 2 ** n))
    one, two = xs[:4], ys[:5]
    everyone = one + two

    def gap(chosen):
        rest = [everyone[i] for i in range(len(everyone)) if i not in chosen]
        return abs(statistics.mean(everyone[i] for i in chosen) - statistics.mean(rest))
    ways = list(combinations(range(len(everyone)), len(one)))
    extreme = sum(gap(c) >= gap(ways[0]) for c in ways)
    assert lib.call("wewuma_ekuka", one, two) == [Fraction(extreme, len(ways)), extreme, len(ways), statistics.mean(one) - statistics.mean(two)]


def subsets(values):
    """{(選んだ数, 合計): 選び方の数}。表を1つずつ育てる、別のやり方。"""
    ways = {(0, 0): 1}
    for v in values:
        fresh = dict(ways)
        for (k, s), n in ways.items():
            fresh[k + 1, s + v] = fresh.get((k + 1, s + v), 0) + n
        ways = fresh
    return ways


@pytest.mark.parametrize("seed", range(6))
def test_counting_all_at_once_agrees_with_one_by_one(lib, seed):
    """大きな数に詰めて数える検定が、分け方を1つずつ見る検定と、同じ答えになる。小数・同じ値・負の値も。"""
    r = random.Random(seed)
    draw = [lambda: Fraction(r.randint(-5, 9)), lambda: Fraction(r.randint(-300, 300), 100), lambda: Fraction(r.randint(0, 2)), lambda: Fraction(r.randint(1, 9), 3), lambda: Fraction(4), lambda: Fraction(r.randint(0, 40), 4)][seed]
    one, two = [draw() for _ in range(r.randint(2, 6))], [draw() for _ in range(r.randint(2, 6))]
    whole, step, low = cli.aligned(one + two)
    assert lib.call("wewuma_konimo", one, two, whole, step, low) == lib.call("wewuma_ekuka", one, two)
    change = one + two
    whole, step, _ = cli.aligned([Fraction(0), *map(abs, change)])
    every = [abs(sum(x if bits >> i & 1 else -x for i, x in enumerate(change))) for bits in range(2 ** len(change))]
    extreme = sum(x >= abs(sum(change)) for x in every)
    assert lib.call("wewuma_lasi_ekuka", change, whole[1:], step) == [Fraction(extreme, len(every)), extreme, len(every)]


def test_a_hundred_people(lib):
    """1つずつは見られない人数。別のやり方（表）で数えたものと比べる。"""
    r = random.Random(3)
    one, two = [r.randint(1, 5) for _ in range(50)], [min(5, r.randint(1, 6)) for _ in range(50)]
    whole, step, low = cli.aligned([Fraction(x) for x in one + two])
    p, extreme, every, _ = lib.call("wewuma_konimo", [Fraction(x) for x in one], [Fraction(x) for x in two], whole, step, low)
    ways, total = subsets(one + two), sum(one + two)
    far = abs(2 * sum(one) - total)
    assert extreme == sum(n for (k, s), n in ways.items() if k == 50 and abs(2 * s - total) >= far) and every == comb(100, 50) and p == Fraction(extreme, every)
    change = [y - x for x, y in zip(one, two)] * 3                     # 150組
    whole, step, _ = cli.aligned([Fraction(0), *(Fraction(abs(x)) for x in change)])
    p, extreme, every = lib.call("wewuma_lasi_ekuka", [Fraction(x) for x in change], whole[1:], step)
    size, far = sum(map(abs, change)), abs(sum(change))
    assert extreme == sum(n for (k, s), n in subsets(map(abs, change)).items() if abs(2 * s - size) >= far) and every == 2 ** 150 and p == Fraction(extreme, every)


def middle_ranks(xs):
    order = sorted(xs)
    return [Fraction(2 * order.index(x) + 1 + order.count(x), 2) for x in xs]


@pytest.mark.parametrize("seed", range(5))
def test_ranks_agree_with_counting(lib, seed, tmp_path, capsys):
    """順位の検定が、順位を並べて数えたものと同じ答えになる。同じ値があるデータも。"""
    r = random.Random(seed)
    one, two = [Fraction(r.randint(1, 6 + 20 * seed), 2) for _ in range(4)], [Fraction(r.randint(1, 6 + 20 * seed), 2) for _ in range(6)]
    everyone = one + two
    ranks = middle_ranks(everyone)
    assert lib.call("jewuna_semuna", everyone) == [tuple(ranks)] and sum(ranks) == 55
    chance = Fraction(sum(2 * (a > b) + (a == b) for a in one for b in two), 2 * 24)
    assert lib.call("wino_natopa", one, two) == [chance]
    ways = [abs(sum(ranks[i] for i in c) - 22) for c in combinations(range(10), 4)]
    p, extreme, every, _ = cli.shuffle(lib, ranks[:4], ranks[4:])
    assert (extreme, every) == (sum(w >= ways[0] for w in ways), len(ways))
    path = tmp_path / "a.csv"
    path.write_text("値,組\n" + "".join(f"{float(x)},{k}\n" for xs, k in ((one, "あ"), (two, "い")) for x in xs), encoding="utf-8")
    assert cli.main(["順位群", str(path), "値", "組"]) == 0
    out = capsys.readouterr().out
    assert f"{every:,} 通りの分け方のうち {extreme:,} 通り" in out and cli.show(chance) in out


@pytest.mark.parametrize("seed", range(4))
def test_signed_ranks_agree_with_counting(lib, seed, tmp_path, capsys):
    r = random.Random(seed)
    before, after = [r.randint(0, 9) for _ in range(9)], [r.randint(2, 11) for _ in range(9)]
    change = [b - a for a, b in zip(before, after) if a != b]
    ranks = middle_ranks([abs(d) for d in change])
    up = sum(k for k, d in zip(ranks, change) if d > 0)
    sums = [sum(k for i, k in enumerate(ranks) if bits >> i & 1) for bits in range(2 ** len(ranks))]
    extreme = sum(abs(2 * x - sum(ranks)) >= abs(2 * up - sum(ranks)) for x in sums)
    path = tmp_path / "a.csv"
    path.write_text("前,後\n" + "".join(f"{a},{b}\n" for a, b in zip(before, after)), encoding="utf-8")
    assert cli.main(["順位前後", str(path), "前", "後"]) == 0
    out = capsys.readouterr().out
    assert f"増えた組の順位の合計: {cli.show(up)}（" in out and f"{len(sums):,} 通りの符号の付け方のうち {extreme:,} 通り" in out


def test_rates_agree_with_the_hypergeometric_count(lib, tmp_path, capsys):
    """割合の検定は、4つのマスの表の、超幾何分布で数えたものと同じ。"""
    path = tmp_path / "a.csv"
    rows = [("合格", "男")] * 18 + [("不合格", "男")] * 12 + [("合格", "女")] * 27 + [("不合格", "女")] * 8
    path.write_text("合否,性別\n" + "".join(f"{a},{b}\n" for a, b in rows), encoding="utf-8")
    assert cli.main(["割合群", str(path), "合否=合格", "性別"]) == 0
    out = capsys.readouterr().out
    far = abs(Fraction(27, 35) - Fraction(18, 30))
    extreme = sum(comb(45, k) * comb(20, 30 - k) for k in range(10, 31) if abs(Fraction(45 - k, 35) - Fraction(k, 30)) >= far)
    assert "男: 60%（30個のうち 18個）" in out and f"p値（並べかえ検定・両側）: {cli.show(Fraction(extreme, comb(65, 30)))}（" in out
    assert cli.main(["割合群", str(path), "合否", "性別"]) == 1 and cli.main(["割合群", str(path), "合否=優", "性別"]) == 1
    assert "列=値" in (err := capsys.readouterr().err) and "ある値: 不合格、合格" in err


@pytest.mark.parametrize("seed", range(5))
def test_the_correction_for_many_tests_is_the_step_down_one(lib, seed):
    r = random.Random(seed)
    ps = sorted(Fraction(r.randint(0, 100), 100 if seed % 2 else 800) for _ in range(6))
    better, = lib.call("lepelo_semuna", ps)
    assert better == tuple(max(min(Fraction(1), (6 - u) * ps[u]) for u in range(i + 1)) for i in range(6))
    for level in (Fraction(1, 100), Fraction(1, 20), Fraction(1, 5)):              # 1つずつ見て、初めて超えたら止まる方法と、同じものを選ぶ
        passed = 0
        while passed < 6 and ps[passed] <= level / (6 - passed):
            passed += 1
        assert [q <= level for q in better] == [i < passed for i in range(6)]


def test_three_groups(lib, tmp_path, capsys):
    path = tmp_path / "a.csv"
    data = {"い": [1, 2, 2, 3, 4], "ろ": [2, 4, 5, 5, 6], "は": [7, 8, 8, 9]}
    path.write_text("値,組,可\n" + "".join(f"{x},{k},{'○' if x > 4 else '×'}\n" for k, xs in data.items() for x in xs), encoding="utf-8")

    def p(one, two, key=lambda one, two: abs(statistics.mean(one) - statistics.mean(two))):
        one, two = [Fraction(x) for x in one], [Fraction(x) for x in two]
        rest = lambda c: [x for i, x in enumerate(one + two) if i not in c]      # noqa: E731
        ways = [key([(one + two)[i] for i in c], rest(c)) for c in combinations(range(len(one + two)), len(one))]
        return Fraction(sum(w >= ways[0] for w in ways), len(ways))
    for what, column, change in (("群", "値", lambda x, both: x), ("順位群", "値", lambda x, both: middle_ranks(both)[both.index(x)]), ("割合群", "可=○", lambda x, both: x > 4)):
        assert cli.main([what, str(path), column, "組"]) == 0
        out = capsys.readouterr().out
        found = sorted(p([change(x, data[a] + data[b]) for x in data[a]], [change(x, data[a] + data[b]) for x in data[b]]) for a, b in combinations(data, 2))
        fixed = [max(min(Fraction(1), (3 - u) * found[u]) for u in range(i + 1)) for i in range(3)]
        shown = [x for x in out.splitlines() if "直した p値" in x]
        assert [f"直した p値 {cli.show(q)}（直す前 {cli.show(a)}）" in x for a, q, x in zip(found, fixed, shown)] == [True] * 3


@pytest.mark.parametrize("seed", range(4))
def test_the_range_agrees_with_trying_every_split(lib, seed):
    """信頼区間の端が、1つずつ試す片側の検定で、p値が 0.025 を超える境目になっている。"""
    r = random.Random(seed)
    limit = Fraction(25, 1000)
    one, two = [Fraction(r.randint(0, 30), 1 + seed % 2) for _ in range(5)], [Fraction(r.randint(5, 40), 2) for _ in range(6)]

    def above(la):                                                     # 差が la だと仮定して、1つ目の組の合計が、実際以上になる分け方の割合
        moved = [x - la for x in one]
        return Fraction(sum(sum(c) >= sum(moved) for c in combinations(moved + two, 5)), comb(11, 5))

    def flips(xs, la):
        moved = [x - la for x in xs]
        return Fraction(sum(sum(x if bits >> i & 1 else -x for i, x in enumerate(moved)) >= sum(moved) for bits in range(2 ** len(xs))), 2 ** len(xs))
    low, unit = cli.edge(lib, "lana_ekuka", one, two)
    assert above(low) <= limit < above(low + unit)
    assert [above(low + unit * k) for k in range(-40, 41, 10)] == sorted(above(low + unit * k) for k in range(-40, 41, 10))
    change = one + [Fraction(r.randint(-10, 30)) for _ in range(4)]
    low, unit = cli.edge(lib, "lana_lasi_ekuka", change, [])
    assert flips(change, low) <= limit < flips(change, low + unit)


def test_the_one_sided_rule_seldom_misses_the_true_value():
    """差が 3 のデータを何度も作ると、範囲が 3 を外すのは 5% ほどより少ない（同じ形の分布で、差だけが違うとき）。片側の p値で確かめる。"""
    r, missed = random.Random(8), 0
    for _ in range(400):
        one, two = [Fraction(r.randint(0, 12) + 3) for _ in range(5)], [Fraction(r.randint(0, 12)) for _ in range(5)]
        moved = [x - 3 for x in one]
        sums = [sum(c) for c in combinations(moved + two, 5)]
        missed += min(sum(x >= sum(moved) for x in sums), sum(x <= sum(moved) for x in sums)) <= 252 * 0.025
    assert missed <= 400 * 0.05 + 2 * (400 * 0.05 * 0.95) ** 0.5


def test_too_few_people_for_a_range(lib, capsys):
    cli.span(lib, [Fraction(1), Fraction(2)], [Fraction(3), Fraction(5)])
    assert "出さない" in capsys.readouterr().out


def beta(a, b, x):
    """不完全ベータ関数（連分数）。F 分布の右はしを、ここでの公式とは別のやり方で計算する。"""
    if x >= 1 or x <= 0:
        return float(x >= 1)
    if x > (a + 1) / (a + b + 2):
        return 1 - beta(b, a, 1 - x)
    front = exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * log(x) + b * log(1 - x))
    c, d = 1.0, 1 / (1 - (a + b) * x / (a + 1))
    h = d
    for m in range(1, 3000):
        for k in (m * (b - m) * x / ((a + 2 * m - 1) * (a + 2 * m)), -(a + m) * (a + b + m) * x / ((a + 2 * m) * (a + 2 * m + 1))):
            d, c = 1 / (1 + k * d), 1 + k / c
            h *= c * d
        if abs(c * d - 1) < 1e-15:
            break
    return front * h / a


@pytest.mark.parametrize("up, down, strength", [(1, 10, 4), (1, 2, "0.3"), (1, 200, "3.84"), (2, 21, "2.657961"), (2, 7, 3), (4, 45, "5.5"), (3, 20, "1.1"), (3, 40, 9), (6, 3, 2), (1, 3556, "10.8"), (2, 3555, "2.9"), (5, 100, "0.02"), (1, 1, 2), (1, 11, "11.18"), (1, 3557, 4), (3, 1, 4), (3, 11, "2.5"), (5, 7, "0.4"), (7, 33, "1.7"), (3, 301, 4)])
def test_the_tail_agrees_with_another_formula(lib, up, down, strength):
    f = Fraction(strength)
    low, high = normal.tail(lib, up, down, f)
    right = beta(down / 2, up / 2, float(down / (down + up * f)))
    assert 0 <= high - low < Fraction(1, 10 ** 18) and abs(float(low) - right) < 1e-11


@pytest.mark.parametrize("down, strength", [(Fraction(173, 10), 6), (Fraction(39, 10), 2), (Fraction(3495001, 1000), 4)])
def test_broken_degrees_are_held_from_both_sides(lib, down, strength):
    low, high = normal.tail(lib, 1, down, Fraction(strength))
    right = beta(float(down) / 2, 0.5, float(down / (down + Fraction(strength))))
    assert low <= right <= high and high - low < Fraction(1, 30)


def test_t_values_in_the_tables(lib):
    """統計の本の表にある、両側 5% の t の値（小数第3位まで）。"""
    for down, value in ((4, "2.776"), (5, "2.571"), (10, "2.228"), (20, "2.086"), (60, "2.000"), (29, "2.045"), (120, "1.980")):
        assert abs(normal.critical(lib, down) - Fraction(value)) <= Fraction(6, 10000)


def test_t_test_and_analysis_of_variance(lib, tmp_path, capsys):
    r = random.Random(4)
    sets = {k: [Fraction(r.randint(0, 20) + 4 * i) for _ in range(7 + i)] for i, k in enumerate("あいう")}
    path = tmp_path / "a.csv"
    path.write_text("値,組\n" + "".join(f"{x},{k}\n" for k, xs in sets.items() for x in xs), encoding="utf-8")
    assert cli.main(["分散分析", str(path), "値", "組"]) == 0
    out = capsys.readouterr().out
    everyone = [x for xs in sets.values() for x in xs]
    inside = sum((x - statistics.mean(xs)) ** 2 for xs in sets.values() for x in xs)
    outside = sum((x - statistics.mean(everyone)) ** 2 for x in everyone) - inside
    f = (outside / 2) / (inside / (len(everyone) - 3))
    assert f"F の値: {cli.show(f)}（自由度 2、{len(everyone) - 3}）" in out and f"{beta((len(everyone) - 3) / 2, 1, float(inside / (inside + outside))):.6f}"[:7] in out
    one, two = sets["あ"], sets["い"]
    a, b = statistics.variance(one) / len(one), statistics.variance(two) / len(two)
    gap, square, down, error = normal.groups(lib, one, two)
    assert (gap, error, square) == (statistics.mean(one) - statistics.mean(two), a + b, gap ** 2 / (a + b)) and abs(down - (a + b) ** 2 / (a ** 2 / (len(one) - 1) + b ** 2 / (len(two) - 1))) == 0
    assert cli.main(["対応t検定", str(EXAMPLE), "前", "後"]) == 0 and "自由度 11" in capsys.readouterr().out
    assert cli.main(["t検定", str(EXAMPLE), "前", "組"]) == 0 and "95%信頼区間" in capsys.readouterr().out


PLANTS = {"ctrl": "4.17 5.58 5.18 6.11 4.50 4.61 5.17 4.53 5.33 5.14", "trt1": "4.81 4.17 4.41 3.59 5.87 3.83 6.03 4.89 4.32 4.69", "trt2": "6.31 5.12 5.54 5.50 5.37 5.29 4.92 6.15 5.80 5.26"}


def test_published_t_test_and_analysis_of_variance(lib):
    """R に付いているデータ（sleep と PlantGrowth）と、公表されている結果（出典は stats/README.md）。"""
    numbers = lambda text: [Fraction(x) for x in text.split()]      # noqa: E731
    one, two = numbers("0.7 -1.6 -0.2 -1.2 -0.1 3.4 3.7 0.8 0.0 2.0"), numbers("1.9 0.8 1.1 0.1 -0.1 4.4 5.5 1.6 4.6 3.4")
    gap, square, down, _ = normal.groups(lib, one, two)
    low, high = normal.tail(lib, 1, down, square)
    assert gap < 0 and abs(float(square) - 1.8608 ** 2) < 1e-3 and abs(float(down) - 17.776) < 1e-3 and low < Fraction("0.07939") < high
    sets = [numbers(xs) for xs in PLANTS.values()]
    *_, up, down, f = normal.variance(lib, sets)
    low, high = normal.tail(lib, up, down, f)
    assert (up, down, f"{float(f):.3f}", f"{float(low):.4f}", f"{float(high):.4f}") == (2, 27, "4.846", "0.0159", "0.0159")


def gamma_tail(a, x):
    """不完全ガンマ関数（連分数。x が大きいとき）と級数（小さいとき）。カイ2乗分布の右はしを、別のやり方で計算する。"""
    front = exp(-x + a * log(x) - lgamma(a))
    if x < a + 1:
        term = total = 1 / a
        for n in range(1, 5000):
            term *= x / (a + n)
            total += term
        return 1 - front * total
    b = x + 1 - a
    c, d = 1e300, 1 / b
    h = d
    for n in range(1, 5000):
        k = -n * (n - a)
        b += 2
        d = 1 / (k * d + b)
        c = b + k / c
        h *= c * d
        if abs(c * d - 1) < 1e-15:
            break
    return front * h


@pytest.mark.parametrize("free, square", [(1, "3.84"), (1, "0.01"), (2, "30.07"), (3, "7.81"), (4, 2), (9, "138.29"), (15, 25), (36, "1944.5"), (7, "0.5"), (99, 120), (100, 120)])
def test_the_chi_square_tail_agrees_with_another_formula(lib, free, square):
    low, high = normal.round_tail(lib, free, Fraction(square))
    assert 0 <= high - low < Fraction(1, 10 ** 18) and abs(float(low) - gamma_tail(free / 2, float(Fraction(square)) / 2)) < 1e-11


def test_a_huge_chi_square_is_only_bounded(lib):
    low, high = normal.round_tail(lib, 3, Fraction(10 ** 6))
    assert low == 0 and high < Fraction(1, 10 ** 20)


def test_published_chi_square(lib):
    """公表されている R の結果（出典は stats/README.md）。"""
    hair = [[68, 20, 15, 5], [119, 84, 54, 29], [26, 17, 14, 14], [7, 94, 10, 16]]
    sex = [[56, 52], [143, 143], [34, 37], [46, 81]]
    for table, square, free, p in ((hair, "138.29", 9, None), (sex, "7.9942", 3, "0.04613")):
        ones = [i for i, row in enumerate(table) for n in row for _ in range(n)]
        twos = [j for row in table for j, n in enumerate(row) for _ in range(n)]
        fine, value, *_ = lib.call("konimo_ekuka", ones, twos, len(table), len(table[0]))
        assert fine and f"{float(value):.{len(square.split('.')[1])}f}" == square
        low, high = normal.round_tail(lib, free, value)
        assert (f"{float(low):.5f}", f"{float(high):.5f}") == (p, p) if p else high < 2.2e-16


def test_cross_table(lib, tmp_path, capsys):
    r = random.Random(8)
    rows = [(r.choice("アイウ"), r.choice(["x", "x", "y", "z", "w"])) for _ in range(90)]
    path = tmp_path / "a.csv"
    path.write_text("組,答え\n" + "".join(f"{a},{b}\n" for a, b in rows), encoding="utf-8")
    assert cli.main(["カイ2乗", str(path), "組", "答え"]) == 0
    out = capsys.readouterr().out
    want = Fraction(0)
    for a in "アイウ":
        for b in "xyzw":
            hope = Fraction(sum(x == a for x, _ in rows) * sum(y == b for _, y in rows), 90)
            want += (rows.count((a, b)) - hope) ** 2 / hope
    assert f"カイ2乗の値: {cli.show(want)}（自由度 6）" in out and f"p値: 約 {gamma_tail(3, float(want) / 2):.6f}".rstrip("0") in out
    path.write_text("組,答え\nア,x\nア,y\n", encoding="utf-8")
    assert cli.main(["カイ2乗", str(path), "組", "答え"]) == 1


LONGLEY = """60323 83.0 234289 2356 1590 107608 1947
61122 88.5 259426 2325 1456 108632 1948
60171 88.2 258054 3682 1616 109773 1949
61187 89.5 284599 3351 1650 110929 1950
63221 96.2 328975 2099 3099 112075 1951
63639 98.1 346999 1932 3594 113270 1952
64989 99.0 365385 1870 3547 115094 1953
63761 100.0 363112 3578 3350 116219 1954
66019 101.2 397469 2904 3048 117388 1955
67857 104.6 419180 2822 2857 118734 1956
68169 108.4 442769 2936 2798 120445 1957
66513 110.8 444546 4681 2637 121950 1958
68655 112.6 482704 3813 2552 123366 1959
69564 114.2 502601 3931 2514 125368 1960
69331 115.7 518173 4806 2572 127852 1961
70551 116.9 554894 4007 2827 130081 1962"""
CERTIFIED = [("-3482258.63459582", "890420.383607373"), ("15.0618722713733", "84.9149257747669"), ("-0.0358191792925910", "0.0334910077722432"), ("-2.02022980381683", "0.488399681651699"),
             ("-1.03322686717359", "0.214274163161675"), ("-0.0511041056535807", "0.226073200069370"), ("1829.15146461355", "455.478499142212")]


def test_regression_agrees_with_the_certified_values(lib):
    """NIST の検査用データ（Longley）。丸めて計算すると、けたが落ちやすいことで知られる。出典は stats/README.md。"""
    ys, *columns = zip(*[[Fraction(x) for x in row.split()] for row in LONGLEY.splitlines()])
    found = multi.fit(lib, list("abcdef"), [list(c) for c in columns], list(ys))
    for slope, error, (want, spread) in zip(found.slopes, found.errors, CERTIFIED):
        assert abs(float(slope) / float(want) - 1) < 1e-13 and abs(float(error) ** 0.5 / float(spread) - 1) < 1e-13
    assert abs(float(found.inside) / 836424.055505915 - 1) < 1e-13 and abs(float(1 - found.inside / found.whole) / 0.995479004577296 - 1) < 1e-13


def test_regression_command(lib, tmp_path, capsys):
    path = tmp_path / "a.csv"
    r = random.Random(3)
    rows = [(r.randint(0, 20), r.randint(0, 9), r.choice("男女"), r.choice("ABC")) for _ in range(40)]
    path.write_text("y,x,性別,組\n" + "".join(",".join(map(str, row)) + "\n" for row in rows), encoding="utf-8")
    assert cli.main(["重回帰", str(path), "y", "x", "性別", "組"]) == 0
    out = capsys.readouterr().out
    assert all(f"  {n}: " in out for n in ("切片", "x", *(f"{name}={kind}" for name, own in (("性別", [x[2] for x in rows]), ("組", [x[3] for x in rows])) for kind in set(own) - {statistics.mode(sorted(own))}))) and "自由度 4、35" in out
    # 列が1つのときは、回帰・相関と同じ
    assert cli.main(["重回帰", str(path), "y", "x"]) == 0
    many = capsys.readouterr().out
    assert cli.main(["回帰", str(path), "x", "y"]) == 0
    one = capsys.readouterr().out
    slope, p = re.search(r"傾き: (.*)", one)[1], re.search(r"両側）: (.*)", one)[1]
    assert f"  x: {slope}（" in many and f"p値 {p}）" in many
    # 重なった列は断る
    path.write_text("y,a,b\n1,2,4\n3,3,6\n2,5,10\n9,1,2\n", encoding="utf-8")
    assert cli.main(["重回帰", str(path), "y", "a", "b"]) == 1 and "重なっていて" in capsys.readouterr().err


def test_products_and_standard_coefficients(lib, tmp_path, capsys):
    path = tmp_path / "a.csv"
    r = random.Random(6)
    rows = [(r.randint(0, 20), r.randint(0, 9), r.choice("男女")) for _ in range(60)]
    data = [(3 + 2 * x - z + Fraction(x * z, 2) + 4 * (s == "男"), x, z, s) for x, z, s in rows]                 # ぴったり合う式
    path.write_text("y,x,z,性別\n" + "".join(f"{float(y)},{x},{z},{s}\n" for y, x, z, s in data), encoding="utf-8")
    assert cli.main(["重回帰", str(path), "y", "x*z", "性別"]) == 0
    out = capsys.readouterr().out
    mean = [Fraction(sum(c), 60) for c in ([x for x, _, _ in rows], [z for _, z, _ in rows])]
    base = statistics.mode([s for _, _, s in sorted(rows, key=lambda x: x[2])])
    other = "男" if base == "女" else "女"
    assert f"  x: {cli.show(2 + mean[1] / 2)}\n" in out and f"  z: {cli.show(-1 + mean[0] / 2)}\n" in out and "  x×z: 0.5\n" in out and f"  性別={other}: {4 if other == '男' else -4}\n" in out
    assert cli.main(["重回帰", str(path), "y", "x*z*性別"]) == 1
    assert cli.main(["重回帰", str(path), "y", "x*y"]) == 1 and cli.main(["重回帰", str(path), "y", "x", "x*x"]) == 0
    assert "  x×x: " in capsys.readouterr().out
    capsys.readouterr()
    # 列が1つなら、標準化した係数は相関係数と同じ
    xs, ys = [Fraction(x) for x, _, _ in rows], [y for y, *_ in data]
    found = multi.fit(lib, ["x"], [xs], ys)
    assert found.standard("x")[0] == lib.call("jonela", xs, ys)[1] and found.inflation("x") == 1
    # NIST のデータの VIF を、定義（ほかの列で予測したときの 1 ÷ (1 - R²)）と比べる
    _, *columns = zip(*[[Fraction(x) for x in row.split()] for row in LONGLEY.splitlines()])
    whole = multi.fit(lib, list("abcdef"), [list(c) for c in columns], [Fraction(row.split()[0]) for row in LONGLEY.splitlines()])
    rest = multi.fit(lib, list("bcdef"), [list(c) for c in columns[1:]], list(columns[0]))
    assert whole.inflation("a") == rest.whole / rest.inside


def test_a_scale_is_scored_and_written(lib, tmp_path, capsys):
    path, new = tmp_path / "a.csv", tmp_path / "b.csv"
    r = random.Random(3)
    rows = []
    for _ in range(40):
        mood = r.gauss(3, 1)
        rows.append([min(5, max(1, round(way * (mood - 3) + 3 + r.gauss(0, 0.8)))) for way in (1, 1, -1, 1)])
    path.write_text("番号,Q1,Q2,Q3,Q4\n" + "".join(f"{k},{','.join(map(str, row))}\n" for k, row in enumerate(rows)) + "40,3,,2,4\n", encoding="utf-8")
    assert cli.main(["尺度", str(path), "得点", "Q1〜Q4", "--逆転", "Q3", "--段階", "1", "5", "--出力", str(new)]) == 0
    out = capsys.readouterr().out
    turned = [[a, b, 6 - c, d] for a, b, c, d in rows]
    columns = list(zip(*turned))

    def alpha(items):
        n = len(items)
        return n / (n - 1) * (1 - sum(map(statistics.variance, items)) / statistics.variance(list(map(sum, zip(*items)))))
    assert abs(float(re.search(r"アルファ: 約 (\S+)", out)[1]) - alpha(columns)) < 1e-6
    for k, name in enumerate(["Q1", "Q2", "Q3（逆転）", "Q4"]):
        one, two = re.search(rf"    {re.escape(name)}: 相関 約 (\S+)、除くと 約 (\S+)", out).groups()
        others = [c for j, c in enumerate(columns) if j != k]
        assert abs(float(one) - statistics.correlation(columns[k], list(map(sum, zip(*others))))) < 1e-6 and abs(float(two) - alpha(others)) < 1e-6
    assert "マイナス" not in out and "1行は、得点を空にした" in out
    lines = new.read_text(encoding="utf-8-sig").splitlines()
    assert lines[0] == "番号,Q1,Q2,Q3,Q4,得点" and lines[-1] == "40,3,,2,4," and len(lines) == 42
    assert [float(x.split(",")[-1]) for x in lines[1:-1]] == [sum(x) / 4 for x in turned]
    before = new.read_bytes()
    assert cli.main(["尺度", str(path), "得点", "Q1〜Q4", "--出力", str(new)]) == 1                                         # 上書きしない
    captured = capsys.readouterr()
    assert new.read_bytes() == before and "もうある" in captured.err and "Q3 は、ほかの問いとの相関がマイナス" in captured.out
    for bad in (["Q1〜Q4"], ["得点", "Q4〜Q1"], ["得点", "Q1", "Q9"], ["Q1", "Q2", "Q3"], ["得点", "Q1", "Q2", "--逆転", "Q3"], ["得点", "Q1", "Q2", "--段階", "2", "4"]):
        assert cli.main(["尺度", str(path), *bad]) in (1, 2)
    assert cli.main(["信頼性", str(path), "Q1", "Q2", "--段階", "1", "5"]) == 2
    assert cli.main(["信頼性", str(path), "Q1〜Q4"]) == 0 and "Q1、Q2、Q3、Q4（4問、40人）" in capsys.readouterr().out


def test_results_in_the_form_for_papers(lib, tmp_path, capsys):
    assert [cli.digits(Fraction(x), *how) for x, how in (("-1.8608", ()), ("0.005", ()), ("-0.004", ()), ("0.9996", (3, True)), ("0.0159", (3, True)), ("12.345", (1,)))] == ["−1.86", "0.01", "0.00", "1.000", ".016", "12.3"]
    for low, high, text in (("0.0004", "0.0005", "p < .001"), ("0.0791", "0.0801", "p = .079–.080"), ("0.0159", "0.0159", "p = .016"), ("1", "1", "p > .999")):
        cli.paper(["t(9) = 2.10"], Fraction(low), Fraction(high))
        assert f"論文に書く形: t(9) = 2.10, {text}（" in capsys.readouterr().out
    path = tmp_path / "plant.csv"
    path.write_text("weight,group\n" + "".join(f"{x},{g}\n" for g, xs in PLANTS.items() for x in xs.split()), encoding="utf-8")
    assert cli.main(["分散分析", str(path), "weight", "group"]) == 0
    out = capsys.readouterr().out
    assert "F(2, 27) = 4.85, η² = .26, p = .016（" in out
    # あとの比較: 1組ずつの t 検定の p値（上と下）を、別に書いたホルムの方法で直したものと比べる
    sets = {g: [Fraction(x) for x in xs.split()] for g, xs in PLANTS.items()}
    chances = {}
    for a, b in combinations(sets, 2):
        _, square, down, _ = normal.groups(lib, sets[a], sets[b])
        chances[a, b] = normal.tail(lib, 1, down, square)
    for side in (0, 1):
        most = Fraction(0)
        for k, pair in enumerate(sorted(chances, key=lambda c: chances[c][side])):
            most = max(most, min(Fraction(1), (3 - k) * chances[pair][side]))
            shown = re.search(rf"{pair[0]} と {pair[1]}: .*直した p値 約 ([0-9.]+) から 約 ([0-9.]+) の間（", out)[side + 1]
            assert abs(float(shown) - float(most)) < 2e-6
    path.write_text("y,g\n1,a\n2,a\n4,b\n5,b\n3,c\n", encoding="utf-8")
    assert cli.main(["分散分析", str(path), "y", "g"]) == 0 and "足りないので、出さない" in capsys.readouterr().out


TEETH = {("VC", "a"): "4.2 11.5 7.3 5.8 6.4 10 11.2 11.2 5.2 7", ("VC", "b"): "16.5 16.5 15.2 17.3 22.5 17.3 13.6 14.5 18.8 15.5", ("VC", "c"): "23.6 18.5 33.9 25.5 26.4 32.5 26.7 21.5 23.3 29.5",
         ("OJ", "a"): "15.2 21.5 17.6 9.7 14.5 10 8.2 9.4 16.5 9.7", ("OJ", "b"): "19.7 23.3 23.6 26.4 20 25.2 25.8 21.2 14.5 27.3", ("OJ", "c"): "25.5 26.4 22.4 24.5 24.8 30.9 26.4 27.3 29.4 23"}


def test_two_factors(lib, tmp_path, capsys):
    """R に付いているデータ（ToothGrowth）と、公表されている結果（出典は stats/README.md）。"""
    path = tmp_path / "teeth.csv"
    rows = [(x, a, b) for (a, b), xs in TEETH.items() for x in xs.split()]

    def run(rows):
        path.write_text("len,supp,dose\n" + "".join(f"{x},{a},{b}\n" for x, a, b in rows), encoding="utf-8")
        code = cli.main(["分散分析", str(path), "len", "supp", "dose"])
        out = capsys.readouterr()
        return code, out.out + out.err
    code, out = run(rows)
    assert code == 0 and "F(1, 54) = 15.57, ηp² = .22, p < .001" in out and "F(2, 54) = 92.00" in out and "F(2, 54) = 4.11, ηp² = .13, p = .022" in out and "タイプ II" not in out
    # 数がそろっていないとき: ずれの2乗の合計を、列ごとの効果を交互に直していく方法（べつの計算）で出して比べる
    rows = [r for k, r in enumerate(rows) if k % 7 and k > 3]
    ys, cells = [float(x) for x, _, _ in rows], [(a, b) for _, a, b in rows]

    def left(parts):
        rest = list(ys)
        for _ in range(200):
            for part in parts:
                for kind in set(map(part, cells)):
                    here = [k for k, c in enumerate(cells) if part(c) == kind]
                    middle = statistics.fmean(rest[k] for k in here)
                    for k in here:
                        rest[k] -= middle
        return sum(x * x for x in rest)
    one, two = (lambda c: c[0]), (lambda c: c[1])
    whole, added = left([lambda c: c]), left([one, two])
    free = len(ys) - 6
    code, out = run(rows)
    found = [float(x) for x in re.findall(r"F = 約 ([0-9.]+)（", out)]
    want = [(left([two]) - added) / (whole / free), (left([one]) - added) / 2 / (whole / free), (added - whole) / 2 / (whole / free)]
    assert code == 0 and "タイプ II" in out and all(abs(x - y) < 1e-5 for x, y in zip(found, want, strict=True))
    code, out = run([r for r in rows if r[1:] != ("OJ", "c")])
    assert code == 1 and "OJ・c" in out


def test_repeated_conditions(lib, tmp_path, capsys):
    """Stat Trek の例題と、公表されている結果（出典は stats/README.md）。"""
    path = tmp_path / "a.csv"
    path.write_text("S,T1,T2,T3\n1,87,85,87\n2,84,84,85\n3,83,84,84\n4,82,82,83\n5,81,82,83\n6,80,80,82\n", encoding="utf-8")
    assert cli.main(["対応分散分析", str(path), "T1", "T2", "T3"]) == 0
    out = capsys.readouterr().out
    assert "F(2, 10) = 7.00, ηp² = .58, p = .013" in out and "自由度 1、5" in out
    # 条件が2つなら、F は、対応のある t の2乗で、p値も同じ
    assert cli.main(["対応分散分析", str(path), "T1", "T3"]) == 0 and cli.main(["対応t検定", str(path), "T1", "T3"]) == 0
    out = capsys.readouterr().out
    f, t = float(re.search(r"F の値: 約 ([0-9.]+)", out)[1]), float(re.search(r"t の値: 約 ([0-9.]+)", out)[1])
    assert abs(f - t * t) < 1e-4 and len(set(re.findall(r"p値(?:（両側）)?: (.*)", out))) == 1
    assert cli.main(["聞く", str(path), "T1とT2とT3に差がある？"]) == 0 and "F(2, 10) = 7.00" in capsys.readouterr().out
    path.write_text("a,b,c\n1,2,3\n2,3,4\n", encoding="utf-8")
    assert cli.main(["対応分散分析", str(path), "a", "b", "c"]) == 1


def test_table_of_correlations(lib, tmp_path, capsys):
    path, new = tmp_path / "a.csv", tmp_path / "b.csv"
    r = random.Random(8)
    rows = [(x := r.gauss(0, 1), x + r.gauss(0, 1), -x + r.gauss(0, 3)) for _ in range(50)]
    path.write_text("ア,イ,ウ\n" + "".join(f"{x:.3f},{y:.3f},{z:.3f}\n" for x, y, z in rows), encoding="utf-8")
    assert cli.main(["相関表", str(path), "ア〜ウ", "--出力", str(new)]) == 0
    out = capsys.readouterr().out
    table = list(csv.reader(new.open(encoding="utf-8-sig")))
    columns = [[float(f"{v:.3f}") for v in c] for c in zip(*rows)]
    assert [row[0] for row in table] == ["", "1. ア", "2. イ", "3. ウ"] and "50行" in out and "3組" in out
    for i, row in enumerate(table[1:]):
        assert [row[1], row[2]] == [f"{f(columns[i]):.2f}".replace("-", "−") if round(f(columns[i]), 2) else "0.00" for f in (statistics.fmean, statistics.stdev)]
        for j in range(i):
            c = statistics.correlation(columns[i], columns[j])
            t2 = c * c * 48 / (1 - c * c)
            stars = "**" if t2 > 2.6822 ** 2 else "*" if t2 > 2.0106 ** 2 else ""                                    # 自由度 48 の t の表の値
            assert row[3 + j] == f"{c:.2f}".replace("0.", ".").replace("-", "−") + stars
    assert cli.main(["相関表", str(path), "ア〜ウ", "--出力", str(new)]) == 1
    capsys.readouterr()
    assert cli.main(["聞く", str(path), "アとイとウの相関は？"]) == 0 and "相関表（50行）" in capsys.readouterr().out


def test_regression_by_steps(lib, tmp_path, capsys):
    path = tmp_path / "a.csv"
    r = random.Random(12)
    rows = [(r.gauss(0, 1), r.gauss(0, 1), r.choice("甲乙")) for _ in range(40)]
    path.write_text("y,a,b,c\n" + "".join(f"{a + b * a + r.gauss(0, 1):.2f},{a:.2f},{b:.2f},{c}\n" for a, b, c in rows), encoding="utf-8")
    assert cli.main(["階層的重回帰", str(path), "y", "a", "c", "+", "b", "+", "a*b"]) == 0
    out = capsys.readouterr().out
    shares = [float(x) for x in re.findall(r"R² 約 ([0-9.]+)、増えた分", out)]
    gains = [float(x) for x in re.findall(r"ΔR² 約 ([0-9.]+)、F", out)]
    strengths = [float(x) for x in re.findall(r"F = 約 ([0-9.]+)（自由度", out)]
    assert len(shares) == 3 and all(abs(g - (s - b)) < 2e-6 for g, s, b in zip(gains, shares, [0, *shares]))
    free = [(2, 37), (1, 36), (1, 35)]
    assert all(abs(f - g / up / ((1 - s) / down)) < 1e-3 for f, g, s, (up, down) in zip(strengths, gains, shares, free)) and all(f"（自由度 {up}、{down}）" in out for up, down in free)
    # 1列だけを足した最後の段の p値は、その列の係数の p値と同じ。最後の R² は、まとめて入れたときと同じ
    last = re.search(r"3段目.*p値 (.*)", out)[1]
    assert f"p値 {last}）" in re.search(r"  a×b: (.*)", out)[0] and f"決定係数 R²: 約 {shares[2]:.6f}".rstrip("0") in out
    for bad in (["a"], ["a", "+"], ["a", "+", "a"], ["a", "+", "無い"], ["a", "+", "y"]):
        assert cli.main(["階層的重回帰", str(path), "y", *bad]) == 1


def test_groups_split_by_a_condition(lib, tmp_path, capsys):
    path = tmp_path / "a.csv"
    r = random.Random(4)
    rows = [(r.randint(1, 30), r.randint(20, 60)) for _ in range(30)]
    path.write_text("年数,点,組\n" + "".join(f"{a},{b},{'長' if a >= 10 else '短'}\n" for a, b in rows), encoding="utf-8")
    assert cli.main(["聞く", str(path), "t検定で、年数が10年以上の人は、10年未満の人より点が高い？"]) == 0
    asked = capsys.readouterr().out
    assert cli.main(["t検定", str(path), "点", "組"]) == 0
    given = capsys.readouterr().out
    pick = lambda text: [re.search(rf"  {k}[^:]*: (.*)", text)[1].replace("-", "") for k in ("t の値", "p値", "効果量 d")]      # noqa: E731
    assert pick(asked) == pick(given)
    assert cli.main(["聞く", str(path), "年数が10年以上の人は、20年未満の人より点が高い？"]) == 1 and "両方の条件" in capsys.readouterr().out


def test_a_wrong_answer_does_not_pass_the_check(lib):
    rows, ys = [[Fraction(1), Fraction(x)] for x in range(5)], [Fraction(y) for y in (1, 3, 2, 5, 4)]
    fine, *_ = lib.call("sulola_epule", rows, ys, [Fraction(7, 5), Fraction(4, 5)])
    wrong, *_ = lib.call("sulola_epule", rows, ys, [Fraction(7, 5), Fraction(81, 100)])
    assert fine and not wrong
    assert lib.call("seke_epule", rows, [[Fraction(3, 5), Fraction(-1, 5)], [Fraction(-1, 5), Fraction(1, 10)]]) == [True]
    assert lib.call("seke_epule", rows, [[Fraction(3, 5), Fraction(-1, 5)], [Fraction(-1, 5), Fraction(1, 9)]]) == [False]


def test_published_exact_p_values(lib):
    """ほかの人が R で出して公表した、正確な p値と合うか（Hothorn, 2001 の例と、Geyer の授業ページの例3.1）。"""
    treat, control = [94, 108, 110, 90], [80, 94, 85, 90, 90, 90, 108, 94, 78, 105, 88]
    ranks = list(lib.call("jewuna_semuna", [Fraction(x) for x in treat + control])[0])
    assert f"{float(cli.shuffle(lib, ranks[:4], ranks[4:])[0]):.4f}" == "0.0989"
    before = "1.83 0.50 1.62 2.48 1.68 1.88 1.55 3.06 1.30".split()
    after = "0.878 0.647 0.598 2.05 1.06 1.29 1.06 3.14 1.29".split()
    change = [Fraction(b) - Fraction(a) for a, b in zip(before, after)]
    ranks, = lib.call("jewuna_semuna", [abs(d) for d in change])
    whole, step, _ = cli.aligned([Fraction(0), *ranks])
    p = lib.call("wewuma_lasi_ekuka", [r if d > 0 else -r for r, d in zip(ranks, change)], whole[1:], step)[0]
    assert f"{float(p / 2):.5f}" == "0.01953"                         # 公表は片側。同じ値がないので、両側のちょうど半分


def test_a_wrong_alignment_is_refused(lib):
    """整数へのそろえ方が、もとの値と合わなければ、動かさない。"""
    one, two = [Fraction(1), Fraction(2)], [Fraction(3)]
    with pytest.raises(call.NotAllowed, match="前提条件"):
        lib.call("wewuma_konimo", one, two, [0, 1, 3], Fraction(1), Fraction(1))


def test_a_tiny_p_value_is_not_shown_as_zero(capsys):
    cli.chance("p値", Fraction(1, 10 ** 9))
    assert "0.000001 より小さい（約 1e-09）" in capsys.readouterr().out


@pytest.mark.parametrize("seed", range(4))
def test_effect_size_agrees_with_the_textbook_formula(lib, seed):
    xs, ys = lists(seed), lists(seed + 100)
    d, square, gap, pooled = lib.call("ejewa", xs, ys)
    assert gap == statistics.mean(xs) - statistics.mean(ys)
    assert pooled == ((len(xs) - 1) * statistics.variance(xs) + (len(ys) - 1) * statistics.variance(ys)) / (len(xs) + len(ys) - 2)
    assert abs(float(d) - float(gap) / float(pooled) ** 0.5) < 2e-6 and square == gap ** 2 / pooled


def test_reliability_agrees_with_the_textbook_formula(lib):
    r = random.Random(1)
    items = [[Fraction(r.randint(1, 5)) for _ in range(8)] for _ in range(4)]
    totals = [sum(x) for x in zip(*items)]
    alpha = Fraction(4, 3) * (1 - sum(map(statistics.variance, items)) / statistics.variance(totals))
    assert lib.call("lejoa", items) == [alpha, tuple(totals)]


def test_example_agrees_with_r(lib):
    """docs/review/stats_r_values.md（R 4.5.3、Antigravity が Mac で計算）の値と合うか。分数は12桁まで、平方根が入るものは 0.000001 まで。"""
    data, _ = cli.columns(EXAMPLE, ["前", "後", "問1", "問2", "問3", "問4"])
    exact = Fraction(1, 10 ** 12)
    for xs, (mean, variance, deviation, middle, low, high) in zip(data, [
            ("55.75", "75.113636363636", "8.666812353088", "56", 43, 70), ("59.833333333333", "71.424242424242", "8.451286436055", "58.5", 47, 78),
            ("3", "1.272727272727", "1.128152149636", "3", 1, 5), ("3.25", "0.931818181818", "0.965307299163", "3", 2, 5),
            ("3.25", "1.477272727273", "1.215431087011", "3", 1, 5), ("3.25", "1.659090909091", "1.288057028664", "3.5", 1, 5)]):
        sd, var, average = lib.call("nejea", xs)
        assert abs(average - Fraction(mean)) <= exact and abs(var - Fraction(variance)) <= exact and abs(sd - Fraction(deviation)) <= MICRO
        median, ordered = lib.call("newia", xs)
        assert (median, ordered[0], ordered[-1]) == (Fraction(middle), low, high)
    before, after = data[:2]
    assert abs(lib.call("mopama", before, after)[0] - Fraction("64.318181818182")) <= exact
    assert abs(lib.call("jonela", before, after)[0] - Fraction("0.878115299635")) <= MICRO
    slope, intercept = lib.call("sulola", before, after)
    assert abs(slope - Fraction("0.856278366112")) <= exact and abs(intercept - Fraction("12.095814422592")) <= exact


def test_data_outside_the_contract_is_refused(lib):
    """証明は、前提条件が成り立つときの約束。合わないデータでは動かさない。"""
    for name, args in [("amosa", [[]]), ("jatoa", [[Fraction(1)]]), ("sulola", [[Fraction(1)] * 3, [Fraction(1), Fraction(2), Fraction(3)]]),
                       ("mopama", [[Fraction(1)] * 3, [Fraction(1)] * 2]), ("lusa", [Fraction(-1)])]:
        with pytest.raises(call.NotAllowed, match="前提条件"):
            lib.call(name, *args)


@pytest.mark.parametrize("args, words", [
    (["記述", "前"], ["平均: 55.75", "標準偏差: 約 8.666812", "中央値: 56"]),
    (["度数", "問1"], ["2: 3個（25%）"]),
    (["相関", "前", "後"], ["共分散（個数 - 1 で割る）: 約 64.318182", "相関係数 r: 約 0.878115"]),
    (["回帰", "前", "後"], ["傾き: 約 0.856278", "切片: 約 12.095814"]),
    (["前後", "前", "後"], ["増えた: 8組", "減った: 3組", "証明していない"]),
    (["群", "後", "組"], ["効果量 d（差 ÷ 2組を合わせた標準偏差）: 約 0.6", "924 通りの分け方のうち 256 通り", "証明していない"]),
    (["信頼性", "問1", "問2", "問3", "問4"], ["約 0.938209"]),
])
def test_command_line(lib, capsys, args, words):
    assert cli.main([args[0], str(EXAMPLE), *args[1:]]) == 0
    out = capsys.readouterr().out
    for w in words:
        assert w in out


def test_reading_a_file(tmp_path, capsys):
    path = tmp_path / "a.csv"
    path.write_text("x,y\n0.1,1\n,2\n0.2,3\n", encoding="utf-8")
    assert cli.columns(path, ["x", "y"]) == ([[Fraction(1, 10), Fraction(1, 5)], [1, 3]], 1)
    path.write_text("x\nabc\n", encoding="utf-8")
    assert cli.main(["記述", str(path), "x"]) == 1 and "2行目に、数として読めない値がある" in capsys.readouterr().err
    assert cli.main(["記述", str(path), "z"]) == 1 and "列「z」がない" in capsys.readouterr().err
    assert cli.main(["相関", str(path), "x"]) == 2
    assert cli.main(["記述", str(tmp_path / "ない.csv"), "x"]) == 2


def test_rounding_is_said():
    assert [cli.show(x) for x in (Fraction(1, 2), Fraction(1, 3), Fraction(100), Fraction(-2, 3), 7)] == ["0.5", "約 0.333333", "100", "約 -0.666667", "7"]


def test_the_provisional_words_do_not_mean_something_else_in_the_dictionary():
    """仮の語が、辞書に別の意味で入っていないこと。登録したら、表から外す。"""
    text = (Path(call.HERE) / "README.md").read_text(encoding="utf-8")
    words = re.findall(r"^\| `(\w+)` \|", text[text.index("| 仮の語 |"):], re.M)
    with open(Path(call.HERE).parents[1] / "dictionary" / "final.csv", encoding="utf-8", newline="") as f:
        known = {r["regenerated"]: r["meaning_ja"] for r in csv.DictReader(f)}
    assert len(words) == 12 and not {w: known[w] for w in words if w in known}
