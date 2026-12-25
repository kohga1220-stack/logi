"""Logi のプログラムを、検証して動かす。

使い方:
  python -m logilang verify ファイル.logi             # 検証だけ
  python -m logilang run ファイル.logi                # 検証し、通ったときだけ Python にして動かす
  python -m logilang run ファイル.logi --keep フォルダ  # 途中の Dafny と Python を残す
  python -m logilang dafny ファイル.logi              # 変換した Dafny のソースを見る（検証しない）
  python -m logilang words ファイル.logi              # 使っている名前が辞書にあるかを見る

終了コード: 0 = 成功、1 = Logi の誤り、または検証に通らない、2 = 使い方の誤り、3 = Dafny が使えない、4 = Python への変換の失敗。
run で検証に通ったあとは、動かした Python の終了コードを返す。
"""

import argparse
import csv
import sys
import tempfile
from pathlib import Path

from . import dafny, keywords, messages
from .errors import LogiError, ToolMissing
from .parser import parse, tokenize
from .to_dafny import translate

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


def verified(path, source, result, table, folder):
    """検証する。通れば Dafny のファイルのパス、通らなければ None。"""
    dfy = Path(folder) / "program.dfy"
    dfy.write_text(result.text, encoding="utf-8")
    verdict = dafny.verify(dfy)
    if verdict.ok:
        print(f"検証: 合格（{verdict.summary}）", file=sys.stderr)
        return dfy
    show_diagnostics(path, source, result, verdict, table)
    print("検証: 不合格。Python には変換せず、実行もしていません", file=sys.stderr)
    return None


def run(path, source, result, table, folder):
    dfy = verified(path, source, result, table, folder)
    if dfy is None:
        return 1
    return dafny.run_python(dafny.to_python(dfy))


def show_words(source, table):
    with DICTIONARY.open(newline="", encoding="utf-8") as f:
        meaning = {r["regenerated"]: r["meaning_ja"] for r in csv.DictReader(f) if r["status"] == "active"}
    names = dict.fromkeys(t.text for t in tokenize(source, table) if t.kind == "name")
    for name in names:
        parts = [f"{w} = {meaning[w]}" if w in meaning else f"{w} = 辞書にない" for w in name.split("_")]
        print(f"{name}: {'、'.join(parts)}")


def main(argv=None):
    ap = argparse.ArgumentParser(prog="python -m logilang", description=__doc__.split("\n")[0])
    ap.add_argument("command", choices=["verify", "run", "dafny", "words"])
    ap.add_argument("file")
    ap.add_argument("--keep", metavar="フォルダ", help="途中のファイル（Dafny と Python）を残す場所。空か、まだないフォルダ")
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
        result = translate(parse(source, table), table)
        if args.command == "dafny":
            print(result.text, end="")
            return 0
        if args.command == "run" and not result.has_main:
            print(f"{args.file}: 実行の入口（{table['method']} {table['main']}）がありません", file=sys.stderr)
            return 1
        action = run if args.command == "run" else verified
        if args.keep:
            keep = Path(args.keep)
            if keep.exists() and (not keep.is_dir() or any(keep.iterdir())):
                print(f"--keep のフォルダが空ではありません: {keep}", file=sys.stderr)
                return 2
            keep.mkdir(parents=True, exist_ok=True)
            out = action(args.file, source, result, table, keep)
        else:
            with tempfile.TemporaryDirectory() as folder:
                out = action(args.file, source, result, table, folder)
        return out if args.command == "run" else 0 if out else 1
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
