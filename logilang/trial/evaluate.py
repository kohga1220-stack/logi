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


class Violation(Exception):
    """動かしてみたら、成り立たない条件があった。"""

    def __init__(self, kind, pos, env):
        super().__init__(f"{pos.line}行目の {kind} が成り立たない: {env}")
        self.kind, self.pos, self.env = kind, pos, env


class Runner(Evaluator):
    """手順を、条件を1つずつ確かめながら動かす。Dafny の証明とは別の道で、印が正しいかを確かめるのに使う。"""

    def __init__(self, program, budget=300_000):
        super().__init__(program, budget)
        self.methods = {m.name: m for m in program.items if isinstance(m, s.Method)}

    def demand(self, clauses, kind, env):
        for c in clauses:
            if c.kind == kind and not self.value(c.expr, env):
                raise Violation(kind, c.pos, dict(env))

    def call(self, name, args):
        """結果の値の一覧。前提条件を守らない呼び出しも Violation。"""
        m = self.methods[name]
        env = dict(zip([p.name for p in m.params], args))
        self.demand(m.clauses, "requires", env)
        env.update({r.name: None for r in m.results})
        self.block(m.body, env)
        self.demand(m.clauses, "ensures", env)
        return [env[r.name] for r in m.results]

    def right(self, values, env):
        if len(values) == 1 and isinstance(values[0], s.Call) and values[0].name in self.methods:
            return self.call(values[0].name, [self.value(a, env) for a in values[0].args])
        return [self.value(v, env) for v in values]

    def block(self, body, env):
        """途中で letulo に当たったら True。"""
        for st in body:
            if isinstance(st, s.Var):
                env.update(zip([n for n, _, _ in st.params], self.right(st.values, env)))
            elif isinstance(st, s.Assign):
                env.update(zip([t.name for t in st.targets], self.right(st.values, env)))
            elif isinstance(st, s.CallStmt):
                self.right([st.call], env)
            elif isinstance(st, s.If):
                if self.block(st.then if self.value(st.cond, env) else st.other or [], env):
                    return True
            elif isinstance(st, s.While):
                while True:
                    self.demand(st.clauses, "invariant", env)
                    if not self.value(st.cond, env):
                        break
                    if self.block(st.body, env):
                        return True
            elif isinstance(st, s.Assert):
                if not self.value(st.expr, env):
                    raise Violation("assert", st.pos, dict(env))
            elif isinstance(st, s.Return):
                return True
        return False
