"""構文木。どの節も、Logi のソースの位置（pos）を持つ。"""

from dataclasses import dataclass, field

from .errors import Pos


@dataclass
class Form:
    """自分で作る型の、1つの形。kono(lase: numa, leta: lisuta)"""
    name: str
    params: list
    pos: Pos


@dataclass
class Data:
    """自分で作る型。sola lisuta<ta> = pusa | kono(lase: ta, leta: lisuta<ta>);"""
    name: str
    generic: list         # どの型でもよいところの名前
    forms: list           # [Form]
    pos: Pos


@dataclass
class Num:
    value: str
    pos: Pos


@dataclass
class Bool:
    value: bool
    pos: Pos


@dataclass
class Real:
    """小数点のある数（分数として、正確に計算する）。"""
    value: str
    pos: Pos


@dataclass
class Char:
    """1つの文字。'a'"""
    value: str
    pos: Pos


@dataclass
class Text:
    """文字の列。"abc" は ['a', 'b', 'c'] と同じ配列。"""
    value: str
    pos: Pos


@dataclass
class Convert:
    """型を変える。numa('a') = 97、salaka(97) = 'a'、wusaka(3) = 3.0、numa(3.7) = 3（それを超えない、いちばん大きい整数）。"""
    type: str
    value: object
    pos: Pos


@dataclass
class Name:
    name: str
    pos: Pos


@dataclass
class Call:
    name: str
    args: list
    pos: Pos


@dataclass
class Make:
    """自分で作った型の値。kono(1, pusa)"""
    form: str
    args: list
    pos: Pos


@dataclass
class Is:
    """値がその形か。sa.kono?"""
    value: object
    form: str
    pos: Pos


@dataclass
class Part:
    """値の中の、名前のついた部分。sa.lase。その名前のない形の値では、使えない。"""
    value: object
    name: str
    pos: Pos


@dataclass
class Unary:
    op: str
    operand: object
    pos: Pos


@dataclass
class Binary:
    op: str
    left: object
    right: object
    pos: Pos          # 演算子の位置


@dataclass
class Compare:
    """比較。0 <= i <= n のように続けて書ける。"""
    operands: list
    ops: list         # [(演算子, 位置)]
    pos: Pos


@dataclass
class IfExpr:
    cond: object
    then: object
    other: object
    pos: Pos


@dataclass
class Array:
    """配列をその場で書いたもの。[3, 1, 2]"""
    items: list
    pos: Pos


@dataclass
class Index:
    """a[i]。代入の左側にも置ける。"""
    array: object
    index: object
    pos: Pos


@dataclass
class Slice:
    """a[lo..hi]。lo から hi の1つ前まで。省いたほうは None。"""
    array: object
    low: object
    high: object
    pos: Pos


@dataclass
class Update:
    """a[i := v]。i 番目だけを v にした配列（a は変わらない）。"""
    array: object
    index: object
    value: object
    pos: Pos


@dataclass
class Length:
    array: object
    pos: Pos


@dataclass
class Contents:
    """配列の内容（順番を見ないで、何がいくつあるか）。比べることだけができる。"""
    array: object
    pos: Pos


@dataclass
class Range:
    """範囲の決まった変数。low <= name < high。"""
    name: str
    low: object
    high: object
    pos: Pos


@dataclass
class Quantifier:
    kind: str         # forall / exists
    ranges: list      # [Range]。あとの範囲では、前の変数を使える
    body: object
    pos: Pos


@dataclass
class Param:
    name: str
    type: str         # int / bool / char / real / seq<…>（中は、どの型でもよい）/ @名前<…>（自分で作った型）
    pos: Pos


@dataclass
class Clause:
    kind: str         # requires / ensures / invariant / decreases
    expr: object
    pos: Pos


@dataclass
class Var:
    params: list      # [(名前, 型か None, 位置)]
    values: list
    pos: Pos


@dataclass
class Assign:
    targets: list     # [Name か Index]
    values: list
    pos: Pos


@dataclass
class Any:
    """補題を呼ぶときの「_」。どの値でも、という意味。type は、書いてあるときの型。"""
    type: str | None
    pos: Pos


@dataclass
class CallStmt:
    call: Call        # 補題を呼ぶときは、引数に Any も書ける
    pos: Pos


@dataclass
class If:
    cond: object
    then: list
    other: list | None
    pos: Pos


@dataclass
class While:
    cond: object
    clauses: list
    body: list
    pos: Pos
    start: Pos = None     # 本体の「{」の位置
    end: Pos = None       # 本体の「}」の位置


@dataclass
class Assert:
    expr: object
    pos: Pos


class Assume(Assert):
    """確認する条件のうち、書き手が「仮定」の印をつけたもの。証明せずに使う。"""


@dataclass
class Probe:
    """「ここには来ない」を検証器に尋ねる場所（check.py が入れる）。targets は、ここに来ることを確かめたい条件の位置。"""
    targets: list
    pos: Pos


@dataclass
class Condition:
    """印の付く条件。claim は書き手が書いた印（なければ None）。"""
    kind: str                 # requires / ensures / invariant / assert
    expr: object
    pos: Pos                  # キーワードの位置
    item: str                 # どの手順・関数にあるか
    claim: str | None         # proven / assumed / unchecked
    claim_pos: Pos | None
    end: Pos                  # 印を差し込む場所（条件の最後の文字のすぐあと）
    text: str                 # 書かれた条件（印を除く）


@dataclass
class Print:
    values: list
    pos: Pos


@dataclass
class Return:
    pos: Pos


@dataclass
class Break:
    """いちばん内側のくり返しを、すぐに終える。"""
    pos: Pos


@dataclass
class Method:
    name: str
    params: list
    results: list
    clauses: list
    body: list
    pos: Pos
    end: Pos
    start: Pos = None     # 本体の「{」の位置


@dataclass
class Function:
    name: str
    params: list
    result: str
    clauses: list
    body: object
    pos: Pos


@dataclass
class Program:
    items: list = field(default_factory=list)
    conditions: list = field(default_factory=list)      # 書かれた順
    types: list = field(default_factory=list)           # [Data]
