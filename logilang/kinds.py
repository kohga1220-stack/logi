"""自分で作る型（sola）の、型の書き表し方と値。

型は文字列で持つ。自分で作った型は「@名前<中の型, …>」。@ は、どの型でもよいところの名前と見分けるための印。
"""

import re
from dataclasses import dataclass

from . import syntax as s

known = {}      # 型の名前 → s.Data。いま調べているプログラムのもの（register が入れかえる）


@dataclass(frozen=True)
class Value:
    """自分で作った型の値。"""
    form: str
    parts: tuple


def register(program):
    known.clear()
    known.update({d.name: d for d in program.types})


def split(type_):
    """@名前<a, b> → (名前, [a, b])。"""
    m = re.fullmatch(r"@(\w+)(?:<(.*)>)?", type_)
    out, depth, last = [], 0, ""
    for c in m.group(2) or "":
        depth += (c == "<") - (c == ">")
        if c == "," and not depth:
            out.append(last.strip())
            last = ""
        else:
            last += c
    return m.group(1), out + [last.strip()] * bool(last.strip())


def made(name, inner):
    return f"@{name}" + (f"<{', '.join(inner)}>" if inner else "")


def filled(type_, found):
    """「どの型でもよい」のところに、found の型を入れる。@ のついた名前は、自分で作った型なので変えない。"""
    return re.sub(r"(?<![@\w])\w+", lambda m: found.get(m.group(), m.group()), type_)


def spell(type_, table):
    """型の、ソースでの書き方。"""
    return re.sub(r"@?\w+", lambda m: m.group()[1:] if m.group()[0] == "@" else table.get(m.group(), m.group()) if m.group() in ("seq", "int", "bool", "char", "real") else m.group(), type_)


def forms(type_):
    """型の、それぞれの形と、その部分の型。[(s.Form, [型])]"""
    name, inner = split(type_)
    d = known[name]
    found = dict(zip(d.generic, inner))
    return [(f, [filled(p.type, found) for p in f.params]) for f in d.forms]


def within(type_, seen=()):
    """型と、その中（形の部分も）に出てくる型の名前すべて。"""
    out = set(re.findall(r"@?\w+", type_))
    for t in {t for t in out if t[0] == "@"} - set(seen):
        if t[1:] in known:
            out |= {x for f in known[t[1:]].forms for p in f.params for x in within(p.type, (*seen, t))}
    return out


def small(type_, least, room=2):
    """部分がどれも最小の値の、入れ子の深さ room までの値を、浅いものから。least(型) は、中の型の小さな値の一覧。"""
    from itertools import islice, product
    out = []
    for f, types in forms(type_):
        if any(t[0] == "@" and split(t)[0] in known for t in types) and room <= 0:
            continue
        lists = [small(t, least, room - 1)[:12] if t[0] == "@" else list(least(t))[:3] for t in types]
        out += [Value(f.name, x) for x in islice(product(*lists), 60)]
    return out


def random_value(type_, r, inner, room=4):
    """でたらめな値。inner(型) は、中の型のでたらめな値。"""
    choices = forms(type_)
    flat = [c for c in choices if not any(t[0] == "@" for t in c[1])]
    f, types = r.choice(choices if room > 0 and (r.random() < 0.8 or not flat) else flat or choices)
    return Value(f.name, tuple(random_value(t, r, inner, room - 1) if t[0] == "@" else inner(t) for t in types))


def part(value, name):
    """値の中の部分。その名前のない形なら None。"""
    for d in known.values():
        for f in d.forms:
            if f.name == value.form:
                return next((v for p, v in zip(f.params, value.parts) if p.name == name), None)
    return None


def form(name):
    """(型, 形)。なければ None。"""
    return next(((d, f) for d in known.values() for f in d.forms if f.name == name), None)


def field_of(type_, name):
    """型の部分 name の型。なければ None。"""
    return next((t for f, types in forms(type_) for p, t in zip(f.params, types) if p.name == name), None)


def recursive(type_):
    """[(形の名前, 部分の名前)]。同じ型の、もっと小さい値が入っている部分。"""
    name = split(type_)[0]
    return [(f.name, p.name) for f, types in forms(type_) for p, t in zip(f.params, types) if t[0] == "@" and split(t)[0] == name]
