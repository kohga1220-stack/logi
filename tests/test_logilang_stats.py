"""証明つきの統計の計算（logilang/stats）が、ほかの計算（Python の statistics と、総当たり）と合うか。データは、どれも作り物。"""

import csv
import random
import re
import shutil
import statistics
from fractions import Fraction
from itertools import combinations
from math import comb
from pathlib import Path

import pytest

from logilang.stats import __main__ as cli
from logilang.stats import call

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
