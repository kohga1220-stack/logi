"""TIP（帰納法の証明の問題集。Claessen ら, 2015）の問題を、機械的に logilang のソースに直して測る（手で回す道具）。

  python tests/tip_import.py count フォルダ                 # 直せる問題の数と、直せない理由（組ごと）
  python tests/tip_import.py one   ファイル [alone|given]   # 1問だけ。できたソースも出す
  python tests/tip_import.py run   フォルダ 組 番号 分ける数 出力.jsonl [測り方…]     # 組: fix / final

問題は https://github.com/tip-org/benchmarks の benchmarks/isaplanner と benchmarks/prod（このリポジトリには入れていない）。
規則は logilang/trial/LOG.md の24巡目、番号ごとの結果は tests/tip_results.csv。
"""

import hashlib
import itertools
import json
import os
import re
import signal
import subprocess
import sys
import time
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from logilang import keywords, kinds, to_dafny                     # noqa: E402
from logilang import syntax as s                                   # noqa: E402
from logilang.errors import LogiError, Pos                         # noqa: E402
from logilang.parser import parse                                  # noqa: E402
from logilang.trial import complete, sentence, speech              # noqa: E402
from logilang.unparse import unparse                               # noqa: E402

TABLE = keywords.load()
P = Pos(0, 0)
LIMIT = 600


class Unsupported(Exception):
    """この言語では書けない。"""


def read(text):
    """S式 → 入れ子の一覧。"""
    out, stack = [], []
    for t in re.findall(r"\(|\)|[^\s()]+", re.sub(r";[^\n]*", "", text)):
        if t == "(":
            stack.append([])
        else:
            if t == ")":
                t = stack.pop()
            (stack[-1] if stack else out).append(t)
    return out


def swap(e, by):
    """名前を式に置きかえる。"""
    if isinstance(e, s.Name):
        return by.get(e.name, e)
    if isinstance(e, list):
        return [swap(x, by) for x in e]
    if hasattr(e, "__dataclass_fields__") and not isinstance(e, Pos):
        return type(e)(**{f: swap(v, by) if isinstance(v := getattr(e, f), list) and f != "ops" or hasattr(v, "__dataclass_fields__") else v for f in e.__dataclass_fields__})
    return e


class Problem:
    def __init__(self, text):
        taken = sentence.RESERVED | speech.pronouns() | set(TABLE.values()) | set(keywords.load_marks().values())
        syllables = ["".join(p) for p in itertools.product("ptkmnslwj", "aeiou")]
        self.free = (w for w in ("".join(p) for p in itertools.product(syllables, syllables)) if w not in taken)
        self.words, self.types, self.forms, self.functions, self.goal = {}, {}, {}, {}, None
        self.out, self.datas = [], []
        for x in read(text):
            self.command(x)

    def word(self, kind, name):
        return self.words.setdefault((kind, name), None) or self.words.__setitem__((kind, name), next(self.free)) or self.words[kind, name]

    def command(self, x):
        head = x[0]
        if head == "declare-datatype":
            self.datatype(x[1], x[2])
        elif head == "declare-datatypes":
            for (name, _), body in zip(x[1], x[2]):
                self.types[name] = None
            for (name, _), body in zip(x[1], x[2]):
                self.datatype(name, body)
        elif head in ("define-fun", "define-fun-rec"):
            self.function(x[1], x[2:])
        elif head == "define-funs-rec":
            for sign, body in zip(x[1], x[2]):
                self.function(sign[0], [*sign[1:], body])
        elif head == "prove":
            self.goal = x[1]
        else:
            raise Unsupported(head)

    def type(self, t, generic):
        if isinstance(t, str):
            if t in generic:
                return generic[t]
            if t in ("Int", "Bool", "Real"):
                return {"Int": "int", "Bool": "bool", "Real": "real"}[t]
            if t not in self.types:
                raise Unsupported(f"型 {t}")
            return f"@{self.word('type', t)}"
        if t[0] not in self.types:
            raise Unsupported("関数の型" if t[0] == "=>" else f"型 {t[0]}")
        return kinds.made(self.word("type", t[0]), [self.type(x, generic) for x in t[1:]])

    def spell(self, t):
        if t[0] == "@":
            name, inner = kinds.split(t)
            return name + (f"<{', '.join(map(self.spell, inner))}>" if inner else "")
        return TABLE.get(t, t)

    def datatype(self, name, body):
        generic = {}
        if body[0] == "par":
            generic = {g: self.word(f"in {name}", g) for g in body[1]}
            body = body[2]
        self.types[name] = body
        forms = []
        for form in body:
            form = [form] if isinstance(form, str) else form
            fields = [(self.word("part", f), self.type(t, generic)) for f, t in form[1:]]
            self.forms[form[0]] = name, [f for f, _ in fields], len(body)
            forms.append(self.word("form", form[0]) + (f"({', '.join(f'{f}: {self.spell(t)}' for f, t in fields)})" if fields else ""))
        self.datas.append(f"{TABLE['datatype']} {self.word('type', name)}" + (f"<{', '.join(generic.values())}>" if generic else "") + f" = {' | '.join(forms)};")

    def function(self, name, rest):
        generic, (params, result, body) = (rest[0][1], [*rest[0][2], rest[1]]) if rest[0] and rest[0][0] == "par" else ([], rest)
        me = self.word("function", name)
        generic = {g: self.word(f"in {name}", g) for g in generic}
        self.functions[name] = me
        env, shown = {}, []
        for p, t in params:
            env[p] = s.Name(self.word(f"of {name}", p), P)
            shown.append(f"{env[p].name}: {self.spell(self.type(t, generic))}")
        out = self.spell(self.type(result, generic))
        self.out.append((f"{TABLE['function']} {me}{self.any(generic)}({', '.join(shown)}): {out}\n{{\n  ", body, env))

    def any(self, generic):
        return f"<{', '.join(generic.values())}>" if generic else ""

    def e(self, x, env):
        if isinstance(x, str):
            if x in env:
                return env[x]
            if x in ("true", "false"):
                return s.Bool(x == "true", P)
            if x in self.forms:
                return s.Make(self.word("form", x), [], P)
            if x in self.functions:
                return s.Call(self.functions[x], [], P)
            if re.fullmatch(r"\d+", x):
                return s.Num(x, P)
            raise Unsupported(f"名前 {x}")
        head = x[0]
        if head in ("_", "as"):
            return self.e(x[1], env)
        if isinstance(head, list) and head[0] in ("_", "as"):                      # ((_ cons a) x y)
            return self.e([head[1], *x[1:]], env)
        if head in ("lambda", "@", "forall", "exists"):
            raise Unsupported("関数の値" if head in ("lambda", "@") else "中の「すべての」")
        if head == "match":
            return self.match(x, env)
        if head == "let":
            return self.e(x[2], {**env, **{n: self.e(v, env) for n, v in x[1]}})
        args = [self.e(a, env) for a in x[1:]]
        if head == "ite":
            return s.IfExpr(*args, P)
        if head == "not":
            return s.Unary("!", args[0], P)
        if head in ("and", "or", "=>"):
            op = {"and": "&&", "or": "||", "=>": "==>"}[head]
            out = args[-1]
            for a in reversed(args[:-1]):
                out = s.Binary(op, a, out, P)
            return out
        if head in ("=", "distinct", "<", "<=", ">", ">="):
            if len(args) != 2:
                raise Unsupported("3つ以上の比較")
            return s.Compare(args, [({"=": "==", "distinct": "!="}.get(head, head), P)], P)
        if head in ("+", "-", "*", "div", "mod"):
            if len(args) == 1:
                return s.Unary("-", args[0], P)
            return s.Binary({"div": "/", "mod": "%"}.get(head, head), *args, P)
        if head in self.forms:
            return s.Make(self.word("form", head), args, P)
        if head in self.functions:
            return s.Call(self.functions[head], args, P)
        raise Unsupported(f"名前 {head}")

    def match(self, x, env):
        value, out = self.e(x[1], env), None
        cases = x[2] if len(x) == 3 and isinstance(x[2][0], list) else x[2:]
        for i, (pattern, body) in reversed(list(enumerate(cases))):
            if pattern == "_" or isinstance(pattern, str) and pattern not in self.forms:
                inner, test = ({} if pattern == "_" else {pattern: value}), None
            else:
                form, *names = [pattern] if isinstance(pattern, str) else pattern
                _, fields, many = self.forms[form]
                inner = {n: s.Part(value, f, P) for n, f in zip(names, fields)}
                test = s.Is(value, self.word("form", form), P) if many > 1 else None
            e = self.e(body, {**env, **inner})
            out = e if out is None or test is None else s.IfExpr(test, e, out, P)
        return out

    def source(self):
        generic, goal = self.goal[1:] if self.goal[0] == "par" else ([], self.goal)
        generic = {g: self.word("in goal", g) for g in generic}
        env, shown, needs = {}, [], []
        while goal[0] == "forall":
            for p, t in goal[1]:
                env[p] = s.Name(self.word("of goal", p), P)
                shown.append(f"{env[p].name}: {self.spell(self.type(t, generic))}")
            goal = goal[2]
        while goal[0] == "=>":
            needs += goal[1:-1]
            goal = goal[-1]
        text = [*self.datas]
        for head, body, inner in self.out:
            text.append(head + unparse(self.e(body, inner), TABLE) + "\n}")
        clauses = [f"  {TABLE['requires']} {unparse(self.e(n, env), TABLE)}" for n in needs] + [f"  {TABLE['ensures']} {unparse(self.e(goal, env), TABLE)}"]
        text.append("\n".join([f"{TABLE['method']} {self.word('goal', '')}{self.any(generic)}({', '.join(shown)})", *clauses, "{", "}"]))
        return "\n\n".join(text) + "\n"


def convert(text):
    out = Problem(text).source()
    to_dafny.translate(parse(out, TABLE), TABLE)
    return out


def side(path):
    return "fix" if hashlib.sha256(Path(path).read_bytes()).hexdigest()[0] in "01234567" else "final"


def measure(path, way):
    source = convert(Path(path).read_text())
    try:
        if way == "alone":
            outcome = complete.checked(source, TABLE)
            return outcome.verdict.ok, outcome.verdict.summary, source
        made, _, outcome = complete.complete(source, "", TABLE, keywords.load_marks())
        kept = [x for x in source.split("\n") if x.strip() and x.strip() not in "{}"]
        if not all(x in made.split("\n") for x in kept):                              # 文も関数も、1行も変えていないこと
            return False, "もとの行が変わっている", made
        return outcome.verdict.ok, outcome.verdict.summary, made
    except LogiError as e:
        return False, f"誤り: {e.message}", source


def bounded(path, way):
    start = time.monotonic()
    p = subprocess.Popen([sys.executable, __file__, "one", str(path), way, "json"], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True, start_new_session=True)
    try:
        out = p.communicate(timeout=LIMIT)[0].strip().split("\n")[-1]
        row = json.loads(out) if out.startswith("{") else {"ok": False, "why": "道具が落ちた"}
    except subprocess.TimeoutExpired:
        os.killpg(p.pid, signal.SIGKILL)
        row = {"ok": False, "why": "時間切れ"}
    return {"id": Path(path).stem, "way": way, **row, "seconds": round(time.monotonic() - start)}


def main():
    how, *rest = sys.argv[1:]
    if how == "one":
        ok, why, made = measure(rest[0], rest[1] if rest[1:] else "given")
        return print(json.dumps({"ok": ok, "why": why}, ensure_ascii=False) if rest[2:] else f"{made}\n{'通った' if ok else '通らない'}: {why}")
    paths, why, good = sorted(Path(rest[0]).glob("*_*.smt2")), {"fix": Counter(), "final": Counter()}, []
    for p in paths:
        try:
            convert(p.read_text())
            good.append(p)
            why[side(p)]["測る"] += 1
        except (Unsupported, LogiError) as e:
            why[side(p)][str(e)[:60]] += 1
    if how == "count":
        for group, c in why.items():
            print(group, *[f"  {n}\t{k}" for k, n in c.most_common()], sep="\n")
        return None
    group, n, of, out, *ways = rest[1:]
    mine = [(p, w) for p in good if side(p) == group for w in ways or ("alone", "given")]
    done = {(r["id"], r["way"]) for r in map(json.loads, Path(out).read_text().splitlines())} if Path(out).exists() else set()
    for p, w in mine[int(n)::int(of)]:
        if (p.stem, w) not in done:
            with open(out, "a", encoding="utf-8") as f:
                f.write(json.dumps(bounded(p, w), ensure_ascii=False) + "\n")


if __name__ == "__main__":
    main()
