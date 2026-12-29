"""プログラムについての問いに、Logi で答える（試作）。

  python -m logilang.trial ask ファイル.logi 問い.txt

問いは、文法書 §4 の疑問文（文末の `ka?`）で書く。答えの文にも印が付き、`pulonu`（証明済み）は、答える側の道具が検証器に尋ねて
証明できたときだけ付く。答え方は4つ。
  jesu, 文 pulonu.        いつも成り立つ、と証明できた
  no, 反対の文 pulonu.    いつも成り立たない、と証明できた
  ipu 値, 文. ipu 値, 反対の文.   場合による。動かして見つけた、両方の例を言う
  mi no mo.               分からない
証明できた答えには、`pikosu`（なぜなら）で、段落の仮定のうち、その証明に本当に要るものだけを付ける。1つ外して証明し直し、通らなくなるものが、要るもの。
"""

import re
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from fractions import Fraction

from .. import syntax as s
from ..errors import Pos
from . import nihongo, sentence, speech

QUESTION = re.compile(r"\s+ka\s*$")


@dataclass
class Answer:
    question: object                             # speech.Spoken
    kind: str                                    # yes / no / both / unknown
    said: list = field(default_factory=list)     # [(文, 印の状態)]。どれも、ここで確かめたもの
    because: list = field(default_factory=list)  # 証明に要る仮定（文）
    spare: list = field(default_factory=list)    # 要らない仮定（文）
    why: str = ""                                # 日本語の説明


def literal(v):
    """値 → 式。"""
    at = Pos(0, 0)
    if isinstance(v, bool):
        return s.Bool(v, at)
    if isinstance(v, tuple):
        return s.Text("".join(v), at) if v and isinstance(v[0], str) else s.Array([literal(x) for x in v], at)
    if isinstance(v, str):
        return s.Char(v, at)
    if isinstance(v, Fraction):
        top = s.Real(f"{abs(v.numerator)}.0", at)
        out = top if v.denominator == 1 else s.Binary("/", top, s.Real(f"{v.denominator}.0", at), at)
        return s.Unary("-", out, at) if v < 0 else out
    return s.Num(str(v), at) if v >= 0 else s.Unary("-", s.Num(str(-v), at), at)


def given_values(method, args):
    """「引数がこの値なら」の、「なら」の前。引数がなければ None。"""
    parts = [sentence.write(s.Name(p.name, Pos(0, 0)) if v is True else s.Unary("!", s.Name(p.name, Pos(0, 0)), Pos(0, 0)) if v is False else
                            s.Compare([s.Name(p.name, Pos(0, 0)), literal(v)], [("==", Pos(0, 0))], Pos(0, 0)))
             for p, v in zip(method.params, args)]
    return " e ".join(parts) or None


def paragraphs(spoken):
    """[(手順, 仮定の文, 問い)]。仮定は、同じ段落（名前の行から次の名前の行まで）の、前に書いたものも後に書いたものも使う。"""
    out = []
    for x in spoken:
        x.asked = x.claim is None and QUESTION.search(x.text) is not None and x.text != "ka"
    for name in dict.fromkeys(x.method for x in spoken if x.asked):
        mine = [x for x in spoken if x.method == name]
        out.append((name, [x.text for x in mine if x.claim == "assumed"], [x for x in mine if x.asked]))
    return out


def ask(program, table, source, words):
    """問いごとの Answer。"""
    spoken = speech.split(source, words)
    methods = {m.name: m for m in program.items if isinstance(m, s.Method)}

    def judged(name, assumed, *texts, search=True):
        text = "\n".join([f"{name}:", *[f"{x} {words['assumed']}." for x in assumed], *[f"{x} {words['proven']}." for x in texts]])
        return [x for x in speech.judge(program, table, text, words, search) if x.claim == "proven"]

    def fine(x):
        return x.status in ("proven", "assumed") or bool(x.line)

    def reason(name, assumed, text, status):
        """1つずつ外して、なくても証明できる仮定を除く。残ったものは、どれも外せない。"""
        kept = list(assumed)
        for x in reversed(assumed):
            less = [y for y in kept if y is not x]
            [found] = judged(name, less, text)
            if fine(found) and found.status in (status, "unchecked"):
                kept = less
        return kept, [x for x in assumed if x not in kept]

    def reply(job):
        name, assumed, x = job
        text = QUESTION.sub("", x.text)
        if name not in methods:
            return Answer(x, "unknown", why=f"「{name}」という手順がない" if name else "どの手順の話か分からない（「名前:」の行がない）")
        plain = speech.Spoken(text, Pos(1, 1), name, None, (0, 0))
        speech.link(plain, text, program, table, speech.pronouns())
        if plain.expr is None:
            return Answer(x, "unknown", why=plain.why)
        try:
            opposite = sentence.write_all(sentence.negated(speech.plain(plain.expr)))
        except sentence.NotSayable:
            opposite = []
        yes, *no = judged(name, assumed, text, *(opposite if len(opposite) == 1 else []))
        for kind, found in (("yes", yes), *(("no", n) for n in no)):
            if fine(found):
                status = "assumed" if found.status == "assumed" else "proven"
                because, spare = reason(name, assumed, found.text, found.status)
                why = "" if not found.line else "契約には書いていないが、足して検証すると通る"
                return Answer(x, kind, [(found.text, status)], because, spare, why)
        found = []
        for text_, tried, other in ((opposite[0] if no else None, yes, False), (text, no[0] if no else None, True)):
            if tried is None or tried.example is None or text_ is None:
                continue
            try:
                values = given_values(methods[name], tried.example)
            except sentence.NotSayable:
                continue
            found.append((f"ipu {values}, {text_}" if values else text_, "unchecked"))
        if found:                                                                            # 値を決めた文なら、証明できることが多い
            checked = judged(name, assumed, *[t for t, _ in found], search=False)
            found = [(t, "proven" if fine(c) and c.status != "assumed" else "assumed" if fine(c) else "unchecked") for (t, _), c in zip(found, checked)]
        if len(found) == 2:
            return Answer(x, "both", found[::-1], why="場合による。どちらの例も、動かして見つけた")
        if yes.example is not None and found:
            return Answer(x, "sometimes", found, why="いつも成り立つわけではない。成り立つ例は見つかっていない")
        return Answer(x, "unknown", why=yes.why)
    jobs = [(name, assumed, x) for name, assumed, asked in paragraphs(spoken) for x in asked]
    with ThreadPoolExecutor(2) as pool:
        return list(pool.map(reply, jobs))


def in_japanese(answer, program, table):
    """答えを日本語で言う行。読み返せない文は、「上の文のとおり」とする。"""
    def back(text):
        x = speech.Spoken(text, Pos(1, 1), answer.question.method, None, (0, 0))
        speech.link(x, text, program, table, speech.pronouns())
        return nihongo.say(speech.plain(x.expr)) if x.expr is not None else "上の文のとおり"
    first = {"yes": "はい。", "no": "いいえ。", "sometimes": "いつもではない。", "both": "場合による。"}.get(answer.kind, "分からない。")
    sure = lambda status: "［動かして見つけた例］" if status == "unchecked" else f"［{nihongo.SURE[status]}］"      # noqa: E731
    said = [f"{back(text)}。{sure(status)}" for text, status in answer.said]
    lines = [f"  → {first}{said[0]}"] if answer.kind in ("yes", "no") else [f"  → {first}", *(f"     {x}" for x in said)]
    return lines + ([f"     なぜなら: {'、かつ、'.join(back(x) for x in answer.because)}。［仮定］"] if answer.kind in ("yes", "no") and answer.because else [])


def show(answer, words):
    """答えの文章。// のあとは日本語の説明。"""
    lines = [f"{answer.question.text}?"]
    first = {"yes": "jesu, ", "no": "no, ", "sometimes": "no, "}.get(answer.kind, "")
    lines += [f"  {first if n == 0 else ''}{text} {words[status]}." for n, (text, status) in enumerate(answer.said)] or [f"  mi no mo {words['unchecked']}."]
    if answer.kind in ("yes", "no") and answer.because:
        lines.append(f"  pikosu {' e '.join(answer.because)} {words['assumed']}." if not any(x.startswith("ipu ") or x.startswith("pote ") for x in answer.because)
                     else "\n".join(f"  pikosu {x} {words['assumed']}." for x in answer.because))
    if answer.spare:
        lines.append("  // この答えに要らない仮定: " + "、".join(answer.spare))
    if answer.why:
        lines.append(f"  // {answer.why}")
    return "\n".join(lines)
