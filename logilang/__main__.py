"""Logi のプログラムを、検証して動かす。

使い方:
  python -m logilang verify ファイル.logi             # 検証して、条件ごとの確かさを出す
  python -m logilang run ファイル.logi                # 検証し、通ったときだけ Python にして動かす
  python -m logilang run ファイル.logi --keep フォルダ  # 途中の Dafny と Python を残す
  python -m logilang mark ファイル.logi               # 確かさの印を検証の結果に書き直したソースを出す（--write で書き換える）
  python -m logilang contracts ファイル.logi          # 証明は通るのに中身のない契約を探す
  python -m logilang loops ファイル.logi              # 検証を通らないくり返しに、足すと通る不変条件の案を出す（数十秒かかる）
  python -m logilang dafny ファイル.logi              # 変換した Dafny のソースを見る（検証しない）
  python -m logilang words ファイル.logi              # 使っている名前が辞書にあるかを見る

終了コード: 0 = 成功、1 = Logi の誤り、検証に通らない、仮定が残っている、または契約に気になるところがある、2 = 使い方の誤り、3 = Dafny が使えない、4 = Python への変換の失敗。
run で検証に通ったあとは、動かした Python の終了コードを返す。
"""

import argparse
import csv
import sys
import tempfile
from pathlib import Path

from . import check, contracts, dafny, diagnose, invariants, keywords, messages, preconditions, syntax
from .errors import LogiError, ToolMissing
from .parser import parse, tokenize
from .to_dafny import translate
from .unparse import unparse

DICTIONARY = Path(__file__).resolve().parent.parent / "dictionary" / "final.csv"


def report(path, source, pos, message):
    print(f"{path}:{pos.line}:{pos.col}: {message}", file=sys.stderr)
    lines = source.splitlines()
    if pos.line <= len(lines):
        print(f"    {lines[pos.line - 1]}", file=sys.stderr)


def show_diagnostics(path, source, result, verdict, table):
    for d in verdict.diagnostics:
        ja = messages.translate(d.message, table)
        original = d.message.split("\n")[0]
        text = f"{ja}（Dafny: {original}）" if ja else f"Dafny: {d.message}"
        if d.line is None:
            print(f"{path}: {text}", file=sys.stderr)
            continue
        report(path, source, result.source_pos(d.line, d.character), text)
        for line, character, message in d.related:
            report(path, source, result.source_pos(line, character), messages.translate(message, table) or message)


def verified(path, source, program, result, table, folder):
    """検証して、分かったことを出す。"""
    marks = keywords.load_marks()
    outcome = check.check(program, result, table, folder)
    show_diagnostics(path, source, result, outcome.verdict, table)
    for pos, text in diagnose.explain_all(program, result, outcome.verdict, table):
        report(path, source, pos, text)
    failed = {d.line for d in outcome.verdict.diagnostics}
    for m in program.items:
        if isinstance(m, syntax.Method) and failed & set(range(*result.spans[m.name])):
            needs = preconditions.suggest(program, m)
            if needs:
                line = " && ".join(unparse(e, table) for e in needs)
                report(path, source, m.pos, f"前提条件に「{table['requires']} {line}」を足すと、小さな値で動かして破れる例はなくなる（証明はしていない。プログラムのほうが間違っているなら、直すのはプログラム）")
    for c in outcome.unreached:
        report(path, source, c.pos, "ここには決して来ないので、何を書いても通る。証明とは言えない")
    for c, status in outcome.lies:
        report(path, source, c.claim_pos, f"偽りの印: 「{marks['proven']}」と書いてあるが、検証の結果は「{marks[status]}」")
    for c, status in zip(outcome.conditions, outcome.statuses):
        print(f"{c.pos.line}行目 {marks[status]} {table[c.kind]} {c.text}", file=sys.stderr)
    if outcome.clean:
        print(f"検証: 合格（{outcome.verdict.summary}）", file=sys.stderr)
    elif outcome.verdict.ok and outcome.assumed and not outcome.lies and not outcome.unreached:
        print("検証: 仮定した条件が残っているので、合格ではない。Python には変換せず、実行もしていません", file=sys.stderr)
    else:
        print("検証: 不合格。Python には変換せず、実行もしていません", file=sys.stderr)
    return outcome


def mark(path, program, result, source, table, write):
    """印を検証の結果に書き直す。"""
    with tempfile.TemporaryDirectory() as folder:
        outcome = check.check(program, result, table, folder)
    text = check.write_marks(source, outcome.conditions, outcome.statuses, keywords.load_marks())
    if write:
        Path(path).write_text(text, encoding="utf-8")
    else:
        print(text, end="")
    return 0


def show_contracts(path, source, program, table):
    with tempfile.TemporaryDirectory() as folder:
        found = contracts.inspect(program, table, folder)
    for f in found:
        report(path, source, f.pos, f"{f.kind}: {f.message}")
    if not found:
        print("契約の点検: 気になるところは見つからなかった", file=sys.stderr)
    return 1 if any(f.kind != "不明" for f in found) else 0


def show_loops(path, program, result, table):
    """検証を通らない手順について、くり返しに足す不変条件の案を出す。"""
    with tempfile.TemporaryDirectory() as folder:
        lines = [d.line for d in check.check(program, result, table, folder).verdict.diagnostics]
    if None in lines:
        print("検証できませんでした。先に verify で確かめてください", file=sys.stderr)
        return 1
    failed = [m for m in program.items if any(line in range(*result.spans[m.name]) for line in lines)]
    if not failed:
        print("足りない不変条件はない（検証を通っている）")
    for m in failed:
        loops = isinstance(m, syntax.Method) and (any(isinstance(x, syntax.While) for x in invariants.inside(m.body)) or invariants.splits(m, result.types[m.name]))
        found = invariants.suggest(program, m, result.types[m.name], table) if loops else None
        if found is None:
            print(f"{path}:{m.pos.line}: 「{m.name}」を通す案は見つからなかった")
            continue
        print(f"{path}:{m.pos.line}: 「{m.name}」は、次の行を足すと、検証を通る")
        for idea in found:
            print(f"  {invariants.show(idea, table)}")
    return 1 if failed else 0


def show_words(source, table):
    with DICTIONARY.open(newline="", encoding="utf-8") as f:
        meaning = {r["regenerated"]: r["meaning_ja"] for r in csv.DictReader(f) if r["status"] == "active"}
    names = dict.fromkeys(t.text for t in tokenize(source, table) if t.kind == "name")
    for name in names:
        parts = [f"{w} = {meaning[w]}" if w in meaning else f"{w} = 辞書にない" for w in name.split("_")]
        print(f"{name}: {'、'.join(parts)}")


def main(argv=None, parse=parse, prog="python -m logilang"):
    """parse は、書き方の違う版（logilang.trial）が差し替える。"""
    ap = argparse.ArgumentParser(prog=prog, description=__doc__.split("\n")[0])
    ap.add_argument("command", choices=["verify", "run", "mark", "contracts", "loops", "dafny", "words"])
    ap.add_argument("file")
    ap.add_argument("--keep", metavar="フォルダ", help="途中のファイル（Dafny と Python）を残す場所。空か、まだないフォルダ")
    ap.add_argument("--write", action="store_true", help="mark のとき、ファイルを書き換える")
    args = ap.parse_args(argv)
    try:
        source = Path(args.file).read_text(encoding="utf-8")
    except (OSError, UnicodeDecodeError) as e:
        print(f"読めません: {e}", file=sys.stderr)
        return 2
    table = keywords.load()
    try:
        if args.command == "words":
            show_words(source, table)
            return 0
        program = parse(source, table)
        result = translate(program, table)
        if args.command == "dafny":
            print(result.text, end="")
            return 0
        if args.command == "mark":
            return mark(args.file, program, result, source, table, args.write)
        if args.command == "loops":
            return show_loops(args.file, program, result, table)
        if args.command == "contracts":
            return show_contracts(args.file, source, program, table)
        if args.command == "run" and not result.has_main:
            print(f"{args.file}: 実行の入口（{table['method']} {table['main']}）がありません", file=sys.stderr)
            return 1
        with tempfile.TemporaryDirectory() as temporary:
            folder = temporary
            if args.keep:
                folder = Path(args.keep)
                if folder.exists() and (not folder.is_dir() or any(folder.iterdir())):
                    print(f"--keep のフォルダが空ではありません: {folder}", file=sys.stderr)
                    return 2
                folder.mkdir(parents=True, exist_ok=True)
            outcome = verified(args.file, source, program, result, table, folder)
            if not outcome.clean:
                return 1
            return dafny.run_python(dafny.to_python(outcome.dfy, outcome.verdict)) if args.command == "run" else 0
    except LogiError as e:
        report(args.file, source, e.pos, e.message)
        return 1
    except ToolMissing as e:
        print(e, file=sys.stderr)
        return 3
    except RuntimeError as e:
        print(e, file=sys.stderr)
        return 4


if __name__ == "__main__":
    sys.exit(main())
