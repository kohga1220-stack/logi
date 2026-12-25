"""変換器と印の決め方をわざと壊して、試験が気づくかを見る（変異テスト）。pytest では動かない。手で動かす。

  python tests/mutate_logilang.py [壊し方の名前の一部 …]   # 壊し方ごとに「Dafny なしで気づく / Dafny ありで気づく / 見逃す」を出す

まず Dafny を使わない試験で、気づかなければ本物の Dafny を使う試験も動かす。元のファイルは変えない（写しを壊す）。
"""

import os
import shutil
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
D, P, F = "logilang/to_dafny.py", "logilang/parser.py", "logilang/dafny.py"
C, S, K = "logilang/check.py", "logilang/trial/sentence.py", "logilang/contracts.py"
MUTANTS = [
    ("nijo を ensures にする", D, '{c.kind} ", c.pos', '{"ensures" if c.kind == "requires" else c.kind} ", c.pos'),
    ("kuawo を requires にする", D, '{c.kind} ", c.pos', '{"requires" if c.kind == "ensures" else c.kind} ", c.pos'),
    ("kuawo を捨てる", D, "        for c in clauses:\n            self.vars", '        for c in [c for c in clauses if c.kind != "ensures"]:\n            self.vars'),
    ("kuawo を最初の1つだけにする", P, "out.append(s.Clause(t.kind, self.condition(t.kind, t.pos), t.pos))", 'e = self.condition(t.kind, t.pos); out += [s.Clause(t.kind, e, t.pos)] * (t.kind != "ensures" or not any(c.kind == "ensures" for c in out))'),
    ("nijo を捨てる", D, "        for c in clauses:\n            self.vars", '        for c in [c for c in clauses if c.kind != "requires"]:\n            self.vars'),
    ("aloi を捨てる", D, "        for c in clauses:\n            self.vars", '        for c in [c for c in clauses if c.kind != "invariant"]:\n            self.vars'),
    ("jejo を assume にする", D, 'else "assert "', 'else "assume {:axiom} "'),
    ("jejo を捨てる", D, 'else "assert "', 'else "assert true || "'),
    ("mowo の真偽を逆にする", D, """then "{self.table["true"]}" else "{self.table["false"]}")'""", """then "{self.table["false"]}" else "{self.table["true"]}")'"""),
    ("式の if の両側を入れ替える", P, "s.IfExpr(cond, then, other", "s.IfExpr(cond, other, then"),
    ("文の if の両側を入れ替える", P, "s.If(cond, then, other", "s.If(cond, other or [], then"),
    ("otepi を捨てる", D, "if st.other is not None", "if False"),
    ("代入を1つずつにする", D, '            self.commas(st.targets)\n            self.put(" := ", st.pos)\n            self.commas(st.values)', '            pairs = list(zip(st.targets, st.values)) if len(st.targets) == len(st.values) else []\n            for a, b in pairs[:-1]:\n                self.expr(a); self.put(" := "); self.expr(b); self.put(";\\n")\n            self.commas([pairs[-1][0]] if pairs else st.targets)\n            self.put(" := ", st.pos)\n            self.commas([pairs[-1][1]] if pairs else st.values)'),
    ("引き算を右から結ぶ", P, "left = s.Binary(op.text, left, sub(), op.pos)", "left = s.Binary(op.text, left, self._left(sub, *ops), op.pos)"),
    ("==> を左から結ぶ", P, "        if self.at(\"==>\"):\n            op = self.next()\n            return s.Binary(op.text, left, self.expr(), op.pos)", "        while self.at(\"==>\"):\n            op = self.next()\n            left = s.Binary(op.text, left, self.logic(), op.pos)"),
    ("== を * より強く結ぶ", P, 'self._left(self.unary, "*", "/", "%")', 'self._left(self.sum0, "*", "/", "%")\n\n    def sum0(self):\n        return self._left(self.unary, "+", "-")'),
    ("単項の - を外側にかける", P, "return s.Unary(op.text, self.unary(), op.pos)", "return s.Unary(op.text, self.unary() if op.text == '!' else self.product(), op.pos)"),
    ("比較の < を <= にする", D, 'self.put(f" {op} ", pos)', 'self.put(f" {op if op != \'<\' else \'<=\'} ", pos)'),
    ("続けた比較の最後を捨てる", D, "zip(e.ops, e.operands[1:])", "zip(e.ops[:1], e.operands[1:])"),
    ("&& を || にする", D, 'self.put(f" {e.op} ", e.pos)', 'self.put(f" {\'||\' if e.op == \'&&\' else e.op} ", e.pos)'),
    ("/ と % を取り違える", D, 'self.put(f" {e.op} ", e.pos)', 'self.put(f" {\'%\' if e.op == \'/\' else e.op} ", e.pos)'),
    ("! を捨てる", D, 'self.put("(" + e.op, e.pos)', 'self.put("(" + e.op.replace("!", ""), e.pos)'),
    ("引数の順を逆にする", D, "self.commas(e.args)", "self.commas(e.args[::-1])"),
    ("letulo を捨てる", D, '"return;\\n"', '"{}\\n"'),
    ("while を if にする", D, 'self.put("while "', 'self.put("if "'),
    ("終了コードを見ない", F, "done.returncode == 0 and not diagnostics", "not diagnostics"),
    ("報告の一覧を見ない", F, "done.returncode == 0 and not diagnostics", "done.returncode == 0"),
    ("時間切れを合格にする", F, r"0 errors\s*$", "0 errors"),
    ("検証を飛ばして動かす", "logilang/__main__.py", "if not outcome.clean:", "if False:"),
    ("名前の衝突を許す", D, "if name in self.vars or name in self.items:", "if False:"),
    ("印: 失敗を呼んだ側に広げない", C, "reach[c.item] & broken", "c.item in broken"),
    ("印: 仮定を呼んだ側に広げない", C, "reach[c.item] & assuming", "c.item in assuming"),
    ("印: 場所の分からない失敗を無視する", C, "elif everywhere or", "elif"),
    ("印: 書き手の「証明済み」を信じる", C, 'if c.kind == "requires" or', 'if c.claim == "proven":\n            out.append("proven")\n        elif c.kind == "requires" or'),
    ("印: 前提条件を証明済みにする", C, 'if c.kind == "requires" or', "if"),
    ("印: 関数の前提の矛盾を見ない", C, "needs = [c for c in m.clauses if c.kind == \"requires\"]", "needs = []"),
    ("印: 決して来ない場所を見ない", C, "c.pos not in arrived]", "False]"),
    ("印: 探りを置く場所を1つ忘れる（ループの前）", C, "s.Probe([c.pos for c in st.clauses if c.kind == \"invariant\"], st.pos)", "s.Probe([], st.pos)"),
    ("印: 仮定があっても動かす", C, 'all(st == "proven" or c.kind == "requires"', "all(True"),
    ("文: e と o の強さを逆にする", S, '_join("||")), ("OR", ["AND"]', '_join("&&")), ("OR", ["AND"]'),
    ("文: no を落とす", S, 'return s.Unary("!", node, x.pos) if negated else node', "return node"),
    ("文: ipu の前後を入れ替える", S, 's.Binary("==>", a, b, a.pos)', 's.Binary("==>", b, a, a.pos)'),
    ("文: 大きいと小さいを取り違える", S, '"moli", "sumole", "tanute", "TERM"], _compare("<")', '"moli", "sumole", "tanute", "TERM"], _compare(">")'),
    ("点検: 見つけた反例を報告しない", K, "    if not example:", "    if True:"),
    ("点検: 空の契約を見逃す", K, 'Finding("空"', 'Finding("不明"'),
    ("引数への代入を許す", D, "if not self.vars[target.name][1]:", "if False:"),
]


def survives(folder, env, test):
    return subprocess.run([sys.executable, "-m", "pytest", "-x", f"tests/{test}.py"], cwd=folder, env=env,
                          capture_output=True).returncode == 0


def run(mutant):
    label, path, old, new = mutant
    with tempfile.TemporaryDirectory() as folder:
        for part in ("logilang", "tests", "dictionary", "corpus", "pyproject.toml"):
            source = ROOT / part
            (shutil.copytree if source.is_dir() else shutil.copy)(source, Path(folder) / part)
        target = Path(folder) / path
        text = target.read_text(encoding="utf-8")
        if text.count(old) != 1:
            return label, "壊せない（書き換える場所が1つに決まらない）"
        target.write_text(text.replace(old, new), encoding="utf-8")
        without = {**os.environ, "PATH": os.pathsep.join(p for p in os.environ["PATH"].split(os.pathsep)
                                                       if not (Path(p) / "dafny").exists())}
        test = {S: "test_logilang_trial", C: "test_logilang_marks", K: "test_logilang_marks"}.get(path, "test_logilang")
        if not survives(folder, without, test):
            return label, "Dafny なしで気づく"
        return label, "見逃す" if survives(folder, dict(os.environ), test) else "Dafny ありで気づく"


def main():
    if not shutil.which("dafny"):
        sys.exit("dafny が要ります")
    results = []
    with ThreadPoolExecutor(3) as pool:
        for label, verdict in pool.map(run, [m for m in MUTANTS if not sys.argv[1:] or any(w in m[0] for w in sys.argv[1:])]):
            results.append((label, verdict))
            print(f"{verdict}\t{label}", flush=True)
    return 1 if any(v.startswith(("見逃す", "壊せない")) for _, v in results) else 0


if __name__ == "__main__":
    sys.exit(main())
