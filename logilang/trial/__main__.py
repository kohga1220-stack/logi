"""条件を文でも書ける版と、文に印を付ける試作。

  python -m logilang.trial verify ファイル.logi              # python -m logilang と同じ使い方（run、mark なども）
  python -m logilang.trial say ファイル.logi                 # 契約を Logi の文で読み上げ、証明の結果の印を付ける
  python -m logilang.trial nihongo ファイル.logi             # 契約を、日本語で読み返す（証明の結果も付ける）
  python -m logilang.trial tell ファイル.logi 文章.txt       # 文章の印が、証明の結果に合うかを確かめる（--write で直す）
  python -m logilang.trial ask ファイル.logi 問い.txt        # 「〜か？」（… ka?）に、証明の結果の印を付けて Logi で答える
  python -m logilang.trial complete ファイル.logi 文章.txt   # 文章から、契約と不変条件を足したプログラムを作って出す
  python -m logilang.trial logi ファイル.logi 文章.txt       # 日本語の行（HAJIMETE.md の決まった言い方）を、Logi の文に直して出す。complete は、はじめに同じことをする
  python -m logilang.trial tanomu 頼み.txt                   # 自由な日本語の頼みごとと例から、プログラムを作って、検証する（読めない言い方も多い）
"""

import re
import sys
from pathlib import Path

from .. import keywords
from ..__main__ import main, report
from ..errors import LogiError, ToolMissing
from . import complete, dialogue, kikitoru, nihongo, speech, tanomu
from .parser import parse

WHERE = re.compile(r"そのものが、(?=\d+行目)")


def talk(command, args):
    path, *rest = args
    table = keywords.load()
    source, where = Path(path).read_text(encoding="utf-8"), path
    try:
        program = parse(source, table)
        if command not in ("say", "nihongo"):
            source, where = Path(rest[0]).read_text(encoding="utf-8"), rest[0]
        if command == "nihongo":
            outcome = complete.checked(source, table)
            by_place = {(c.pos.line, c.pos.col): st for c, st in zip(outcome.conditions, outcome.statuses)}
            print(nihongo.contract(program, table, lambda c: nihongo.SURE[by_place[c.pos.line, c.pos.col]]))
            if found := nihongo.meanings(program):
                print("名前に使われている辞書の語: " + "、".join(f"{w} = {ja}" for w, ja in found))
            return 0 if outcome.verdict.ok else 1
        if command == "complete":
            return write_program(path, rest[0], kikitoru.to_logi(source, program, table, keywords.load_marks()), table)
        if command == "logi":
            print(kikitoru.to_logi(source, program, table, keywords.load_marks()), end="")
            return 0
        if command == "ask":
            answers = dialogue.ask(program, table, kikitoru.to_logi(source, program, table, keywords.load_marks()), keywords.load_marks())
            lines = [a.question.pos.line for a in answers]
            for n, a in enumerate(answers):
                line = source.split("\n")[a.question.pos.line - 1].strip()
                japanese = kikitoru.JAPANESE.search(line.split("//")[0])
                print("\n".join([*([line + (f"（{lines.count(lines[n])}つに分けて答えます）" if lines.count(lines[n]) > 1 else "")] if japanese and lines.index(lines[n]) == n else []), dialogue.show(a, keywords.load_marks()), *(dialogue.in_japanese(a, program, table) if japanese else [])]))
            return 0 if answers and all(a.kind != "unknown" for a in answers) else 1
        return speech.main([command, *rest], program, table)
    except LogiError as e:
        report(where, source, e.pos, e.message)
        return 1
    except ToolMissing as e:
        print(e, file=sys.stderr)
        return 3


def write_program(path, prose, text, table):
    """できたプログラムを標準出力に、文ごとの結果を標準エラーに出す。text は、日本語の行を Logi に直した文章。終了コード 0 は、全体が検証を通ったとき。"""
    source, spoken, outcome = complete.complete(Path(path).read_text(encoding="utf-8"), text,
                                                table, keywords.load_marks())
    print(source, end="", flush=True)
    if text != Path(prose).read_text(encoding="utf-8"):
        print("日本語の行は、Logi の文では:\n" + text.strip("\n"), file=sys.stderr)
    wrong = [x for x in spoken if x.claim != "assumed" and x.status != "proven" and not x.line]
    unread = [x for x in spoken if x.claim == "assumed" and x.expr is None]
    for x in unread:
        print(f"{prose}:{x.pos.line}:{x.pos.col}: 使っていない仮定: {x.text}\n    {x.why}", file=sys.stderr)
    for x in wrong:
        print(f"{prose}:{x.pos.line}:{x.pos.col}: 足していない: {x.text}\n    {WHERE.sub('そのものが、できたプログラムの ', x.why)}", file=sys.stderr)
    for pos, text in [] if outcome.verdict.ok else complete.reasons(source, outcome, table):
        print(f"できたプログラムの {pos.line}行目: {text}\n    {source.split(chr(10))[pos.line - 1].strip()}", file=sys.stderr)
    print(f"検証: {'合格' if outcome.verdict.ok else '不合格'}（{outcome.verdict.summary}）", file=sys.stderr)
    if outcome.verdict.ok:
        print("日本語で読み返すと（言いたかったことと合うか、確かめてください）:\n" + nihongo.contract(parse(source, table), table), file=sys.stderr)
    for found, said, proven in complete.unsaid(source, text, table, keywords.load_marks()) if outcome.verdict.ok else []:
        print(f"言い足りない（{found.kind}）: {found.message.split('。次の条件を足すと')[0]}", file=sys.stderr)
        if said:
            print("    次の文を足すと、1つに決まりそう" + ("（プログラムについて正しいことは証明できた）" if proven else "") +
                  "。いまのプログラムの動きから作った文なので、言いたいことに合うかは、人が決める:", file=sys.stderr)
            print("\n".join(f"      {x} {keywords.load_marks()['proven']}." for x in said), file=sys.stderr)
    return 0 if outcome.verdict.ok and not wrong and not unread else 1


def request(path):
    """頼みごとからプログラムを作る。プログラムは標準出力、読み返しなどは標準エラー。終了コード 0 は、検証を通ったとき。"""
    try:
        made = tanomu.make(Path(path).read_text(encoding="utf-8"))
    except ToolMissing as e:
        print(e, file=sys.stderr)
        return 3
    print(made.source, end="", flush=True)
    print("\n".join(made.notes), file=sys.stderr)
    return 0 if made.ok else 1


if __name__ == "__main__":
    command, count = (sys.argv[1:2] or [""])[0], len(sys.argv) - 2
    if command in ("say", "nihongo", "tell", "ask", "complete", "logi"):
        if count < (1 if command in ("say", "nihongo") else 2):
            sys.exit(__doc__)
        sys.exit(talk(command, sys.argv[2:]))
    if command == "tanomu":
        sys.exit(request(sys.argv[2]) if count else __doc__)
    sys.exit(main(parse=parse, prog="python -m logilang.trial"))
