"""式の値を Python で計算する（Dafny を使わない）。契約の点検で、具体的な例を探すのに使う。"""

import operator

from .. import syntax as s

OPS = {"+": operator.add, "-": operator.sub, "*": operator.mul, "<": operator.lt, "<=": operator.le,
       ">": operator.gt, ">=": operator.ge, "==": operator.eq, "!=": operator.ne}


class Undefined(Exception):
    """値が決まらない（0 で割る、関数の前提条件を守らない、深すぎる）。"""


class Budget(Exception):
    """計算の量の上限に達した。"""


class Evaluator:
    def __init__(self, program, budget=300_000):
        self.functions = {f.name: f for f in program.items if isinstance(f, s.Function)}
        self.budget = budget

    def value(self, e, env, depth=0):
        self.budget -= 1
        if self.budget < 0:
            raise Budget
        if isinstance(e, s.Num):
            return int(e.value)
        if isinstance(e, s.Bool):
            return e.value
        if isinstance(e, s.Name):
            return env[e.name]
        if isinstance(e, s.Unary):
            v = self.value(e.operand, env, depth)
            return -v if e.op == "-" else not v
        if isinstance(e, s.IfExpr):
            return self.value(e.then if self.value(e.cond, env, depth) else e.other, env, depth)
        if isinstance(e, s.Compare):
            v = [self.value(x, env, depth) for x in e.operands]
            return all(OPS[op](a, b) for (op, _), a, b in zip(e.ops, v, v[1:]))
        if isinstance(e, s.Call):
            f = self.functions[e.name]
            inner = {p.name: self.value(a, env, depth) for p, a in zip(f.params, e.args)}
            if depth > 60 or not all(self.value(c.expr, inner, depth + 1) for c in f.clauses if c.kind == "requires"):
                raise Undefined
            return self.value(f.body, inner, depth + 1)
        a = self.value(e.left, env, depth)
        if e.op in ("&&", "||", "==>"):
            if (e.op == "&&" and not a) or (e.op == "||" and a) or (e.op == "==>" and not a):
                return e.op != "&&"
            return self.value(e.right, env, depth)
        b = self.value(e.right, env, depth)
        if e.op in "/%":
            if b == 0:
                raise Undefined
            rest = a % abs(b)
            return rest if e.op == "%" else (a - rest) // b
        return OPS[e.op](a, b)

    def holds(self, conditions, env):
        """条件がすべて成り立つか。値が決まらないときは False。"""
        try:
            return all(self.value(c, env) for c in conditions)
        except Undefined:
            return False
