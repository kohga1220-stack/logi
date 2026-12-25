"""試作の道具。

  python -m logilang.trial check ファイル.logi     # 検証して、条件ごとの確かさを表に出す
  python -m logilang.trial mark ファイル.logi      # 印を検証の結果に書き直したソースを出す（--write でファイルを書き換える）
  python -m logilang.trial run ファイル.logi       # すべて証明済みで、仮定も偽りもないときだけ動かす
  python -m logilang.trial contracts ファイル.logi # 中身のない契約を探す

終了コード: check と run は、未確認の条件・仮定した条件（前提条件は除く）・印の偽りが1つでもあれば 1。
"""

import argparse
import sys
import tempfile
from pathlib import Path

from .. import dafny, keywords
from ..__main__ import report, show_diagnostics
from ..errors import LogiError, ToolMissing
from . import check, contracts, parser


def show_conditions(outcome, table, marks):
    for c, st in zip(outcome.conditions, outcome.statuses):
        print(f"{c.pos.line}行目 {marks[st]} {table[c.kind]} {c.text}", file=sys.stderr)


def main(argv=None):
    ap = argparse.ArgumentParser(prog="python -m logilang.trial", description=__doc__.split("\n")[0])
    ap.add_argument("command", choices=["check", "mark", "run", "contracts"])
    ap.add_argument("file")
    ap.add_argument("--write", action="store_true", help="mark のとき、ファイルを書き換える")
    args = ap.parse_args(argv)
    path, table, marks = args.file, keywords.load(), parser.load_marks()
    try:
        source = Path(path).read_text(encoding="utf-8")
    except (OSError, UnicodeDecodeError) as e:
        print(f"読めません: {e}", file=sys.stderr)
        return 2
    try:
        with tempfile.TemporaryDirectory() as folder:
            if args.command == "contracts":
                found = contracts.inspect(parser.parse(source, table)[0], table, folder)
                for f in found:
                    report(path, source, f.pos, f"{f.kind}: {f.message}")
                return 1 if any(f.kind != "不明" for f in found) else 0
            outcome = check.check(source, table, folder)
            if args.command == "mark":
                text = check.write_marks(source, outcome.conditions, outcome.statuses, marks)
                Path(path).write_text(text, encoding="utf-8") if args.write else print(text, end="")
                return 0
            show_diagnostics(path, source, outcome.result, outcome.verdict, table)
            for c in outcome.unreached:
                report(path, source, c.pos, "ここには決して来ないので、何を書いても通る。証明とは言えない")
            show_conditions(outcome, table, marks)
            for c, st in outcome.lies:
                report(path, source, c.claim_pos, f"偽りの印: 「{marks['proven']}」と書いてあるが、検証の結果は「{marks[st]}」")
            clean = outcome.verdict.ok and not outcome.lies and all(
                st == "proven" or c.kind == "requires" for c, st in zip(outcome.conditions, outcome.statuses))
            if args.command == "check":
                return 0 if clean else 1
            if not outcome.runnable:
                print("実行していません" + ("" if outcome.result.has_main else "（実行の入口がない）"), file=sys.stderr)
                return 1
            return dafny.run_python(dafny.to_python(Path(folder) / "program.dfy"))
    except LogiError as e:
        report(path, source, e.pos, e.message)
        return 1
    except ToolMissing as e:
        print(e, file=sys.stderr)
        return 3
    except RuntimeError as e:
        print(e, file=sys.stderr)
        return 4


if __name__ == "__main__":
    sys.exit(main())
