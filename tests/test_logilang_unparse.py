"""構文木をソースに戻して読み直すと、同じ木になる。"""

import dataclasses

from logilang.errors import Pos
from logilang.parser import parse
from logilang.unparse import unparse

from logilang_random import Program

ENV = {"u_la": 2, "u_le": -3, "u_ka": True, "u_ke": False, "u_sa": (3, -1, 4)}


def expression(text):
    return parse(f"mutosa a() {{ jejo {text}; }}").conditions[0].expr


def shape(node):
    """位置を除いた形。"""
    if isinstance(node, Pos):
        return None
    if isinstance(node, (list, tuple)):
        return [shape(x) for x in node]
    if dataclasses.is_dataclass(node):
        return type(node).__name__, [shape(getattr(node, f.name)) for f in dataclasses.fields(node)]
    return node


def test_random_conditions_survive_a_round_trip():
    for seed in range(15):
        program = Program(seed)
        for _ in range(100):
            e = expression(program.boolean(ENV, 4)[0])
            assert shape(expression(unparse(e))) == shape(e), unparse(e)


def test_only_the_needed_parentheses_are_written():
    for text in ["la - (le - li) * lo", "(la ==> le) ==> li", "la && (le || li)", "(la[i := 2])[0] == |la[1..]|", "-(la + le) < 0 <= li",
                 "epule i: 0..|la| { la[i] == (ipu le { 1 } otepi { 2 }) }", "kojuja(la + [1]) == kojuja(le)"]:
        e = expression(text)
        assert shape(expression(unparse(e))) == shape(e), unparse(e)
    assert unparse(expression("((la) + (le)) * 2 == li && (lo)")) == "(la + le) * 2 == li && lo"
