"""構文木。どの節も、Logi のソースの位置（pos）を持つ。"""

from dataclasses import dataclass, field

from .errors import Pos


@dataclass
class Num:
    value: str
    pos: Pos


@dataclass
class Bool:
    value: bool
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
class Param:
    name: str
    type: str         # "int" か "bool"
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
    targets: list     # [Name]
    values: list
    pos: Pos


@dataclass
class CallStmt:
    call: Call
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
class Method:
    name: str
    params: list
    results: list
    clauses: list
    body: list
    pos: Pos
    end: Pos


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
