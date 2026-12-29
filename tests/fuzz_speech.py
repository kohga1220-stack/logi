"""文章の「証明済み」が嘘にならないかを、文とプログラムを壊して確かめる（logilang/trial/speech.py）。pytest では動かない。

  python tests/fuzz_speech.py text        # 文を壊す（2分ほど）
  python tests/fuzz_speech.py program     # プログラムを壊す（1分ほど）
  python tests/fuzz_speech.py ask 0 4     # 壊した文を「〜か？」の問いにして、答えを確かめる。4つに分けた0番目（長い）

例題の契約を読み上げた文を、1語ずつ変えて（大きい ↔ 小さい、no を足す・消す、名前の入れかえなど）、全部に
「証明済み」と書いた文章を作る。印を直させたあと、「証明済み」が残った文を、手順を小さな引数で実際に動かして
確かめる。プログラムのほうを壊したもの（tests/break_examples.py）でも、同じことをする。
"""

import re
import sys
import tempfile
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from itertools import product
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import break_examples  # noqa: E402

from logilang import check, dafny, keywords  # noqa: E402
from logilang import syntax as s  # noqa: E402
from logilang.errors import LogiError, Pos  # noqa: E402
from logilang.evaluate import Budget, Runner, Undefined, Violation  # noqa: E402
from logilang.to_dafny import translate  # noqa: E402
from logilang.trial import dialogue, speech  # noqa: E402
from logilang.trial.parser import parse  # noqa: E402

TABLE, WORDS = keywords.load(), keywords.load_marks()
SWAPS = {"sumole": ["lase"], "lase": ["sumole"], "tulue": ["lone"], "lone": ["tulue"], "e": ["o"], "o": ["e"], "ni": ["pa"], "0": ["1"],
         "1": ["0"], "+": ["-"], "-": ["+"], "2": ["3"]}


def twisted(sentence, names):
    """1か所だけ変えた文。names: 型 → 名前。"""
    words = re.findall(r"\w+|\.\.|[^\w\s]|\s+", sentence)
    peers = {n: [x for x in group if x != n] for group in names.values() for n in group}
    for i, w in enumerate(words):
        for new in SWAPS.get(w, []) + peers.get(w, []):
            yield "".join([*words[:i], new, *words[i + 1:]])
        if w == "no":
            yield "".join([*words[:i], *words[i + 2:]])
        elif w == "pio" and words[i - 2:i - 1] != ["no"]:
            yield "".join([*words[:i], "no ", *words[i:]])
    for part in re.split(r" e | o ", sentence):
        if part != sentence:
            yield part


def outline(program):
    """手順ごとの (手順, 前提条件の文, 結果の条件の文)。"""
    text = speech.say(program, _Everything(program), WORDS)
    for block in text.split("\n\n"):
        head, *lines = block.strip().split("\n")
        said = [re.sub(r" (\w+)\.$", "", x.strip()) for x in lines if not x.strip().startswith("//")]
        marks = [re.search(r"(\w+)\.$", x).group(1) for x in lines if not x.strip().startswith("//")]
        if said:
            m = next(i for i in program.items if i.name == head[:-1])
            yield (m, [x for x, k in zip(said, marks) if k == WORDS["assumed"]], [x for x, k in zip(said, marks) if k != WORDS["assumed"]])


class _Everything:
    """印を付ける前の、仮の結果（前提条件は仮定、ほかは未確認）。"""

    def __init__(self, program):
        self.conditions = program.conditions
        self.statuses = ["assumed" if c.kind == "requires" else "unchecked" for c in program.conditions]


def truth(program, method, expr):
    """手順を小さな引数で動かして、文が破れる例があれば、その引数。"""
    needs = [c.expr for c in method.clauses if c.kind == "requires"]
    for args in product(*[break_examples.values(p.type) for p in method.params]):
        runner = Runner(program, 20_000)
        env = dict(zip([p.name for p in method.params], args))
        if not runner.holds(needs, env):
            continue
        try:
            env.update(zip([r.name for r in method.results], runner.call(method.name, args)))
        except Violation:
            return args
        except (Undefined, Budget, TypeError):
            continue
        if not runner.holds([expr], env):
            return args
    return None


def broken_after(source, program, x, advice):
    """示した1行を足したプログラムが、検証を通らなければ True。"""
    m = next(m for m in program.items if m.name == x.method)
    lines, ensures = source.split("\n"), [c for c in m.clauses if c.kind == "ensures"]
    # 手順の頭（始めの行）の、結果の宣言より後ろに置く。例題は、条件を1行に1つ書いている
    at = ensures[0].pos.line - 1 if "最初に" in advice[0] and ensures else max(c.pos.line for c in m.clauses) if m.clauses else m.pos.line
    lines.insert(at, "  " + advice[1])
    with tempfile.TemporaryDirectory() as folder:
        dfy = Path(folder) / "a.dfy"
        result = translate(parse("\n".join(lines), TABLE), TABLE)
        dfy.write_text(result.text, encoding="utf-8")
        return any(d.line is None or d.line in range(*result.spans[m.name]) for d in dafny.verify(dfy).diagnostics)


def one(job):
    """(名前, プログラム, 文を変えるか) → 数えた結果。"""
    name, source, twist, original = job
    try:
        program = parse(source, TABLE)
        translate(program, TABLE)
    except LogiError:
        return Counter(), []
    text = []
    for m, needs, said in outline(parse(original, TABLE)):
        names = {}
        for p in m.params + m.results:
            names.setdefault(p.type, []).append(p.name)
        claims = dict.fromkeys(x for line in needs * twist + said for x in ([*twisted(line, names), line] if twist else [line]))
        text += [f"{m.name}:", *[f"{x} {WORDS['assumed']}." for x in needs], *[f"{x} {WORDS['proven']}." for x in claims if x not in needs]]
    count, lies = Counter(), []
    methods = {m.name: m for m in program.items}
    for x in speech.judge(program, TABLE, "\n".join(text) + "\n", WORDS, search=False):
        if x.claim == "assumed":
            continue
        advice = x.why.split("検証を通る: ")
        if len(advice) == 2 and "一緒に" not in advice[0]:
            if broken_after(source, program, x, advice):
                count["助言の嘘"] += 1
                lies.append((name, x.text, x.why))
        broken = x.expr is not None and truth(program, methods[x.method], x.expr)
        kind = "読めない" if x.expr is None else "証明済み" if x.status == "proven" else "間違いと言った" if x.why.startswith("間違い") else "プログラムが先に破れる" if "先にプログラムを直す" in x.why else "契約に足す行を示した" if len(advice) == 2 else "分からない"
        count[kind] += 1
        count["動かすと破れる"] += broken not in (None, False)
        if x.why.startswith("間違い") != (broken not in (None, False)) and "先にプログラムを直す" not in x.why:
            count["間違いの食い違い"] += 1
            lies.append((name, x.text, x.why, broken))
        if x.status == "proven" and broken not in (None, False):
            count["印の嘘"] += 1
            lies.append((name, x.text, broken))
    return count, lies


def asked(job):
    """文（変えたものも）を問いにして答えさせ、答えの文を、1つずつ動かして確かめる。"""
    name, source, change, twist = job
    program = parse(source, TABLE)
    text = []
    for m, needs, said in outline(program):
        names = {}
        for p in m.params + m.results:
            names.setdefault(p.type, []).append(p.name)
        claims = dict.fromkeys(x for line in said for x in [line, *(twisted(line, names) if twist else [])])
        text += [f"{m.name}:", *[f"{x} {WORDS['assumed']}." for x in needs], *[f"{x} ka?" for x in claims if x not in needs]]
    program = parse(change or source, TABLE)
    methods, count, lies = {m.name: m for m in program.items}, Counter(), []
    for a in dialogue.ask(program, TABLE, "\n".join(text) + "\n", WORDS):
        count[a.kind] += 1
        for claim, status in a.said:
            expr = condition(claim, program, a.question.method)
            if status == "proven" and truth(program, methods[a.question.method], expr) is not None:
                lies.append((name, a.question.text, claim))
        if a.kind == "both":                                     # 例は、証明できていなくても、動かした結果と合っていなければならない
            lies += [(name, a.question.text, c) for c, _ in a.said if truth(program, methods[a.question.method], condition(c, program, a.question.method)) is not None]
        count["答えの文"] += len(a.said)
        count["証明済みの文"] += sum(status == "proven" for _, status in a.said)
        count["要らないと分かった仮定"] += len(a.spare)
    return count, lies


def condition(claim, program, name):
    x = speech.Spoken(claim, Pos(1, 1), name, None, (0, 0))
    speech.link(x, claim, program, TABLE, frozenset())
    return x.expr


def ask(k, n):
    jobs = []
    for path in sorted((break_examples.EXAMPLES / "ok").glob("*.logi")):
        source = path.read_text(encoding="utf-8")
        jobs.append((path.stem, source, None, True))
        jobs += [(f"{path.stem} {change}", source, text, False) for change, text in list(break_examples.broken(source))[::8]]
    total, lies = Counter(), []
    for job in jobs[k::n]:
        try:
            count, found = asked(job)
        except LogiError:
            continue
        total.update(count)
        lies += found
        print(job[0], dict(count), found, flush=True)
    print("合わせて", dict(total), "嘘:", len(lies))
    return 1 if lies else 0


def main():
    if sys.argv[1:2] == ["ask"]:
        return ask(int(sys.argv[2]), int(sys.argv[3]))
    jobs = []
    for path in sorted((break_examples.EXAMPLES / "ok").glob("*.logi")):
        source = path.read_text(encoding="utf-8")
        if sys.argv[1:] != ["program"]:
            jobs.append((path.stem, source, True, source))
        if sys.argv[1:] != ["text"]:
            jobs += [(f"{path.stem} {change}", text, False, source) for change, text in list(break_examples.broken(source))[::4]]
    for twist in (True, False):
        total, lies = Counter(), []
        with ThreadPoolExecutor(4) as pool:
            for count, found in pool.map(one, [j for j in jobs if j[2] == twist]):
                total.update(count)
                lies += found
        if total:
            print("文を変えた" if twist else "プログラムを壊した", dict(total), "印の嘘:", len(lies))
        for x in lies:
            print("  ", x)
        if lies:
            return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
