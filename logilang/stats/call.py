"""証明を通った手順を、Python から、データを渡して呼ぶ。

1. stats.logi を Dafny で検証し、通ったときだけ Python に変換する（変換したものは、同じ中身なら使い回す）。
2. 呼ぶ前に、その手順の前提条件（nijo）を、渡すデータで実際に計算して確かめる。証明は、前提条件が成り立つときの約束だから。
3. 分数（wusaka）は、どこでも分数のまま渡す。丸めない。
"""

import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
from fractions import Fraction
from pathlib import Path

from .. import check, dafny, keywords
from .. import syntax as s
from ..evaluate import Budget, Evaluator, Undefined
from ..parser import parse
from ..to_dafny import translate
from ..unparse import unparse

HERE = Path(__file__).resolve().parent
SOURCE = HERE / "stats.logi"
DRIVER = r'''
import json, sys, threading
from fractions import Fraction
sys.path.insert(0, sys.argv[1])
import _dafny, module_
def give(x):
    if isinstance(x, list):
        return _dafny.SeqWithoutIsStrInference([give(y) for y in x])
    return _dafny.BigRational(Fraction(x)) if isinstance(x, str) else x
def take(x):
    if isinstance(x, Fraction):
        return str(Fraction(x))
    if isinstance(x, (bool, int)):
        return x
    return [take(y) for y in x]
def main():
    job = json.load(sys.stdin)
    out = getattr(module_.default__, job["name"].replace("_", "__"))(*map(give, job["args"]))
    print(json.dumps(take(out if isinstance(out, tuple) else (out,))))
sys.setrecursionlimit(1_000_000)
threading.stack_size(512 * 1024 * 1024)
t = threading.Thread(target=main)
t.start()
t.join()
'''


WHY = {"jonela": "どちらかの列の値が全部同じ（または、行が足りない）ので、相関を出せない", "sulola": "1つ目の列の値が全部同じなので、直線を引けない",
       "lejoa": "列が2つ以上、人が2人以上いて、合計点に違いがないと、アルファを出せない", "nejea": "値が2つ以上ないと、ばらつきを出せない", "jatoa": "値が2つ以上ないと、ばらつきを出せない"}


class NotAllowed(Exception):
    """前提条件に合わないデータ。"""


def key(source):
    """検証の結果を使い回してよいのは、プログラムも、道具も、Dafny も同じときだけ。"""
    h = hashlib.sha256(source.encode())
    for path in sorted([*HERE.parent.glob("*.py"), *HERE.parent.glob("*.csv")]):
        h.update(path.read_bytes())
    h.update(dafny.call([dafny.find_dafny(), "--version"]).stdout.encode())
    return h.hexdigest()


def cache():
    return Path(os.environ.get("LOGI_CACHE") or Path.home() / ".cache" / "logilang")


class Library:
    """証明つきの手順の集まり。lib.call("amosa", [Fraction(1), …]) のように呼ぶ。"""

    def __init__(self, path=SOURCE, say=lambda text: None):
        self.table, source = keywords.load(), Path(path).read_text(encoding="utf-8")
        self.program = parse(source, self.table)
        self.methods = {m.name: m for m in self.program.items if isinstance(m, s.Method)}
        self.folder = cache() / key(source)
        if (self.folder / "module_.py").exists():
            say("証明: 済み（前に確かめたものと同じ中身）")
            return
        say("証明しています（初めの1回だけ。数分かかります）…")
        with tempfile.TemporaryDirectory() as temporary:
            outcome = check.check(self.program, translate(self.program, self.table), self.table, temporary)
            if not outcome.clean:
                weak = sorted({c.pos.line for c, st in zip(outcome.conditions, outcome.statuses) if st != "proven" and c.kind != "requires"})
                raise RuntimeError(f"{path}: 証明できない条件があるので、動かしません（{'、'.join(map(str, weak[:5])) or '?'}行目。{outcome.verdict.summary}）")
            made = dafny.to_python(outcome.dfy, outcome.verdict)
            self.folder.parent.mkdir(parents=True, exist_ok=True)
            fresh = Path(tempfile.mkdtemp(dir=self.folder.parent))         # 途中で止まっても、半端なものを使い回さない
            shutil.copytree(made, fresh, dirs_exist_ok=True)
            try:
                fresh.rename(self.folder)
            except OSError:                                                # ほかで同時に作られていた
                shutil.rmtree(fresh)
        say(f"証明: 合格（{outcome.verdict.summary}）")

    def demand(self, m, args):
        env = dict(zip([p.name for p in m.params], args))
        for c in m.clauses:
            if c.kind != "requires":
                continue
            try:
                fine = Evaluator(self.program, 100_000_000).value(c.expr, env)
            except (Undefined, Budget):
                fine = False
            if fine is not True:
                broken = f"「{m.name}」の前提条件 {unparse(c.expr, self.table)} が成り立たない"
                raise NotAllowed(f"{WHY[m.name]}（{broken}）" if m.name in WHY else broken)

    def call(self, name, *args):
        """結果の一覧。分数は Fraction で返す。"""
        m = self.methods[name]
        args = [tuple(a) if isinstance(a, (list, tuple)) else a for a in args]
        args = [tuple(tuple(x) if isinstance(x, (list, tuple)) else x for x in a) if isinstance(a, tuple) else a for a in args]
        self.demand(m, args)

        def give(x):
            return [give(y) for y in x] if isinstance(x, tuple) else str(x) if isinstance(x, Fraction) else x
        done = subprocess.run([sys.executable, "-I", "-c", DRIVER, str(self.folder)], input=json.dumps({"name": name, "args": [give(a) for a in args]}),
                              capture_output=True, text=True, encoding="utf-8")
        if done.returncode != 0 or not done.stdout.strip():
            raise RuntimeError("動かしている途中で止まりました: " + (done.stderr.strip().splitlines() or ["?"])[-1])

        def take(x, type_):
            return tuple(take(y, type_[4:-1]) for y in x) if type_.startswith("seq<") else Fraction(x) if type_ == "real" else x
        return [take(x, r.type) for x, r in zip(json.loads(done.stdout), m.results)]
