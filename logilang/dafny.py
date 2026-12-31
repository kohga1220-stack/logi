"""Dafny を呼び出す。検証 → Python への変換 → 実行。検証に通らないプログラムは、変換も実行もしない。"""

import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
from dataclasses import dataclass
from pathlib import Path

from .errors import ToolMissing

CHECKED = re.compile(r"finished with \d+ verified")
FINISHED = re.compile(r"finished with (\d+) verified, 0 errors\s*$")


@dataclass
class Diagnostic:
    line: int | None          # Dafny のソースの行（1始まり）
    character: int            # 桁（0始まり）
    message: str
    related: list             # [(行, 桁, 文)]


@dataclass
class Verdict:
    ok: bool
    summary: str
    diagnostics: list
    source: str = ""          # 合格したファイルの中身の印。中身が変わっていないと分かれば、変換のときに検証し直さない


def find_dafny():
    name = os.environ.get("LOGI_DAFNY") or "dafny"
    path = shutil.which(name)
    if not path:
        raise ToolMissing(f"Dafny が見つかりません（{name}）。入れ方は logilang/README.md を見てください")
    return path


def solver_option():
    z3 = os.environ.get("LOGI_Z3")
    return ["--solver-path", z3] if z3 else []


def call(args):
    """起動のたびに 1 秒ほどかかる。何百回も起動するので、短い仕事に向かない .NET の最適化（動かしながら作り直すもの）は切る。"""
    try:
        return subprocess.run(args, capture_output=True, text=True, encoding="utf-8", env={"DOTNET_TieredPGO": "0", **os.environ})
    except OSError as e:
        raise ToolMissing(f"Dafny を起動できません: {e}") from e


def verify(dfy, options=()):
    """検証する。合格とするのは、終了コードが 0 で、誤りの報告がなく、Dafny が「0 errors」と言ったときだけ。"""
    source = fingerprint(dfy)
    cores = [] if "--cores" in options else ["--cores", str(min(4, os.cpu_count() or 1))]
    done = call([find_dafny(), "verify", "--json-output", *cores, *options, *solver_option(), str(dfy)])
    diagnostics, summary, other = [], "", []
    for line in done.stdout.splitlines():
        try:
            entry = json.loads(line)
            value = entry["value"]
            if entry["type"] == "diagnostic":
                start = value["location"]["range"]["start"]
                related = [(r["location"]["range"]["start"]["line"], r["location"]["range"]["start"]["character"],
                            r["defaultFormatMessage"]) for r in value.get("relatedInformation", [])]
                diagnostics.append(Diagnostic(start["line"], start["character"], value["defaultFormatMessage"], related))
            elif entry["type"] == "status":
                summary = value.strip()
        except (ValueError, KeyError, TypeError):
            if line.strip():
                other.append(line.strip())
    ok = done.returncode == 0 and not diagnostics and bool(FINISHED.search(summary))
    if not ok and (not diagnostics or not CHECKED.search(summary)):       # 型の誤りがあると、1つも証明しないまま、誤りの行だけを言う
        detail = "\n".join(x for x in [*other, summary, done.stderr.strip()] if x)
        diagnostics.append(Diagnostic(None, 0, detail or f"Dafny が終了コード {done.returncode} で終わりました", []))
    return Verdict(ok, summary, diagnostics, source if ok and not options and fingerprint(dfy) == source else "")


def fingerprint(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def to_python(dfy, verdict=None):
    """検証済みの Dafny のソースを Python にする。フォルダのパスを返す。
    verdict が、いまと1文字も違わない同じファイルの合格なら、そのまま変換する。そうでなければ、Dafny がもう一度検証してから変換する。"""
    same = verdict is not None and verdict.ok and verdict.source == fingerprint(dfy)
    done = call([find_dafny(), "translate", "py", "--include-runtime", *(["--no-verify"] if same else []), *solver_option(), str(dfy)])
    out = Path(dfy).with_name(Path(dfy).stem + "-py")
    if done.returncode != 0 or not (out / "__main__.py").exists():
        raise RuntimeError("Python に変換できませんでした:\n" + (done.stdout + done.stderr).strip())
    return out


def run_python(folder):
    return subprocess.run([sys.executable, "-I", str(folder)]).returncode
