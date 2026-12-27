"""言い足りない契約: 証明は通るのに、条件を満たす別の結果もありうるとき、何を足せば決まるかの案。

手順を小さな値で動かし、実際の結果とは違うのに条件をすべて満たす値（別の結果）を集める。決まった形の条件のうち、
実際の結果ではいつも成り立ち、別の結果をたくさん外すものを選ぶ。

案は、いまのプログラムのすることから作る。プログラムが間違っていれば、案も間違いを写す。だから、足すかどうかは人が決める。
"""

import random
from dataclasses import dataclass
from itertools import combinations, product

from . import contracts, keywords
from .contracts import larger
from .diagnose import Skip, attempt, constants
from .evaluate import Budget, Evaluator, Runner, Undefined, Violation
from .invariants import parts
from .parser import Parser
from .unparse import unparse


@dataclass
class Gap:
    args: dict            # 引数
    real: dict            # プログラムの結果
    other: dict           # 条件を満たす、別の結果


def runs(program, method, seed=0):
    """[(引数, 結果)]。"""
    contracts.learn(program)
    r, out, special = random.Random(seed), [], sorted(constants(program.items))
    names = [p.name for p in method.params], [p.name for p in method.results]
    for size in contracts.SIZES[:2] + [None]:
        if size:
            domains = [list(contracts.small(p.type, size)) for p in method.params]
            total = 1
            for d in domains:
                total *= len(d)
            choices = list(product(*domains)) if total <= 200 else [tuple(r.choice(d) for d in domains) for _ in range(200)]
        else:
            choices = [tuple(larger(p.type, r, special) for p in method.params) for _ in range(300 if special else 150)]
        for args in choices:
            try:
                if attempt(Runner(program, 20_000), method, args) is None:
                    out.append((dict(zip(names[0], args)), dict(zip(names[1], Runner(program, 20_000).call(method.name, args)))))
            except (Skip, Budget, Undefined, Violation, TypeError):
                continue
    return out


def near(value, type_, r):
    """value を少しだけ変えた値。"""
    type_ = contracts.known(type_)
    if type_ == "bool":
        return not value
    if type_ == "char":
        return r.choice([x for x in contracts.letters if x != value])
    if type_ == "real":
        return value + r.choice([-2, -1, 1, 2])
    if type_ == "int":
        return value + r.choice([-3, -2, -1, 1, 2, 3])
    value, kind = list(value), r.randrange(4)
    if kind == 0:
        r.shuffle(value)
    elif kind == 1 and value:
        i = r.randrange(len(value))
        value[i] = near(value[i], type_[4:-1], r)
    elif kind == 2 and value:
        value.pop(r.randrange(len(value)))
    else:
        value.insert(r.randint(0, len(value)), r.randint(-2, 3) if type_ == "seq<int>" else r.choice(contracts.small(type_[4:-1], (1, 1, 1))))
    return tuple(value)


def gaps(program, method, conditions, found, seed=0):
    """実際の結果とは違うのに、conditions（結果の条件）をすべて満たす値の例。小さい引数の順。"""
    r, out = random.Random(seed), []
    for args, real in found:
        others = []
        for size in (1, 2, 1):
            others += [{p.name: v for p, v in zip(method.results, vs)}
                       for vs in product(*[r.sample(d, min(len(d), 6)) for d in [list(contracts.small(p.type, (size, size, 1))) for p in method.results]])]
        for _ in range(12):
            changed = {r.choice(method.results).name, r.choice(method.results).name}
            others.append({p.name: near(real[p.name], p.type, r) if p.name in changed else real[p.name] for p in method.results})
        good = []
        for other in others:
            try:
                if other != real and other not in good and Evaluator(program, 5_000).holds(conditions, {**args, **other}):
                    good.append(other)
            except Budget:
                continue
        out += [Gap(args, real, other) for other in r.sample(good, min(len(good), 4))]
    return out


def shapes(program, method):
    """結果についての、決まった形の条件（式の文字）。短いものから順に並べるのは、選ぶ側がする。"""
    words = keywords.load()
    every, some = words["forall"], words["exists"]
    used = {p.name for p in method.params + method.results} | {i.name for i in program.items}
    i, j = [n for n in ("i", "u", "nipa", "kipa") if n not in used][:2]
    type_of = {p.name: p.type for p in method.params + method.results}
    given = {p.name for p in method.params}
    ints = [n for n, t in type_of.items() if t == "int"]
    arrays = [n for n, t in type_of.items() if t.startswith("seq")]
    results = {r.name for r in method.results}
    terms = ints + [f"|{a}|" for a in arrays]
    calls = {}                                                # 型 → 関数の呼び出し
    for f in program.items:
        if hasattr(f, "result"):
            for args in product(*[[n for n, t in type_of.items() if t == p.type] for p in f.params]):
                calls.setdefault(f.result, []).append((f"{f.name}({', '.join(args)})", set(args)))
    facts = [f"{x} {op} {k}" for x in ints if x in given for op, k in ((">", 0), (">=", 0), ("==", 0), ("<", 0), ("<=", 0), ("!=", 0))]
    facts += [f"{x} {op} {y}" for n, x in enumerate(ints) for y in ints[n + 1:] if x in given and y in given for op in ("==", "<", "<=", ">", ">=")]
    mine = [x for x in ints if x in given]
    facts += [f"{x} <= {y} && {y} <= {z}" for x in mine for y in mine for z in mine if len({x, y, z}) == 3]
    out = []
    for r in ints:
        if r not in results:
            continue
        rest = [t for t in terms if t != r]
        sums = [f"{a} {op} {b}" for a in rest for b in rest if a != b for op in "+-*" if op == "-" or a < b]
        plain = [t for t in rest if t in given or t.strip("|") in given]
        out += [f"{r} {op} {t}" for t in [*rest, "0", "1"] for op in ("==", ">=", "<=", ">", "<", "!=")]
        out += [f"{r} {op} {t}" for t in sums + [f"2 * {t}" for t in rest] + [f"-{t}" for t in rest] for op in ("==", ">=", "<=")]
        out += [f"{r} == {a} * {b} + {c}" for a in rest for b in rest for c in rest if a < b and c not in (a, b)]
        out += [f"{t} == {r} * {b} + {c}" for t in plain for b in rest for c in rest if len({t, b, c}) == 3]
        out += [f"2 * {r} == {t} * ({t} + 1)" for t in plain]
        out += [x for t in plain for x in (f"{r} * {r} <= {t}", f"{t} < ({r} + 1) * ({r} + 1)", f"{t} % {r} == 0")]
        out += [f"{r} == {t} || {r} == {u}" for n, t in enumerate(plain) for u in plain[n + 1:]]
        out += [f"{f} ==> {r} == {t}" for f in facts for t in [*plain, *[f"-{t}" for t in plain], "0", "1", "-1"]]
        out += [" || ".join(f"{r} == {t}" for t in three) for three in combinations([*plain, "0"], 3)]
        out += [f"{r} == {t} || {r} == -{t}" for t in plain]
        for a in arrays:
            cell = f"{a}[{i}]"
            if type_of[a] == "seq<int>":
                out += [f"{every} {i}: 0..|{a}| {{ {cell} {op} {r} }}" for op in ("<=", ">=", "!=", "<", ">")]
                out += [f"{some} {i}: 0..|{a}| {{ {cell} == {r} }}"]
                other = [x for x in ints if x != r]
                index = f"0 <= {r} && {r} < |{a}|"
                out += [f"{index} && {a}[{r}] {op} {x}" for x in other for op in ("==", ">=", "<=")]
                out += [f"{r} < |{a}| ==> {a}[{r}] {op} {x}" for x in other for op in ("==", ">=", "<=", ">", "<")]
                out += [f"0 <= {r} ==> {r} < |{a}| && {a}[{r}] == {x}" for x in other]
                out += [f"{r} < 0 ==> {every} {i}: 0..|{a}| {{ {cell} != {x} }}" for x in other]
                out += [f"0 <= {r} && {r} <= |{a}| && {every} {i}: {span} {{ {cell} {op} {x} }}"
                        for span in (f"0..{r}", f"{r}..|{a}|") for x in other for op in ("!=", "<", ">=", "<=", ">", "==")]
                out += [f"{index} && {every} {i}: {span} {{ {cell} {op} {a}[{r}] }}"
                        for span in (f"0..|{a}|", f"0..{r}", f"{r} + 1..|{a}|") for op in ("<=", ">=", "<", ">")]
    for b in arrays:
        if b not in results:
            continue
        out += [f"|{b}| {op} {t}" for t in [t for t in terms if t != f"|{b}|"] + ["0"] for op in ("==", "<=", ">=")]
        out += [f"|{b}| == {t} {op} 1" for t in terms if t != f"|{b}|" for op in "+-"]
        out += [f"{b} == {x}" for a in arrays if a != b and type_of[a] == type_of[b]
                for x in [a, *[y for n in mine for y in (f"{a}[..{n}]", f"{a}[{n}..]")], *[f"{a} + {c}" for c in arrays if c != b and type_of[c] == type_of[b]],
                          *[y for n in given if type_of[n] == type_of[a][4:-1] for y in (f"{a} + [{n}]", f"[{n}] + {a}")]]]
        cell = f"{b}[{i}]"
        inside = f"{every} {i}: 0..|{b}|"
        if type_of[b] == "seq<int>":
            out += [f"{inside} {{ {cell} {op} {x} }}" for x in [n for n in ints] + ["0", i] for op in ("==", ">=", "<=", "!=", ">", "<")]
            out += [f"{every} {i}: 0..|{b}|, {j}: 0..|{b}| {{ {i} < {j} ==> {cell} {op} {b}[{j}] }}" for op in ("<=", "<", ">=")]
        else:
            bools = [f"{a}[{i}] {op} {x}" for a in arrays if type_of[a] == "seq<int>" for x in [n for n in ints] + ["0"]
                     for op in (">=", ">", "==", "<=", "<", "!=")]
            out += [f"|{b}| == |{x.split('[')[0]}| && {inside} {{ {cell} == ({x}) }}" for x in bools]
        for a in arrays:
            if a == b or type_of[a] != type_of[b]:
                continue
            same = f"|{b}| == |{a}| && {inside}"
            out += [f"{words['contents']}({b}) == {words['contents']}({a})", f"{same} {{ {cell} == {a}[{i}] }}", f"{same} {{ {cell} == {a}[|{a}| - 1 - {i}] }}",
                    f"{inside} {{ {some} {j}: 0..|{a}| {{ {a}[{j}] == {cell} }} }}"]
            if type_of[b] == "seq<int>":
                right = [f"2 * {a}[{i}]", f"-{a}[{i}]", f"{a}[{i}] * {a}[{i}]"]
                right += [f"{a}[{i}] {op} {x}" for op in "+-*" for x in [n for n in ints] + ["1", i]]
                out += [f"|{b}| == |{a}| - 1 && {inside} {{ {cell} == {x} }}" for x in (f"{a}[{i} + 1]", *[f"{a}[{i} + 1] {op} {a}[{i}]" for op in "+-*"])]
                right += [f"{a}[{i}] {op} {c}[{i}]" for op in "+-*" for c in arrays if c not in (a, b)]
                out += [f"{same} {{ {cell} == {x} }}" for x in right]
                out += [f"{same} {{ {cell} {op} {a}[{i}] }}" for op in (">=", "<=")]
                for f in program.items:
                    if getattr(f, "result", "") == "int" and [p.type for p in f.params] == ["seq<int>"]:
                        out.append(f"{same} {{ {cell} == {f.name}({a}[..{i} + 1]) }}")
                    if getattr(f, "result", "") == "int" and [p.type for p in f.params] == ["int"]:
                        out.append(f"{same} {{ {cell} == {f.name}({a}[{i}]) }}")
    tests = [f"{x} {op} {y}" for n, x in enumerate(terms) for y in [*terms[n + 1:], "0", "1"] for op in ("==", "<", "<=", ">", ">=", "!=")]
    tests += [f"{x} % {y} == 0" for x in ints for y in [*[z for z in ints if z != x], "2"]]
    tests += [f"{kind} {i}: 0..|{a}| {{ {a}[{i}] {op} {x} }}" for a in arrays if type_of[a] == "seq<int>" for kind in (every, some)
              for x in [*ints, "0"] for op in ("==", ">=", ">", "<=", "<", "!=")]
    for r in [n for n in results if type_of[n] == "bool"]:
        out += [r, f"!{r}"] + [f"{r} == ({x})" for x in tests]
        out += [f"{r} == ({a} == {b})" for n, a in enumerate(arrays) for b in arrays[n + 1:] if type_of[a] == type_of[b]]
    for type_, found in calls.items():
        for text, names in found:
            if names & results:                               # 結果について言う関数（「順に並んでいる」など）
                out += [text] if type_ == "bool" else [f"{text} == {t}" for t in [*[t for t in terms if t not in names], "0", "1"]] if type_ == "int" else []
                out += [f"{text} == {u}" for u, others in found if type_ == "int" and not others & results]
            else:
                out += [f"{r} == {text}" for r in results if type_of[r] == type_]
                out += [f"{k} * {r} == {text}" for r in results if type_of[r] == type_ == "int" for k in (2,)]
    return list(dict.fromkeys(out))


def suggest(program, method, conditions, most=3):
    """(言い足りない例 Gap か None, 足す条件の一覧（式の文字と式）, 足したあとにも残る例か None)。"""
    if not method.results:
        return None, [], None
    found = runs(program, method)
    left = gaps(program, method, conditions, found)
    if not left:
        return None, [], None
    example, table = left[0], keywords.load()
    pool = []
    for text in shapes(program, method):
        expr = Parser(text, table).expr()
        try:
            if all(Evaluator(program, 5_000).holds([expr], {**args, **real}) for args, real in found):
                pool.append((text, expr))
        except (Budget, TypeError):
            continue

    def removes(expr, g):
        try:
            return not Evaluator(program, 5_000).holds([expr], {**g.args, **g.other})
        except Budget:
            return False
    chosen = []
    while left and len(chosen) < most:
        ranked = [(sum(removes(e, g) for g in left), -len(text), -n, text, e) for n, (text, e) in enumerate(pool)]
        count, _, _, text, expr = max(ranked, key=lambda x: x[:3], default=(0, 0, 0, "", None))
        if not count:
            break
        chosen.append((text, expr))
        left = [g for g in left if not removes(expr, g)]
        left = left or gaps(program, method, [*conditions, *[e for _, e in chosen]], found, seed=len(chosen))
    for x in list(chosen):                                    # あとから足したもので要らなくなった条件は外す
        rest = [y for y in chosen if y is not x]
        if rest and not left and not any(gaps(program, method, [*conditions, *[e for _, e in rest]], found, seed) for seed in (0, 7)):
            chosen = rest
    return example, separate([e for _, e in chosen]), left[0] if left else None


def separate(conditions):
    """「と」でつないだ条件をばらばらにして、同じものと、x < y があるときの x <= y を除く。"""
    out = {}
    for e in conditions:
        for x in parts(e):
            out.setdefault(unparse(x), x)
    return [(text, x) for text, x in out.items() if not (" <= " in text and text.replace(" <= ", " < ") in out)]
