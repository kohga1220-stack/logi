"""例題の結果の条件を1つ消し、同じことを文章で言う。tell が「足せば通る行」を返し、足すと本当に通るかを確かめる（手で回す道具）。

正しいプログラムの、書き忘れた条件なので、「間違い」と言えば、それは誤り。使い方: python tests/restore_contracts.py 0 1（番号、分ける数）
"""

import re
import sys
import tempfile
from collections import Counter
from dataclasses import replace
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from logilang import dafny, keywords, to_dafny        # noqa: E402
from logilang import syntax as s                       # noqa: E402
from logilang.parser import parse                      # noqa: E402
from logilang.trial import sentence, speech            # noqa: E402


def verified(source):
    with tempfile.TemporaryDirectory() as folder:
        dfy = Path(folder) / "a.dfy"
        dfy.write_text(to_dafny.translate(parse(source)).text, encoding="utf-8")
        return not dafny.verify(dfy).diagnostics


def rebuild(path, table, words, count):
    """結果の条件を全部消し、全部を文章で言う。"""
    source = path.read_text(encoding="utf-8")
    program = parse(source)
    for m in [i for i in program.items if isinstance(i, s.Method)]:
        gone, text = [c for c in m.clauses if c.kind == "ensures"], f"{m.name}:\n"
        items = [replace(m, clauses=[c for c in m.clauses if c not in gone]) if i is m else i for i in program.items]
        less = replace(program, items=items, conditions=[c for c in program.conditions if c.expr not in [g.expr for g in gone]])
        for c in m.clauses:
            try:
                text += sentence.write(c.expr) + f" {words['assumed' if c.kind == 'requires' else 'proven']}.\n"
            except sentence.NotSayable:
                gone.remove(c)
        said = [x for x in speech.judge(less, table, text, words) if x.claim == "proven"] if gone else []
        lines = [x.why.split("検証を通る: ") for x in said]
        count["全部消した条件"] += len(said)
        count["行を示した（全部消したとき）"] += sum(len(x) == 2 for x in lines)
        for x in said:
            if "検証を通る" not in x.why:
                print(f"{path.stem} {m.name}（全部消したとき）: {x.text}\n    {x.why}")


def main():
    table, words, count = keywords.load(), keywords.load_marks(), Counter()
    for path in sorted((ROOT / "logilang" / "examples" / "ok").glob("*.logi"))[int(sys.argv[1])::int(sys.argv[2])]:
        rebuild(path, table, words, count)
        source = path.read_text(encoding="utf-8")
        program = parse(source)
        for m in [i for i in program.items if isinstance(i, s.Method)]:
            for clause in [c for c in m.clauses if c.kind == "ensures"]:
                items = [replace(m, clauses=[c for c in m.clauses if c is not clause]) if i is m else i for i in program.items]
                less = replace(program, items=items, conditions=[c for c in program.conditions if c.expr is not clause.expr])
                needs = [c.expr for c in m.clauses if c.kind == "requires"]
                try:
                    text = f"{m.name}:\n" + "".join(f"{sentence.write(e)} asumu.\n" for e in needs) + sentence.write(clause.expr) + " pulonu.\n"
                except sentence.NotSayable:
                    count["文にできない"] += 1
                    continue
                x = speech.judge(less, table, text, words)[-1]
                found = re.search(r"検証を通る: (.*)", x.why)
                if not found:
                    count["残りの契約から証明できた" if x.status == "proven" else "行を示さない"] += 1
                    print(f"{path.stem} {m.name}: {x.status} {x.text}\n    {x.why}")
                    continue
                count["行を示した"] += 1
                lines = source.split("\n")
                lines[clause.pos.line - 1] = "  " + found.group(1)
                ok = verified("\n".join(lines))
                count["足すと通る" if ok else "足しても通らない"] += 1
                if not ok:
                    print(f"{path.stem} {m.name}: 足しても通らない: {found.group(1)}")
    print(dict(count))


if __name__ == "__main__":
    main()
