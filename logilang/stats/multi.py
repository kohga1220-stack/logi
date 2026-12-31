"""重回帰。係数は、Python の分数でふつうに解き、答えが正しいことを、証明ずみの手順で確かめてから使う。

- 係数: sulola_epule が、正規方程式に合うかを1つずつ確かめる。合えば、これよりずれの小さい係数がないことを、sulola_epule_mosi で証明してある。
- 標準誤差に使う逆行列: seke_epule が、掛けると本当に単位行列になるかを確かめる。
解き方のほうにまちがいがあれば、確かめで落ちるので、答えは出ない。
"""

from dataclasses import dataclass
from fractions import Fraction

from .call import NotAllowed


@dataclass(frozen=True)
class Fit:
    names: list            # はじめは「切片」
    slopes: list
    errors: list           # 標準誤差の2乗。人数が足りなければ空
    inside: Fraction       # ずれの2乗の合計
    whole: Fraction        # y のずれの2乗の合計（平均から）
    free: int              # 人数 - 係数の数
    inverse: list          # 逆行列の、対角の値
    own: list              # 予測に使う列の、平均からのずれの2乗の合計

    def standard(self, name):
        """標準化した係数（どの列も、ばらつきを1にそろえたときの係数）の、2乗と、もとの係数。"""
        k = self.names.index(name)
        return self.slopes[k] ** 2 * self.own[k] / self.whole, self.slopes[k]

    def inflation(self, name):
        """分散拡大係数（VIF）。ほかの列と似ているほど大きい。似ていなければ1。"""
        k = self.names.index(name)
        return self.inverse[k] * self.own[k]


def spread(name, values):
    """文字の列を、0 と 1 の列に分ける。いちばん多い値を、基準にする（少ない値を基準にすると、どの係数の範囲も広くなるため）。"""
    kinds = sorted(set(values))
    base = max(kinds, key=values.count)
    return base, [(f"{name}={k}", [Fraction(v == k) for v in values]) for k in kinds if k != base]


def solve(table, right):
    """掃き出し法。right は、右辺の列の一覧。解けなければ None。"""
    size = len(table)
    rows = [list(a) + [r[i] for r in right] for i, a in enumerate(table)]
    for k in range(size):
        pivot = next((i for i in range(k, size) if rows[i][k]), None)
        if pivot is None:
            return None
        rows[k], rows[pivot] = rows[pivot], rows[k]
        rows[k] = [x / rows[k][k] for x in rows[k]]
        for i in range(size):
            if i != k and rows[i][k]:
                by = rows[i][k]
                rows[i] = [x - by * y for x, y in zip(rows[i], rows[k])]
    return [[rows[i][size + j] for i in range(size)] for j in range(len(right))]


def fit(lib, names, columns, ys, only_gaps=False):
    """names と columns は、予測に使う列。only_gaps は、ずれの2乗の合計だけが要るとき（標準誤差に使う逆行列を出さないので速い）。"""
    count, size = len(ys), len(columns) + 1
    if count < size:
        raise NotAllowed(f"行が足りない（{count}行。係数が{size}個なので、{size}行以上が要る）")
    if len(set(ys)) < 2:
        raise NotAllowed("予測したい列に、ばらつきがない")
    full = [[Fraction(1)] * count, *columns]
    rows = [list(r) for r in zip(*full)]
    products = [[sum(a * b for a, b in zip(x, y)) for y in full] for x in full]
    unit = [[Fraction(i == j) for i in range(size)] for j in range(size)]
    answers = solve(products, [[sum(a * b for a, b in zip(x, ys)) for x in full], *([] if only_gaps else unit)])
    if answers is None:
        raise NotAllowed("予測に使う列が重なっていて、係数が1つに決まらない（ほかの列から計算できてしまう列を、1つ外す）")
    slopes, *inverse = answers
    fine, inside, _ = lib.call("sulola_epule", rows, ys, slopes)
    if not fine or not only_gaps and lib.call("seke_epule", rows, inverse) != [True]:
        raise RuntimeError("重回帰の答えが、確かめに通らなかった")
    spread_y, _ = lib.call("jatoa", ys)
    free = count - size
    if only_gaps:
        return Fit(["切片", *names], slopes, [], inside, spread_y * (count - 1), free, [], [])
    errors = [inside / free * inverse[j][j] for j in range(size)] if free else []
    return Fit(["切片", *names], slopes, errors, inside, spread_y * (count - 1), free, [inverse[j][j] for j in range(size)], [products[j][j] - products[0][j] ** 2 / count for j in range(size)])
