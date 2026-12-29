"""式の値を Python で計算する（Dafny を使わない）。契約の点検で、具体的な例を探すのに使う。"""

import operator
from collections import Counter
from fractions import Fraction

from . import kinds
from . import syntax as s

OPS = {"+": operator.add, "-": operator.sub, "*": operator.mul, "<": operator.lt, "<=": operator.le,
       ">": operator.gt, ">=": operator.ge, "==": operator.eq, "!=": operator.ne}


class Undefined(Exception):
    """値が決まらない（0 で割る、配列の外に出る、関数の前提条件を守らない、深すぎる）。"""

    def __init__(self, pos=None, reason=""):
        super().__init__(reason)
        self.pos, self.reason = pos, reason


class TooDeep(Undefined):
    """この道具の都合で、関数の呼び出しをたどりきれない。プログラムの誤りではない。"""


class Budget(Exception):
    """計算の量の上限に達した。"""


class Evaluator:
    def __init__(self, program, budget=300_000):
        self.functions = {f.name: f for f in program.items if isinstance(f, s.Function)}
        self.budget = budget
        if program.types and list(kinds.known.values()) != program.types:
            kinds.register(program)

    def value(self, e, env, depth=0):
        self.budget -= 1
        if self.budget < 0:
            raise Budget
        if isinstance(e, s.Num):
            return int(e.value)
        if isinstance(e, s.Bool):
            return e.value
        if isinstance(e, s.Real):
            return Fraction(e.value)
        if isinstance(e, s.Char):
            return e.value
        if isinstance(e, s.Text):
            return tuple(e.value)
        if isinstance(e, s.Convert):
            return self.converted(e.type, self.value(e.value, env, depth), e.pos)
        if isinstance(e, s.Name):
            return env[e.name]
        if isinstance(e, s.Make):
            return kinds.Value(e.form, tuple(self.value(x, env, depth) for x in e.args))
        if isinstance(e, s.Is):
            return self.value(e.value, env, depth).form == e.form
        if isinstance(e, s.Part):
            v = self.value(e.value, env, depth)
            found = kinds.part(v, e.name)
            if found is None:
                raise Undefined(e.pos, f"「{v.form}」の形の値には、「{e.name}」がない")
            return found
        if isinstance(e, s.Unary):
            v = self.value(e.operand, env, depth)
            return -v if e.op == "-" else not v
        if isinstance(e, s.IfExpr):
            return self.value(e.then if self.value(e.cond, env, depth) else e.other, env, depth)
        if isinstance(e, s.Compare):
            v = [self.value(x, env, depth) for x in e.operands]
            return all(OPS[op](a, b) for (op, _), a, b in zip(e.ops, v, v[1:]))
        if isinstance(e, s.Array):
            return tuple(self.value(x, env, depth) for x in e.items)
        if isinstance(e, s.Length):
            return len(self.value(e.array, env, depth))
        if isinstance(e, s.Contents):
            return Counter(self.value(e.array, env, depth))
        if isinstance(e, s.Index):
            return self.element(self.value(e.array, env, depth), self.value(e.index, env, depth), e.pos)
        if isinstance(e, s.Update):
            return self.replaced(*(self.value(x, env, depth) for x in (e.array, e.index, e.value)), e.pos)
        if isinstance(e, s.Slice):
            a = self.value(e.array, env, depth)
            low = self.value(e.low, env, depth) if e.low else 0
            high = self.value(e.high, env, depth) if e.high else len(a)
            if not 0 <= low <= high <= len(a):
                raise Undefined(e.pos, f"長さ {len(a)} の配列から {low}..{high} を切り出そうとする")
            return a[low:high]
        if isinstance(e, s.Quantifier):
            return self.quantifier(e, e.ranges, env, depth)
        if isinstance(e, s.Call):
            f = self.functions[e.name]
            inner = {p.name: self.value(a, env, depth) for p, a in zip(f.params, e.args)}
            if depth > 60:
                raise TooDeep(e.pos)
            if not all(self.value(c.expr, inner, depth + 1) for c in f.clauses if c.kind == "requires"):
                raise Undefined(e.pos, f"関数「{e.name}」の前提条件を守らずに呼ぶ")
            return self.value(f.body, inner, depth + 1)
        a = self.value(e.left, env, depth)
        if e.op in ("&&", "||", "==>"):
            if (e.op == "&&" and not a) or (e.op == "||" and a) or (e.op == "==>" and not a):
                return e.op != "&&"
            return self.value(e.right, env, depth)
        b = self.value(e.right, env, depth)
        if e.op in "/%":
            if b == 0:
                raise Undefined(e.pos, "0 で割る")
            if isinstance(a, Fraction):
                return a / b
            rest = a % abs(b)
            return rest if e.op == "%" else (a - rest) // b
        return OPS[e.op](a, b)

    @staticmethod
    def converted(type_, v, pos=None):
        """文字は長さ1の str、分数は Fraction、整数は int で持つ。"""
        if type_ == "real":
            return Fraction(ord(v) if isinstance(v, str) else v)
        if type_ == "int":
            return ord(v) if isinstance(v, str) else v.__floor__()
        if isinstance(v, str):
            return v
        code = v.__floor__()
        if not (0 <= code < 0xD800 or 0xE000 <= code < 0x110000):
            raise Undefined(pos, f"{code} 番の文字はない")
        return chr(code)

    @staticmethod
    def element(array, i, pos=None):
        if not 0 <= i < len(array):
            raise Undefined(pos, f"長さ {len(array)} の配列の {i} 番を使う")
        return array[i]

    @classmethod
    def replaced(cls, array, i, value, pos=None):
        cls.element(array, i, pos)
        return (*array[:i], value, *array[i + 1:])

    def quantifier(self, e, ranges, env, depth):
        """範囲の中を、すべて計算する。"""
        if not ranges:
            return self.value(e.body, env, depth)
        first, *rest = ranges
        found = (self.quantifier(e, rest, {**env, first.name: i}, depth)
                 for i in range(self.value(first.low, env, depth), self.value(first.high, env, depth)))
        return all(found) if e.kind == "forall" else any(found)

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
        self.program, self.output, self.visited = program, [], set()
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
        try:
            self.block(m.body, env)
        except RecursionError:                                   # 自分を呼び出し続ける手順。止まらないのかもしれない
            raise Budget from None
        if any(env[r.name] is None for r in m.results):
            raise TypeError("結果に値が入らないまま終わった")
        self.demand(m.clauses, "ensures", env)
        return [env[r.name] for r in m.results]

    def right(self, values, env):
        if len(values) == 1 and isinstance(values[0], s.Call) and values[0].name in self.methods:
            return self.call(values[0].name, [self.value(a, env) for a in values[0].args])
        return [self.value(v, env) for v in values]

    def block(self, body, env):
        """途中で letulo に当たったら "return"、esako に当たったら "break"。最後まで動いたら None。"""
        for st in body:
            if isinstance(st, s.Var):
                env.update(zip([n for n, _, _ in st.params], self.right(st.values, env)))
            elif isinstance(st, s.Assign):
                values = self.right(st.values, env)
                places = [self.value(t.index, env) if isinstance(t, s.Index) else None for t in st.targets]
                for t, i, v in zip(st.targets, places, values):         # 右側と番号は、入れる前の値で計算してある
                    name = t.name if i is None else t.array.name
                    env[name] = v if i is None else self.replaced(env[name], i, v, t.pos)
            elif isinstance(st, s.CallStmt) and any(isinstance(a, s.Any) for a in st.call.args):
                continue                                                # 「どの値でも」は、証明のためだけ
            elif isinstance(st, s.CallStmt):
                self.right([st.call], env)
            elif isinstance(st, s.If):
                how = self.block(st.then if self.value(st.cond, env) else st.other or [], env)
                if how:
                    return how
            elif isinstance(st, s.While):
                if self.loop(st, env):
                    return "return"
            elif isinstance(st, s.Assert):
                if not self.value(st.expr, env):
                    raise Violation("assert", st.pos, dict(env))
            elif isinstance(st, s.Print):
                self.output.append([self.value(v, env) for v in st.values])
            elif isinstance(st, s.Probe):
                self.visited.update(st.targets)
            elif isinstance(st, s.Return):
                return "return"
            elif isinstance(st, s.Break):
                return "break"
        return None

    def loop(self, st, env):
        """手順を終えたら True。"""
        while True:
            self.demand(st.clauses, "invariant", env)
            if not self.value(st.cond, env):
                return False
            how = self.block(st.body, env)
            if how:
                return how == "return"
