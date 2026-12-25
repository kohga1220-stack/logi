"""不変条件を消したプログラムで、logilang/invariants.py が不変条件を見つけられるかを数える（手で回す道具）。

  python tests/drop_invariants.py all 0 4     # 例題の不変条件を、手順ごとに全部消す（番号、分ける数）
  python tests/drop_invariants.py one 0 4     # 例題の不変条件を、1つだけ消す（ほかの証明の行は残す）
  python tests/drop_invariants.py new 0 4     # tests/loops: 作り方を決めたあとに書いた、不変条件のないプログラム
  python tests/drop_invariants.py prose 0 4   # 結果の条件も不変条件も全部消し、結果の条件を文章で言う（例題と tests/loops）
（one のほかは、減る値（tekupo）と、配列の切り出しについての手がかり（jejo …[..k]…）も一緒に消す）
  python tests/drop_invariants.py complete 0 4   # 前提条件も消し、文章から作ったプログラムの全体が、検証を通るか
"""

import re
import sys
import time
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from logilang import invariants, keywords, to_dafny            # noqa: E402
from logilang import syntax as s                                # noqa: E402
from logilang.errors import LogiError                           # noqa: E402
from logilang.parser import parse                               # noqa: E402
from logilang.trial import parser as trial                      # noqa: E402
from logilang.trial import complete, sentence, speech                     # noqa: E402

TABLE, WORDS = keywords.load(), keywords.load_marks()


def looping(program):
    """結果の条件とくり返しのある手順。"""
    return [m for m in program.items if isinstance(m, s.Method) and any(c.kind == "ensures" for c in m.clauses)
            and any(isinstance(x, s.While) for x in invariants.inside(m.body))]


def silent(source, words, method=None):
    """words で始まる行を消したもの（行の数は変えない）。method があれば、その手順の中だけ。"""
    start, end = (method.pos.line, method.end.line) if method else (0, 10**9)
    words = [*words, TABLE["decreases"]]
    gone = re.compile(rf"\s*(({'|'.join(words)})\b|{TABLE['assert']}\b.*\[\.\.)")           # 減る値と、配列の切り出しの手がかりも消す
    return "\n".join("" if start <= n <= end and gone.match(line) else line
                     for n, line in enumerate(source.split("\n"), 1))


def from_loops(stem, source, method, count):
    program = parse(silent(source, [TABLE["invariant"]], method))
    m = next(i for i in program.items if i.name == method.name)
    found = invariants.suggest(program, m, to_dafny.translate(program, TABLE).types[m.name], TABLE)
    count["見つからない" if found is None else "見つけた"] += 1
    return [invariants.show(i, TABLE) for i in found] if found is not None else ["見つからない"]


def one_by_one(stem, source, method, count):
    """不変条件を1つだけ消す。残りが途中まで書いてあるところから、足りない1つを探す。"""
    out, lines = [], source.split("\n")
    for n in [n for n in range(method.pos.line, method.end.line) if re.match(rf"\s*{TABLE['invariant']}\b", lines[n])]:
        program = parse("\n".join("" if k == n else line for k, line in enumerate(lines)))
        m = next(i for i in program.items if i.name == method.name)
        found = invariants.suggest(program, m, to_dafny.translate(program, TABLE).types[m.name], TABLE)
        count["見つからない" if found is None else "見つけた" if found else "なくても通る"] += 1
        out.append(f"{lines[n].strip()} → " + ("見つからない" if found is None else "、".join(invariants.line(i, TABLE) for i in found) or "（なくても通る）"))
    return out


def from_prose(stem, source, method, count):
    text = f"{method.name}:\n"
    try:
        for c in method.clauses:
            text += "".join(f"{x} {WORDS['assumed' if c.kind == 'requires' else 'proven']}.\n" for x in sentence.write_all(c.expr))
        program = trial.parse(silent(source, [TABLE["invariant"], TABLE["ensures"]], method), TABLE)
    except (sentence.NotSayable, LogiError) as e:
        count["文にできない"] += 1
        return [f"文にできない: {e}"]
    said = [x for x in speech.judge(program, TABLE, text, WORDS) if x.claim == "proven"]
    good = all("検証を通る: " in x.why for x in said)
    count["文章だけから通した" if good else "通せない"] += 1
    return [f"{x.text} → {x.why}" for x in said] + [invariants.show(i, TABLE) for i in said[0].loops]


def from_nothing(stem, source, method, count):
    text = f"{method.name}:\n"
    try:
        for c in method.clauses:
            text += "".join(f"{x} {WORDS['assumed' if c.kind == 'requires' else 'proven']}.\n" for x in sentence.write_all(c.expr))
        bare = silent(source, [TABLE[k] for k in ("invariant", "ensures", "requires")], method)
        made, spoken, outcome = complete.complete(bare, text, TABLE, WORDS)
    except (sentence.NotSayable, LogiError) as e:
        count["文にできない"] += 1
        return [f"文にできない: {e}"]
    good = outcome.verdict.ok and all(x.claim == "assumed" or x.line or x.status == "proven" for x in spoken)
    count["全体が検証を通った" if good else "通らない"] += 1
    return [line for line in made.split("\n") if re.match(rf"\s*({TABLE['invariant']}|{TABLE['ensures']}|{TABLE['requires']}|{TABLE['assert']}|{TABLE['decreases']})\b", line)]


def main():
    how, part, whole = sys.argv[1:4]
    paths = sorted((ROOT / "logilang" / "examples" / "ok").glob("*.logi")) if how != "new" else []
    paths += sorted((ROOT / "tests" / "loops").glob("*.logi")) if how not in ("all", "one") else []
    jobs = [(p.stem, p.read_text(encoding="utf-8"), m) for p in paths for m in looping(parse(p.read_text(encoding="utf-8")))]
    count = Counter()
    if sys.argv[4:]:
        jobs = [j for j in jobs if j[0] in sys.argv[4:]]
    for stem, source, method in jobs[int(part)::int(whole)]:
        start = time.monotonic()
        lines = {"prose": from_prose, "complete": from_nothing, "one": one_by_one}.get(how, from_loops)(stem, source, method, count)
        print(f"{stem} {method.name}（{time.monotonic() - start:.0f}秒）", *lines, sep="\n    ", flush=True)
    print(dict(count))


if __name__ == "__main__":
    main()
