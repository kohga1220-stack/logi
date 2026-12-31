"""自由な日本語の頼みごとと例から、Logi のプログラムを作る（python -m logilang.trial tanomu 頼み.txt）。

  平均点(点, 合格点)              ← なくてもよい。文章の中で使う、値の呼び方
  点のうち、合格点以上のものの平均を返す。
  例: [90, 50, 70], 60 → 80

読み方の候補を全部作り（tanomi.py）、例に合うものを残す。残った読み方で答えが分かれるなら、作らずに、分かれる入力を見せて尋ねる。
証明するのは、「どの入力でも、途中で止まらず、答えが1つに決まる」こと。頼みごとを正しく読めたかは証明できないので、作ったものを日本語で言い返す（iikaesu.py）。
"""

import ast
import re
from dataclasses import dataclass, field

from ..errors import LogiError
from ..evaluate import Evaluator
from . import complete, iikaesu, tanomi
from . import keisan as k
from .parser import parse

NAME = "tano_leta"                                                  # 頼んだ結果
HEAD = re.compile(r"^\s*([^\s()（）、。]+)\s*[(（]([^()（）]*)[)）]\s*[:：]?\s*$")
EXAMPLE = re.compile(r"^\s*(?:例\s*\d*\s*[:：]?|たとえば[、:：]?)\s*(.+?)\s*(?:→|=>|->|⇒|➞|のとき|なら)、?\s*(.+?)。?\s*$")
WORD = re.compile(r"^[ptkmnslwj]?[aiueo](?:_?[ptkmnslwj]?[aiueo])*$")
KINDS = {"int": "numa", "seq<int>": "numa_nu", "seq<char>": "kala", "bool": "pemi", "char": "ele"}


@dataclass
class Made:
    source: str = ""                          # できたプログラム。空なら、作れなかった
    notes: list = field(default_factory=list)      # 人に見せる行
    ok: bool = False                          # 検証を通り、例とも合った
    guess: bool = False                       # 読めないところがある（推測）
    asked: object = None                      # tanomi.Asked


def value_of(text):
    """例の値。真・偽、はい・いいえ も読む。"""
    t = text.strip().translate(str.maketrans("，、［］（）「」−", ",,[]()\"\"-"))
    t = re.sub(r"(?<![\w\"'])(真|はい|true)(?![\w\"'])", "True", t)
    t = re.sub(r"(?<![\w\"'])(偽|いいえ|false)(?![\w\"'])", "False", t)
    return ast.literal_eval(t)


def split(text):
    """頼みごとの文章 → (値の呼び方か None, 文章, [(引数, 答え)], 読めなかった例)"""
    names, prose, shown, bad = None, [], [], []
    given = None
    for line in text.split("\n"):
        if (m := HEAD.match(line)) and names is None and not prose:
            names = [x.strip().split(":")[0].split("：")[0].strip() for x in re.split("[,、，]", m[2]) if x.strip()]
        elif re.match(r"^\s*(例|たとえば)", line):
            if not (m := EXAMPLE.match(line)):
                bad.append(line.strip())
                continue
            try:
                here = re.findall(r"(?:^|(?<=[,、，]))\s*([^\s\[\]\"'「」=,、，]+)\s*[=＝]", m[1])              # 「点 = [90, 50], n = 2」の、点と n
                left = re.sub(r"(?:^|(?<=[,、，]))\s*[^\s\[\]\"'「」=,、，]+\s*[=＝]\s*", "", m[1])
                left = re.sub(r"^[^\s\[\]\"'「」()（）]+[（(](.*)[）)]$", r"\1", left)
                args = value_of(f"({left},)")
                shown.append((args, value_of(m[2])))
                given = given or (here if len(here) == len(args) else None)
            except (ValueError, SyntaxError):
                bad.append(line.strip())
        elif line.strip():
            prose.append(line.strip())
    return names or given, "\n".join(prose), shown, bad


def called(names, prose, count):
    """値の呼び方。書いていなければ、文章に出てくる英字の名前（ちょうど数が合うとき）か、a, b, c。"""
    if names:
        return names
    found = list(dict.fromkeys(re.findall(r"(?<![A-Za-z0-9_「\"'])[a-z][a-z0-9_]*(?![A-Za-z0-9_」\"'])", prose)))
    return found if len(found) == count else [x for x in "abcdefg"][:count]


def logi_names(params):
    """値の呼び方 → Logi の名前。Logi の音で書けるものは、そのまま使う。"""
    out, used = {}, set()
    for n, (name, kind) in enumerate(params):
        new = name if len(name) > 2 and WORD.match(name) and name not in k.TABLE.words and name != NAME else f"{KINDS.get(kind, 'semu')}_{k.DIGITS[n + 1]}"
        while new in used:
            new += "_pa"
        used.add(new)
        out[name] = new
    return out


def renamed(e, names):
    if e.op == "var":
        return k.var(names[e.args[0]], e.type)
    return k.make(e.type, e.op, *[renamed(a, names) if isinstance(a, k.V) else a for a in e.args])


def literal(v, kind):
    """例の値 → 式。"""
    if kind == tanomi.TEXT:
        return k.text("".join(v))
    if (one := k.inner(kind)):
        return k.make(kind, "list", *[literal(x, one) for x in v])
    return k.make("bool", "bool", v) if kind == "bool" else k.num(v)


def shown_as(v):
    """値を、例に書く形で見せる。"""
    if isinstance(v, bool):
        return "真" if v else "偽"
    if isinstance(v, (tuple, list)):
        if v and all(isinstance(x, str) for x in v):
            return "「" + "".join(v) + "」" if all(len(x) == 1 for x in v) else "[" + ", ".join(f"「{x}」" for x in v) + "]"
        return "[" + ", ".join(map(shown_as, v)) + "]"
    return f"「{v}」" if isinstance(v, str) else str(v)


def with_type(v, kind):
    """「」 と [] を、型で言い分ける。"""
    if kind == tanomi.TEXT:
        return "「" + "".join(v) + "」"
    return "[" + ", ".join(with_type(x, k.inner(kind)) for x in v) + "]" if k.inner(kind) else shown_as(v)


def same_on(program, body, names, params, e, cases):
    """Python の計算と、Logi の計算が、同じ答えになるか。違えば、その入力。"""
    for args in cases:
        want = tanomi.answer(e, params, args)
        if want is None:
            continue
        got = Evaluator(program, 2_000_000).value(body, {names[n]: v for (n, _), v in zip(params, args)})
        if got != want:
            return args
    return None


def make(text, verify=True):
    """頼みごと → Made。"""
    names, prose, shown, bad = split(text)
    notes = [f"例として読めない行: {x}" for x in bad]
    if not prose:
        return Made(notes=[*notes, "頼みごとの文がない。"])
    if not shown:
        return Made(notes=[*notes, "例が1つは要る。値の種類（数か、リストか、文字か）を例から決めるため。「例: [3, 1, 2] → 3」のように書く。"])
    count = len(shown[0][0])
    names = called(names, prose, count)
    if len(names) != count or any(len(a) != count for a, _ in shown):
        return Made(notes=[*notes, f"値の数が、例とそろっていない（呼び方は{len(names)}個、例は" + "・".join(str(len(a)) for a, _ in shown) + "個）。"])
    kinds = [tanomi.type_of([a[n] for a, _ in shown]) for n in range(count)]
    result = tanomi.type_of([o for _, o in shown])
    if None in kinds or result is None:
        return Made(notes=[*notes, "例の値の種類がそろっていないか、小数など、まだ使えない値がある。"])
    params = list(zip(names, kinds))
    asked = tanomi.understand(prose, params, shown, result=result, guess=True)
    if asked.expr is None:
        return Made(notes=[*notes, *why_not(asked, params, result)], asked=asked)
    e = asked.expr
    guess = bool(asked.skipped or asked.from_words)
    new = logi_names(params)
    typed = [(new[n], t) for n, t in params]
    ours = renamed(e, new)
    samples = [args for seed in range(8) for args in tanomi.inputs(params, [(tuple(map(tanomi.fixed, a)), tanomi.fixed(o)) for a, o in shown], seed)]
    asks = [x for x in dict.fromkeys(k.needed(e)) if not k.obvious(x)]
    always = [x for x in asks if all(tanomi.answer(x, params, args) is not False for args in samples)]          # なくてもよさそうな前提
    source = k.program(NAME, typed, ours, [renamed(x, new) for x in always])
    program = parse(source, k.TABLE)
    body = next(i for i in program.items if getattr(i, "name", None) == NAME).body
    if (broken := same_on(program, body, new, params, e, tanomi.inputs(params, [(tuple(map(tanomi.fixed, a)), tanomi.fixed(o)) for a, o in shown])[:60])) is not None:
        return Made(notes=[*notes, f"道具の誤り: 2つの計算が合わない（{broken}）。このプログラムは使わない。"], asked=asked)
    notes += [f"使わなかった文: {x}" for x in asked.unread]
    if asked.from_words:
        notes.append("推測: 文の並べ方が読めなかったので、出てくる語から組み立てた。下の読み返しを、必ず確かめてください。")
    elif asked.skipped:
        notes.append(f"推測: 「{asked.skipped}」が読めなかったので、飛ばした。下の読み返しを、必ず確かめてください。")
    notes.append("読み返すと: " + iikaesu.back(e))
    tell = lambda asks: ["前もって要ること: " + "、かつ、".join(iikaesu.strip(iikaesu.claim(x, {"used": set(names)})) for x in asks)] if asks else []      # noqa: E731
    asks_left = [x for x in asks if x not in always]
    named = [("名前: " + "、".join(f"{n} = {new[n]}" for n, _ in params))]
    source += "\n" + running(typed, shown)
    if not verify:
        return Made(source, notes + tell(asks_left) + named, False, guess, asked)
    outcome = complete.checked(source, k.TABLE)
    if not outcome.verdict.ok and always:                            # 要る前提だったので、書く
        source, asks_left = k.program(NAME, typed, ours) + "\n" + running(typed, shown), asks
        outcome = complete.checked(source, k.TABLE)
    asks = asks_left
    notes += tell(asks) + named
    if not outcome.verdict.ok:                                       # 例を動かすところの前提だけが証明できないことがある
        shorter = source[:source.rindex("\nmutosa puwoja")]
        if (again := complete.checked(shorter, k.TABLE)).verdict.ok:
            source, outcome = shorter, again
            notes.append("例を動かす手順は、前提を証明できなかったので、付けていない。")
    where = "前もって要ることが成り立つ、どの入力でも" if asks else "どの入力でも"
    notes.append(f"検証: {'合格。' + where + '、答えが1つに決まる。頼みごとに合うかは、読み返しで確かめてください' if outcome.verdict.ok else '不合格'}（{outcome.verdict.summary}）")
    return Made(source, notes, outcome.verdict.ok, guess, asked)


def running(typed, shown):
    """例を順に動かす手順。"""
    w = k.Writer()
    calls = [f"  mowo {NAME}({', '.join(w.write(literal(v, t)) for v, (_, t) in zip(args, typed))});" for args, _ in shown]
    return "mutosa puwoja() {\n" + "\n".join(calls) + "\n}\n"


def why_not(asked, params, result):
    """作れなかったわけ。"""
    if asked.parted:
        args, one, other = asked.parted
        given = "、".join(f"{n} = {with_type(v, t)}" for (n, t), v in zip(params, args))
        return ["2通りに読めて、答えが分かれるので、作らない。どちらが正しいかを、例として1行足してください。",
                f"  例: {', '.join(with_type(v, t) for v, (_, t) in zip(args, params))} → {with_type(one, result)}", f"  例: {', '.join(with_type(v, t) for v, (_, t) in zip(args, params))} → {with_type(other, result)}", f"  （{given} のときの答えが違う）"]
    if "例と合う" in asked.why:
        return ["文は読めたが、例と合わない。文か例のどちらかを、確かめてください。"]
    return [asked.why + "。短く言いかえるか、「〜の合計」「〜だけを残す」のような形にすると、読めることがある。", *[f"  読めなかった文: {x}" for x in asked.unread]]


__all__ = ["LogiError", "Made", "make"]
