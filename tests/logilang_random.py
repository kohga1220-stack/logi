"""logilang の変換を確かめるための、でたらめなプログラムを作る。

式と文を、Logi の構文解析器も変換器も使わずに組み立て、期待する値も Python でここで計算する。
だから、構文解析（結びつきの順番など）の誤りも、Dafny への変換の誤りも、値の食い違いとして出る。
"""

import random

SYL = [c + v for c in "ptkmnslwj" for v in "aeiou"]
# 結びつきの強さ（大きいほど強い）。README に書いた順番を、変換器とは別に書き直したもの
IMPLIES, LOGIC, COMPARE, SUM, PRODUCT, UNARY, ATOM = range(7)


def name(n):
    """n 番目の、重ならない名前。"""
    return "a_" + SYL[n // 45] + SYL[n % 45]


def euclid(a, b):
    """余りが 0 以上になる割り算（Dafny の定義）。"""
    r = a % abs(b)
    return (a - r) // b, r


class Program:
    def __init__(self, seed, claims=False):
        self.claims = claims          # 真とは限らない条件（jejo）と、途中の letulo も混ぜる
        self.r = random.Random(seed)
        self.names = ("i_" + a + b for a in SYL for b in SYL)
        self.lines, self.output, self.functions = [], [], []

    # 式は (文字列, 強さ, 値を計算する関数)。関数は、変数の値の辞書を受け取る
    def wrap(self, e, least):
        text, level, _ = e
        return text if level >= least and self.r.random() < 0.95 else f"({text})"

    def integer(self, env, depth):
        r = self.r
        ints = [n for n, v in env.items() if type(v) is int]
        if depth == 0 or r.random() < 0.15:
            if ints and r.random() < 0.7:
                n = r.choice(ints)
                return n, ATOM, lambda e: e[n]
            k = r.randrange(10)
            return str(k), ATOM, lambda e: k
        kind = r.randrange(9)
        if kind == 0:
            a = self.integer(env, depth - 1)
            return "-" + self.wrap(a, UNARY), UNARY, lambda e: -a[2](e)
        if kind == 1:
            c, a, b = self.boolean(env, depth - 1), self.integer(env, depth - 1), self.integer(env, depth - 1)
            return (f"ipu {c[0]} {{ {a[0]} }} otepi {{ {b[0]} }}", ATOM, lambda e: a[2](e) if c[2](e) else b[2](e))
        if kind == 2 and self.functions:
            name, params, value = r.choice(self.functions)
            args = [self.integer(env, depth - 1) if t is int else self.boolean(env, depth - 1) for _, t in params]
            return (f"{name}({', '.join(a[0] for a in args)})", ATOM,
                    lambda e: value({n: a[2](e) for (n, _), a in zip(params, args)}))
        if kind in (3, 4):
            a, k, op = self.integer(env, depth - 1), r.choice([-7, -3, -2, 2, 3, 5]), r.choice("/%")
            b = (str(k), ATOM if k > 0 else UNARY, None)
            return (f"{self.wrap(a, PRODUCT)} {op} {self.wrap(b, UNARY)}", PRODUCT,
                    lambda e: euclid(a[2](e), k)[op == "%"])
        a, b, op = self.integer(env, depth - 1), self.integer(env, depth - 1), r.choice("++--*")
        level = PRODUCT if op == "*" else SUM
        f = {"+": int.__add__, "-": int.__sub__, "*": int.__mul__}[op]
        return f"{self.wrap(a, level)} {op} {self.wrap(b, level + 1)}", level, lambda e: f(a[2](e), b[2](e))

    def boolean(self, env, depth):
        r = self.r
        bools = [n for n, v in env.items() if type(v) is bool]
        if depth == 0 or r.random() < 0.1:
            if bools and r.random() < 0.7:
                n = r.choice(bools)
                return n, ATOM, lambda e: e[n]
            k = r.random() < 0.5
            return "tulue" if k else "lone", ATOM, lambda e: k
        kind = r.randrange(7)
        if kind == 0:
            a = self.boolean(env, depth - 1)
            return "!" + self.wrap(a, UNARY), UNARY, lambda e: not a[2](e)
        if kind in (1, 2):
            op = r.choice(["&&", "||"])
            parts = [self.boolean(env, depth - 1) for _ in range(r.choice([2, 2, 3]))]
            pick = all if op == "&&" else any
            return f" {op} ".join(self.wrap(p, COMPARE) for p in parts), LOGIC, lambda e: pick([p[2](e) for p in parts])
        if kind == 3:
            a, b = self.boolean(env, depth - 1), self.boolean(env, depth - 1)
            return (f"{self.wrap(a, LOGIC)} ==> {self.wrap(b, IMPLIES)}", IMPLIES, lambda e: not a[2](e) or b[2](e))
        if kind == 4:
            a, b, op = self.boolean(env, depth - 1), self.boolean(env, depth - 1), r.choice(["==", "!="])
            return (f"{self.wrap(a, SUM)} {op} {self.wrap(b, SUM)}", COMPARE,
                    lambda e: (a[2](e) == b[2](e)) == (op == "=="))
        ops = r.choice([["<"], ["<="], [">"], [">="], ["=="], ["!="], ["<=", "<"], ["==", "<="], [">", ">="]])
        parts = [self.integer(env, depth - 1) for _ in range(len(ops) + 1)]
        text = self.wrap(parts[0], SUM) + "".join(f" {o} {self.wrap(p, SUM)}" for o, p in zip(ops, parts[1:]))
        f = {"<": int.__lt__, "<=": int.__le__, ">": int.__gt__, ">=": int.__ge__, "==": int.__eq__, "!=": int.__ne__}

        def value(e):
            v = [p[2](e) for p in parts]
            return all(f[o](a, b) for o, a, b in zip(ops, v, v[1:]))
        return text, COMPARE, value

    def any(self, env, depth, type_):
        return self.integer(env, depth) if type_ is int else self.boolean(env, depth)

    @staticmethod
    def show(v):
        return str(v) if type(v) is int else "tulue" if v else "lone"

    def function(self):
        params = [(next(self.names), t) for t in self.r.choices([int, bool], k=self.r.randint(1, 3))]
        body = self.integer({n: t(0) for n, t in params}, 3)
        name = next(self.names)
        types = {int: "numa", bool: "pemija"}
        self.lines.append(f"lunaja {name}({', '.join(f'{n}: {types[t]}' for n, t in params)}): numa {{ {body[0]} }}")
        self.functions.append((name, params, body[2]))

    def statements(self, env, depth, indent):
        """文を書きながら、実際に実行した値を env と output に反映する。戻り値は (行, 実行する関数) の一覧。"""
        r, lines, runs, env = self.r, [], [], dict(env)
        pad = "  " * indent
        for _ in range(r.randint(2, 4)):
            kind = r.randrange(6)
            free = [n for n in env if not n.startswith("i_")]
            if kind == 0:
                e = self.any(env, 2, r.choice([int, bool]))
                lines.append(f"{pad}mowo {e[0]};")
                runs.append(lambda s, e=e: self.output.append(self.show(e[2](s))))
            elif kind in (1, 2) and len(free) > 1:
                pair = r.sample(free, r.choice([1, 2]))
                es = [self.any(env, 2, type(env[n])) for n in pair]
                lines.append(f"{pad}{', '.join(pair)} := {', '.join(e[0] for e in es)};")
                runs.append(lambda s, pair=pair, es=es: s.update(zip(pair, [e[2](s) for e in es])))
            elif kind == 3 and depth:
                c = self.boolean(env, 2)
                (a, run_a), (b, run_b) = self.statements(env, depth - 1, indent + 1), self.statements(env, depth - 1, indent + 1)
                lines += [f"{pad}ipu {c[0]} {{", *a, f"{pad}}} otepi {{", *b, f"{pad}}}"]
                runs.append(lambda s, c=c, a=run_a, b=run_b: a(s) if c[2](s) else b(s))
            elif kind == 5 and self.claims:
                lines.append(f"{pad}jejo {self.boolean(env, 2)[0]};" if r.random() < 0.8 or indent == 1
                             else f"{pad}ipu {self.boolean(env, 1)[0]} {{ letulo; }}")
            elif kind == 4 and depth:
                k, i = r.randint(0, 3), next(self.names)
                inner, run = self.statements({**env, i: 0}, depth - 1, indent + 1)
                lines += [f"{pad}nekulo {i} := 0;", f"{pad}wailu {i} < {k}", f"{pad}  tekupo {k} - {i}", f"{pad}{{",
                          *inner, f"{pad}  {i} := {i} + 1;", f"{pad}}}"]

                def loop(s, k=k, i=i, run=run):
                    for s[i] in range(k):
                        run(s)
                    s[i] = k
                runs.append(loop)
                env[i] = 0
        return lines, lambda s: [f(s) for f in runs]


def program(seed, methods=25):
    """でたらめなプログラムと、期待する出力。"""
    p = Program(seed)
    for _ in range(4):
        p.function()
    calls = []
    for k in range(methods):
        env = {"u_la": 0, "u_le": 0, "u_ka": False, "u_ke": False}
        lines, run = p.statements(env, 2, 1)
        start = {"u_la": p.r.randint(-9, 9), "u_le": p.r.randint(-9, 9), "u_ka": p.r.random() < .5, "u_ke": p.r.random() < .5}
        name = next(p.names)
        p.lines += [f"mutosa {name}(la: numa, le: numa, ka: pemija, ke: pemija) {{",
                    "  nekulo u_la, u_le, u_ka, u_ke := la, le, ka, ke;", *lines,
                    "  mowo u_la, u_le, u_ka, u_ke;", "}"]
        calls.append(f"  {name}({', '.join(p.show(v) for v in start.values())});")
        run(start)
        p.output.append(" ".join(p.show(v) for v in list(start.values())[:4]))     # 終わりの値も見て、途中の誤りを拾う
    return "\n".join([*p.lines, "mutosa puwoja() {", *calls, "}"]) + "\n", "".join(x + "\n" for x in p.output)


def assertions(seed, number=60):
    """値の決まった変数についての、成り立つ条件の一覧。証明の側の意味が、期待どおりかを見る。戻り値は (前半, 条件, 真か)。"""
    p, env = Program(seed), {}
    head = []
    for _ in range(3):
        p.function()
    for n, v in [("u_la", p.r.randint(-9, 9)), ("u_le", p.r.randint(-9, 9)), ("u_ka", True), ("u_ke", False)]:
        env[n] = v
        head.append(f"  nekulo {n} := {p.show(v)};")
    conditions = [(e[0], e[2](env)) for e in (p.boolean(env, 3) for _ in range(number))]
    return p.lines, head, conditions


def claims(seed, methods=40):
    """真とは限らない条件を散りばめたプログラム。「証明済み」の条件が、動かして破れないかを見るのに使う。"""
    p = Program(seed, claims=True)
    for _ in range(3):
        p.function()
    for _ in range(methods):
        lines, _ = p.statements({"u_la": 0, "u_le": 0, "u_ka": False, "u_ke": False}, 2, 1)
        p.lines += [f"mutosa {next(p.names)}(la: numa, le: numa, ka: pemija, ke: pemija) {{",
                    "  nekulo u_la, u_le, u_ka, u_ke := la, le, ka, ke;", *lines, "}"]
    return "\n".join(p.lines) + "\n"
