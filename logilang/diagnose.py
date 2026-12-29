"""証明できなかった理由を、動かして探す。

証明器の「できない」には、3つの場合が混ざっている。小さな値でプログラムを動かして、どれかを言い分ける。
  間違い       ふつうに動かすと、条件が破れる引数がある → プログラムか条件が間違っている
  条件が弱い   ふつうに動かすと破れないが、証明器の見方で動かすと破れる → 不変条件か、呼んだ手順の契約が弱い
  手がかり不足 どちらでも破れない → 正しいのに証明器が気づけないのかもしれない（または、試した値が小さすぎる）

証明器の見方: くり返しの中身は見ず、不変条件だけを信じる。呼んだ手順の本体も見ず、契約だけを信じる。そこで、
くり返しは「不変条件が成り立つ、でたらめな状態」に、手順の呼び出しは「契約が成り立つ、でたらめな結果」に
置きかえて動かす。この分け方は Petiot ら（2015）による（README の出典）。
"""

import random
import time
from dataclasses import dataclass, field
from fractions import Fraction

from . import contracts, kinds
from . import syntax as s
from .errors import Pos
from .evaluate import Budget, Runner, TooDeep, Undefined, Violation

STEPS = 20_000            # 1回動かすときの計算の量の上限


class Skip(Exception):
    """この道は、もう調べることがない。"""


@dataclass
class Finding:
    kind: str                 # 間違い / 条件が弱い / 止まらない / 手がかり不足
    method: s.Method
    pos: Pos | None = None    # 破れた条件か、値の決まらない式の位置
    what: str = ""            # 何が起きたか
    args: tuple = ()
    env: dict = field(default_factory=dict)      # 破れたときの値
    trace: list = field(default_factory=list)    # 証明器の見方で置いた状態: [(位置, 説明, {名前: 値})]
    tried: int = 0


def assigned(body):
    """文の中で代入される名前（中で宣言したものは除く）。"""
    inside, out = set(), set()
    for st in body:
        if isinstance(st, s.Var):
            inside |= {n for n, _, _ in st.params}
        elif isinstance(st, s.Assign):
            out |= {t.array.name if isinstance(t, s.Index) else t.name for t in st.targets}
        for part in ("then", "other", "body"):
            out |= assigned(getattr(st, part, None) or [])
    return out - inside


def steps(body, name):
    """body の中の name への代入が、どれも name + 数 か name - 数 なら、その増え方の一覧。ほかの代入があれば None。"""
    out = []
    for st in body:
        if isinstance(st, s.Assign):
            for t, v in zip(st.targets, st.values if len(st.values) == len(st.targets) else [None] * len(st.targets)):
                if isinstance(t, s.Name) and t.name == name:
                    if not (isinstance(v, s.Binary) and v.op in "+-" and isinstance(v.left, s.Name) and v.left.name == name
                            and isinstance(v.right, s.Num)):
                        return None
                    out.append(int(v.right.value) * (1 if v.op == "+" else -1))
        for part in ("then", "other", "body"):
            found = steps(getattr(st, part, None) or [], name)
            if found is None:
                return None
            out += found
    return out


class Modular(Runner):
    """証明器の見方で動かす。"""

    def __init__(self, program, seed, types, budget=STEPS):
        super().__init__(program, budget)
        self.random, self.trace, self.outer, self.types = random.Random(seed), [], True, types

    def near(self, value, env, type_):
        """type_ の型の、value に近い小さな値。"""
        r, type_ = self.random, contracts.known(type_)
        if type_ == "bool":
            return r.random() < 0.5
        if type_ == "char":
            others = [v for v in env.values() if isinstance(v, str)] + [x for v in env.values() if isinstance(v, tuple) for x in v if isinstance(x, str)]
            return r.choice([value, *contracts.letters[:6], *others[:6]])
        if type_ == "real":
            others = [v for v in env.values() if isinstance(v, Fraction)]
            return r.choice([value, value + 1, value - 1, value / 2, *contracts.fractions[:4], *others])
        if type_[0] == "@":
            peers = [v for n, v in env.items() if self.types.get(n) == type_ and v is not None]
            inner = [v for x in [value, *peers] for (f, p) in kinds.recursive(type_) if x.form == f for v in [kinds.part(x, p)]]
            return r.choice([value, *peers, *inner, *[contracts.larger(type_, r) for _ in range(2)]])
        if type_ != "int":
            kind, value, inner = r.randrange(6), list(value), type_[4:-1]
            peers = [v for n, v in env.items() if self.types.get(n) == type_ and v is not None]
            if kind == 0:
                r.shuffle(value)
            elif kind == 1 and value:
                i = r.randrange(len(value))
                value[i] = self.near(value[i], {}, inner)
            elif kind == 2 and peers:
                value = list(r.choice(peers))
                value = value[:r.randint(0, len(value))]
            elif kind == 3:
                sample = value or [x for p in peers for x in p] or [contracts.zero(inner)]
                value = [self.near(r.choice(sample), {}, inner) for _ in range(r.randint(0, 3))]
            elif kind == 4:
                value = [self.near(x, {}, inner) for x in value]
            return tuple(value)
        sizes = [len(v) for v in env.values() if isinstance(v, tuple)]
        numbers = [v for v in env.values() if isinstance(v, int) and not isinstance(v, bool)]
        return r.choice([value, value + 1, value - 1, r.randint(-2, 4), *([r.choice(numbers) + r.randint(-1, 1)] if numbers else []),
                         *([r.choice(sizes) + r.randint(-1, 0)] if sizes else [])])

    def havoc(self, names, env, conditions, types, tries=60):
        """names だけを、conditions が成り立つでたらめな値に入れかえた env。見つからなければ None。"""
        for _ in range(tries):
            new = dict(env)
            for n in names:
                new[n] = self.near(env[n], new, types[n])
            if self.holds(conditions, new):
                return new
        return None

    def counted(self, st, names, start, new):
        """1つずつ増える・減る変数が、始めの値と、くり返しの条件の境目の間にあるか。Dafny は、これくらいは自分で気づく。"""
        guard = st.cond.operands if isinstance(st.cond, s.Compare) and len(st.cond.ops) == 1 else [None, None]
        if not isinstance(guard[1], s.Num):                  # 境目が書かれた数のときだけ。変数のときは、不変条件に書かないと分からない
            guard = [None, None]
        for n in names:
            change = steps(st.body, n) if self.types[n] == "int" else None
            if change and all(c > 0 for c in change):
                if new[n] < start[n]:
                    return False
                if isinstance(guard[0], s.Name) and guard[0].name == n and st.cond.ops[0][0] == "<":
                    if new[n] > max(start[n], self.value(guard[1], new) - 1 + sum(change)):
                        return False
            elif change and all(c < 0 for c in change):
                if new[n] > start[n]:
                    return False
                if isinstance(guard[0], s.Name) and guard[0].name == n and st.cond.ops[0][0] == ">":
                    if new[n] < min(start[n], self.value(guard[1], new) + 1 + sum(change)):
                        return False
        return True

    def loop(self, st, env):
        self.demand(st.clauses, "invariant", env)
        names, start = sorted(n for n in assigned(st.body) if n in env), dict(env)
        if any(env[n] is None for n in names):
            raise Skip                                       # 値のない結果。型が分からないので、でたらめに置けない
        new = self.havoc(names, env, [c.expr for c in st.clauses if c.kind == "invariant"], self.types)
        if new is None or not self.counted(st, names, start, new):
            raise Skip
        self.trace.append((st.pos, "くり返しの途中で、不変条件の許す状態", {n: new[n] for n in names}))
        env.update(new)
        if not self.value(st.cond, env):
            return False
        how = self.block(st.body, env)
        if how:
            return how == "return"
        self.demand(st.clauses, "invariant", env)
        raise Skip                                           # くり返しの1回分は調べ終わった

    def call(self, name, args):
        if self.outer:
            self.outer = False
            return super().call(name, args)
        m = self.methods[name]
        env = dict(zip([p.name for p in m.params], args))
        self.demand(m.clauses, "requires", env)
        if not m.results:
            return []
        real = Runner(self.program, 5_000)
        env.update(zip([r.name for r in m.results], real.call(name, args)))
        new = self.havoc([r.name for r in m.results], env, [c.expr for c in m.clauses if c.kind == "ensures"],
                         {r.name: r.type for r in m.results})
        if new is None:
            raise Skip
        found = {r.name: new[r.name] for r in m.results}
        if new != env:
            self.trace.append((m.pos, f"手順「{name}」の契約が許す結果", found))
        return list(found.values())


def attempt(runner, method, args):
    """1回動かす。破れたら (位置, 何が起きたか, 値)、破れなければ None。量の上限に当たったら Budget。"""
    try:
        runner.call(method.name, args)
    except Violation as v:
        if v.kind == "requires" and v.pos in [c.pos for c in method.clauses] and not getattr(runner, "trace", None) \
                and v.env == dict(zip([p.name for p in method.params], args)):
            raise Skip from None                             # もともと呼んではいけない引数
        return v.pos, v.kind, v.env
    except TooDeep:
        raise Budget from None
    except Undefined as u:
        return (u.pos, u.reason, {}) if u.pos else None
    return None


def constants(node):
    """プログラムに書かれた数と、その前後。大きな数が条件に出てくるとき（400 で割れる、など）の境目に当てるため。"""
    if isinstance(node, s.Num):
        n = int(node.value)
        return {n - 1, n, n + 1} if n > 8 else set()
    parts = node if isinstance(node, (list, tuple)) else [getattr(node, f) for f in getattr(node, "__dataclass_fields__", ())]
    return set().union(*map(constants, parts))


def size(values):
    """小さい例を選ぶための大きさ。"""
    return sum(size(v) + 1 if isinstance(v, tuple) else size(v.parts) + 1 if isinstance(v, kinds.Value) else 1 if isinstance(v, str) else abs(v) if not isinstance(v, bool) else 0 for v in values)


def conjuncts(e):
    return conjuncts(e.left) + conjuncts(e.right) if isinstance(e, s.Binary) and e.op == "&&" else [e]


def filled(program, method, args):
    """前提条件が「total == sum(a)」のように決めている引数は、ほかの引数から計算して入れる。でたらめに選んでも、まず当たらない。"""
    env = dict(zip([p.name for p in method.params], args))
    for e in [e for c in method.clauses if c.kind == "requires" for e in conjuncts(c.expr)]:
        if isinstance(e, s.Compare) and [op for op, _ in e.ops] == ["=="]:
            for x, other in (e.operands, e.operands[::-1]):
                if isinstance(x, s.Name) and x.name in env and isinstance(other, (s.Call, s.Binary, s.Slice, s.Array, s.Make, s.Part)) and x.name not in names(other):
                    try:
                        env[x.name] = Runner(program, 5_000).value(other, env)
                    except (Undefined, Budget, TypeError):
                        pass
                    break
    return tuple(env.values())


def look(program, method, types, seconds=2.0, seed=0):
    """method が証明できない理由。types: method の中の名前 → 型（to_dafny の Result.types）。"""
    contracts.learn(program)
    r, end, tried, slow = random.Random(seed), time.monotonic() + seconds / 2, 0, None
    legal, special = [], sorted(constants(program.items))[:40]
    arrays = special and any(p.type == "seq<int>" for p in method.params)              # 配列の中身も、プログラムに書かれた数の境目に当てる
    for level in [*contracts.SIZES[:1], *([None] if arrays else []), *contracts.SIZES[1:]]:
        domains = [list(contracts.small(p.type, level or contracts.SIZES[0])) + special * (p.type == "int" and level is not contracts.SIZES[0])
                   for p in method.params]
        total = 1
        for d in domains:
            total *= len(d)
        if level is None:
            choices = [tuple(contracts.larger(p.type, r, special) for p in method.params) for _ in range(300)]
        elif total <= 400:
            choices = list(contracts.product(*domains))
        else:
            choices = [tuple(r.choice(d) for d in domains) for _ in range(400)]
        for args in sorted([filled(program, method, args) for args in choices], key=size):
            if time.monotonic() > end:
                break
            try:
                found = attempt(Runner(program, STEPS if method.params else 20 * STEPS), method, args)
            except Skip:
                continue
            except Budget:
                if size(args) < 10:                          # 大きな値で遅いだけなら、止まらないとは言えない
                    slow = slow or args
                continue
            except TypeError:
                return Finding("間違い", method, method.pos, "値を入れていない結果を使う", args, tried=tried)
            tried += 1
            legal.append(args)
            if found:
                return Finding("間違い", method, *found[:2], args, found[2], tried=tried)
    if slow is not None:
        return Finding("止まらない", method, method.pos, "", slow, tried=tried)
    best, end = None, time.monotonic() + seconds / 2
    for n in range(100_000 if legal else 0):
        if time.monotonic() > end:
            break
        args = legal[min(int(r.expovariate(0.1)), len(legal) - 1)]          # 小さい引数を多めに
        runner = Modular(program, seed * 1_000_003 + n, types)
        try:
            found = attempt(runner, method, args)
        except (Skip, Budget, TypeError, Violation, Undefined):
            continue
        if found and runner.trace:
            weight = size(args) + sum(size(v.values()) for _, _, v in runner.trace) + 5 * len(runner.trace)
            if best is None or weight < best[0]:
                best = weight, Finding("条件が弱い", method, *found[:2], args, found[2], runner.trace, tried)
    return best[1] if best else Finding("手がかり不足", method, tried=tried)


def names(node):
    if isinstance(node, s.Name):
        return {node.name}
    parts = node if isinstance(node, (list, tuple)) else [getattr(node, f) for f in getattr(node, "__dataclass_fields__", ())]
    return set().union(*map(names, parts))


def explain(found, program, table):
    """(位置, 日本語の説明)。"""
    def show(values):
        return "、".join(f"{n} = {contracts.show_value(v, table)}" for n, v in values.items() if v is not None)
    m = found.method
    given = show(dict(zip([p.name for p in m.params], found.args)))
    given = f"{given} のとき、" if given else ""
    if found.kind == "手がかり不足":
        return m.pos, (f"「{m.name}」を小さな値 {found.tried} 通りで動かしても、破れる例は見つからない。正しいのに証明器が気づけないのかもしれない。"
                       f"途中で成り立つことを {table['assert']} で1つ書くと、通ることがある（値が小さすぎて見つからないだけかもしれない）")
    if found.kind == "止まらない":
        return m.pos, f"「{m.name}」は、{given}長く動かしても終わらない。止まらないのかもしれない"
    clause = next((c for c in program.conditions if c.pos == found.pos), None)
    what = found.what
    if clause:
        kinds = {"requires": "呼び出しの前提条件", "ensures": "結果の条件", "invariant": "不変条件", "assert": "確認する条件"}
        seen = show({n: v for n, v in found.env.items() if n in names(clause.expr) and n not in {p.name for p in m.params}})
        what = f"{kinds[clause.kind]}（{table[clause.kind]}）が成り立たない" + (f"。このとき {seen}" if seen else "")
    if found.kind == "間違い":
        return found.pos, f"動かすと破れる: {given}{what}"
    states = "。".join(f"{pos.line}行目の{text}: {show(values)}" for pos, text, values in found.trace)
    return found.pos, (f"ふつうに動かすと破れない（小さな値 {found.tried} 通り）。ただし、証明器はくり返しの不変条件（{table['invariant']}）と、"
                       f"呼んだ手順の契約だけを見るので、次の場合を除けない: {given}{states} → {what}。どちらかの条件を強くすると、通ることがある"
                       + ("（python -m logilang loops ファイル で、案を探せる）" if any("くり返し" in text for _, text, _ in found.trace) else ""))


def explain_all(program, result, verdict, table, most=3):
    """報告のあった手順について、理由の説明の一覧。"""
    lines, out = {d.line for d in verdict.diagnostics}, []
    for m in program.items:
        if isinstance(m, s.Method) and lines & set(range(*result.spans[m.name])) and len(out) < most:
            out.append(explain(look(program, m, result.types[m.name]), program, table))
    return out
