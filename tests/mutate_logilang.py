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
C, S, K, E = "logilang/check.py", "logilang/trial/sentence.py", "logilang/contracts.py", "logilang/evaluate.py"
T, G, I = "logilang/trial/speech.py", "logilang/diagnose.py", "logilang/invariants.py"
N = "logilang/preconditions.py"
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
    ("代入を1つずつにする", D, '            self.put(", ".join(assigned) + " := ", st.pos)', '            for name, value in [] if calls else list(assigned.items())[:-1]:\n                self.put(name + " := ")\n                if isinstance(value, list):\n                    self.put(name)\n                    self.replaced(value, st.pos)\n                else:\n                    self.expr(value)\n                self.put(";\\n")\n                del assigned[name]\n            self.put(", ".join(assigned) + " := ", st.pos)'),
    ("引き算を右から結ぶ", P, "left = s.Binary(op.text, left, sub(), op.pos)", "left = s.Binary(op.text, left, self._left(sub, *ops), op.pos)"),
    ("==> を左から結ぶ", P, "        if self.at(\"==>\"):\n            op = self.next()\n            return s.Binary(op.text, left, self.expr(), op.pos)", "        while self.at(\"==>\"):\n            op = self.next()\n            left = s.Binary(op.text, left, self.logic(), op.pos)"),
    ("== を * より強く結ぶ", P, 'self._left(self.unary, "*", "/", "%")', 'self._left(self.sum0, "*", "/", "%")\n\n    def sum0(self):\n        return self._left(self.unary, "+", "-")'),
    ("単項の - を外側にかける", P, "return s.Unary(op.text, self.unary(), op.pos)", "return s.Unary(op.text, self.unary() if op.text == '!' else self.product(), op.pos)"),
    ("比較の < を <= にする", D, 'self.put(f" {op} ", pos)', 'self.put(f" {op if op != \'<\' else \'<=\'} ", pos)'),
    ("続けた比較の最後を捨てる", D, "zip(e.ops, e.operands[1:])", "zip(e.ops[:1], e.operands[1:])"),
    ("&& を || にする", D, 'self.put(f" {e.op} ", e.pos)', 'self.put(f" {\'||\' if e.op == \'&&\' else e.op} ", e.pos)'),
    ("/ と % を取り違える", D, 'self.put(f" {e.op} ", e.pos)', 'self.put(f" {\'%\' if e.op == \'/\' else e.op} ", e.pos)'),
    ("! を捨てる", D, 'self.put("(" + e.op, e.pos)', 'self.put("(" + e.op.replace("!", ""), e.pos)'),
    ("引数の順を逆にする", D, 'self.item_name(e.name) + "(", e.pos)\n            self.commas(e.args)', 'self.item_name(e.name) + "(", e.pos)\n            self.commas(e.args[::-1])'),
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
    ("引数への代入を許す", D, "if not self.vars[name][1]:", "if False:"),
    ("配列: epule と alo を取り違える", D, 'self.put(f"({e.kind} "', 'self.put(f"({dict(forall=\'exists\', exists=\'forall\')[e.kind]} "'),
    ("配列: epule の範囲を、条件でなく事実として言う", D, '") ==> " if e.kind == "forall" else ") && "', '") && "'),
    ("配列: alo の範囲を ==> でつなぐ", D, '") ==> " if e.kind == "forall" else ") && "', '") ==> "'),
    ("配列: 範囲の終わりを含める", D, 'f" <= {r.name} < "', 'f" <= {r.name} <= "'),
    ("配列: 範囲の始めを含めない", D, 'f" <= {r.name} < "', 'f" < {r.name} < "'),
    ("配列: 後の範囲の始めを捨てる", D, "                self.expr(r.low)\n", "                self.expr(e.ranges[0].low)\n"),
    ("配列: 内容の代わりに、順番も比べる", D, '"multiset("', '"("'),
    ("配列: 2つの書きかえの順を逆にする", D, "for index, value in pairs:", "for index, value in pairs[::-1]:"),
    ("配列: 2つ目の書きかえを捨てる", D, "for index, value in pairs:", "for index, value in pairs[:1]:"),
    ("配列: 切り出しの始めを捨てる", D, "            if e.low:\n", "            if False:\n"),
    ("配列: 切り出しの終わりを捨てる", D, "            if e.high:\n", "            if False:\n"),
    ("配列: 外に出るという報告を無視する", C, "located = [d for d in verdict.diagnostics if d.line is not None]", 'verdict.diagnostics = [d for d in verdict.diagnostics if "range" not in d.message]; verdict.ok = not verdict.diagnostics\n    located = [d for d in verdict.diagnostics if d.line is not None]'),
    ("値の計算: 負の番号を許す", E, "if not 0 <= i < len(array):", "if not i < len(array):"),
    ("値の計算: 切り出しの外れを許す", E, "if not 0 <= low <= high <= len(a):", "if False:"),
    ("値の計算: 範囲の終わりを1つ手前で止める", E, "self.value(first.high, env, depth)))", "self.value(first.high, env, depth) - 1))"),
    ("値の計算: 番号を、書きかえたあとの値で計算する", E, "                places = [", "                env.update({t.name: v for t, v in zip(st.targets, values) if isinstance(t, s.Name)})\n                places = ["),
    ("文章: 書き手の「証明済み」を信じる", T, '            x.why = "契約からは証明できない"', '            x.status = x.claim or x.status\n            x.why = "契約からは証明できない"'),
    ("文章: 言っていない前提を見逃す", T, "        if missing:", "        if False:"),
    ("文章: 矛盾を見ない", T, "        elif questions.silent(empty):", "        elif False:"),
    ("文章: 証明できていない結果の条件も使う", T, 'known = known_of[name] = given + needs + facts', 'known = known_of[name] = given + needs + [c.expr for c in m.clauses if c.kind == "ensures"]'),
    ("文章: 仮定に頼ったことを隠す", T, 'x.status, x.why = st, ', 'x.status, x.why = "proven", '),
    ("文章: 代名詞を値として読む", T, "        if used:", "        if False:"),
    ("文章: 読めない文も証明済みにする", T, "status: str = \"unchecked\"", "status: str = \"proven\""),
    ("文章: 使った関数の誤りを見ない", T, "return self.silent(name) and all(self.silent(f) for f in used)", "return self.silent(name)"),
    ("文: epule と alo を取り違える", S, '_range("forall"', '_range("exists"'),
    ("型の誤りのあと、残りを証明済みにする", F, " or not CHECKED.search(summary)", ""),
    ("文章: 間違った文の行もすすめる", T, "if found and found.pos == here:", "if False:"),
    ("文章: 検証しないで行をすすめる", T, "        elif place:", "        elif True:\n            place = place or 'last'"),
    ("文章: 最初に置く形を試さない", T, 'for place, clauses in [("last", longer.clauses), ("first", first)]', 'for place, clauses in [("last", longer.clauses), ("first", longer.clauses)]'),
    ("文章: まとめて足すとき、書いた順のまま", T, "sorted(mine, key=lambda g: not place_of(g[0]))", "mine"),
    ("文章: まとめて足す形を試さない", T, "        elif x.method in fine and id(x) not in skipped:", "        elif False:"),
    ("不変条件: 使った関数の誤りを見ない", I, "if confirmed(program, method, ideas, table) else None", ""),
    ("不変条件: 動かして破れる候補を残す", I, "            if Evaluator(program, 3_000).value(e, env) is not True:", "            if False:"),
    ("不変条件: 切り出しの手がかりを出さない", I, "in hints(program, method, st, scope, types):", "in []:"),
    ("不変条件: 減る値を足さない", I, "some = shrinking(program, method, some, loops, states, table)", "some = None"),
    ("不変条件: あとの代入をたどらない", I, "for e in before_tail(program, method, loop, c.expr) for p", "for e in [c.expr] for p"),
    ("不変条件: あとの代入を、書いた順にたどる", I, "for st in reversed(body):", "for st in body:"),
    ("不変条件: 案を、書いてある条件の前に置く", I, "clauses=[*new[True], *node.clauses, *new[False]]", "clauses=[*new[True], *new[False], *node.clauses]"),
    ("言い足りない: 決まらない案も出す", K, "if chosen and not left:", "if chosen:"),
    ("言い足りない: 残りの条件を満たさない例を出す", "logilang/missing.py", "and Evaluator(program, 5_000).holds(conditions, {**args, **other}):", ":"),
    ("言い足りない: 実際の結果で成り立たない案を出す", "logilang/missing.py", "if all(Evaluator(program, 5_000).holds([expr], {**args, **real}) for args, real in found):", "if True:"),
    ("言い足りない: 要らなくなった条件を残す", "logilang/missing.py", 'if not (" <= " in text', 'if True or not (" <= " in text'),
    ("前提: 破れる引数が残っても出す", N, "if left or len(kept)", "if len(kept)"),
    ("前提: うまくいく引数まで削る条件も出す", N, " or len(kept) < 0.9 * len(good) and not named", ""),
    ("理由: 間違いを、条件の弱さと言う", G, "            if found:\n", "            if False:\n"),
    ("理由: 不変条件を守らない状態を示す", G, "            if self.holds(conditions, new):", "            if True:"),
    ("理由: Dafny が気づく範囲を知らない", G, "or not self.counted(st, names, start, new)", ""),
    ("理由: 呼んだ手順の本当の結果だけを見る", G, "        if new != env:\n", "        new = env\n        if new != env:\n"),
    ("理由: プログラムに書かれた数を試さない", G, "sorted(constants(program.items))[:40]", "[]"),
    ("理由: mowo の中を見ない", E, "self.output.append([self.value(v, env) for v in st.values])", "pass"),
    ("点検: 空の配列しか試さない", K, "range(length + 1)", "range(1)"),
    ("印: 来ない場所を、いつも来ると言う", C, "return found | visited(probed, missing) if missing else found", "return {pos for _, targets in result.probes for pos in targets}"),
    ("理由: 決まっている引数を計算しない", G, "                if isinstance(x, s.Name) and x.name in env", "                if False and isinstance(x, s.Name) and x.name in env"),
    ("統計: 前提条件に合わないデータでも動かす", "logilang/stats/call.py", "if fine is not True:", "if False:"),
    ("問い: 証明できなくても「はい」と答える", "logilang/trial/dialogue.py", 'return x.status in ("proven", "assumed") or bool(x.line)', "return True"),
    # 自分で作る型・補題・番号を使わない言い方（24巡目）
    ("形容詞の条件を落とす", S, 's.Binary("==>", _is(name)(x), holds.of(x), x.pos)', "holds.of(x)", "test_logilang_everyday"),
    ("「中にある」を「すべてが同じ」にする", S, 'return s.Quantifier("exists", [s.Range(n, low, high, b.pos)', 'return s.Quantifier("forall", [s.Range(n, low, high, b.pos)', "test_logilang_everyday"),
    ("「すべてより大きい」の向きを逆にする", S, "_Holds(lambda one: _compare(op)(x, one), x)", "_Holds(lambda one: _compare(op)(one, x), x)", "test_logilang_everyday"),
    ("「すべて違う」で、となりだけを見る", S, 's.Range(u, s.Binary("+", first, s.Num("1", a.pos), a.pos), high, a.pos)', 's.Range(u, s.Binary("+", first, s.Num("1", a.pos), a.pos), s.Binary("+", first, s.Num("1", a.pos), a.pos), a.pos)', "test_logilang_everyday"),
    ("「a と b の中にある」を、片方だけにする", S, 's.Binary("&&", _inside(x, a), _inside(x, b), x.pos)', "_inside(x, a)", "test_logilang_everyday"),
    ("「そのときだけ」を、片方の向きだけにする", S, 'ONLY_IF = lambda a, _, __, ___, ____, _____, b: s.Compare([a, b], [("==", a.pos)], a.pos)', 'ONLY_IF = lambda a, _, __, ___, ____, _____, b: s.Binary("==>", b, a, a.pos)', "test_logilang_everyday"),
    ("文から作る番号の名前が、プログラムとぶつかる", "logilang/trial/parser.py", "sentence.named(found[0], self.taken)", "sentence.named(found[0], set())", "test_logilang_everyday"),
    ("ipu の文でも、「, o」のコンマを飛ばす", "logilang/trial/parser.py", 'and not any(k in ("ipu", "pote") for k, _ in tokens)', "", "test_logilang_everyday"),
    ("「どの値でも」で、補題の前提を落とす", D, 'for kind, word in (("requires", " | "), ("ensures",', 'for kind, word in (("ensures",', "test_logilang_lemmas"),
    ("「どの値でも」を、動かす手順にも許す", D, "if item.name not in self.lemmas:", "if False:", "test_logilang_lemmas"),
    ("a.eme? を、いつも真にする", E, "return self.value(e.value, env, depth).form == e.form", "return True", "test_logilang_lemmas"),
    ("日本語: 「かつ」と「または」の強さを逆にする", "logilang/trial/kikitoru.py", '("OR", ["OR", "または", "AND"], lambda a, _, b: s.Binary("||", a, b, a.pos)), ("OR", ["AND"], SAME_AS),\n         ("AND", ["AND", "かつ", "ONE"], lambda a, _, b: s.Binary("&&", a, b, a.pos))', '("OR", ["OR", "かつ", "AND"], lambda a, _, b: s.Binary("&&", a, b, a.pos)), ("OR", ["AND"], SAME_AS),\n         ("AND", ["AND", "または", "ONE"], lambda a, _, b: s.Binary("||", a, b, a.pos))', "test_logilang_kikitoru"),
    ("日本語: 「なら」の前と後ろを入れかえる", "logilang/trial/kikitoru.py", 'lambda a, _, b: s.Binary("==>", a, b, a.pos)', 'lambda a, _, b: s.Binary("==>", b, a, a.pos)', "test_logilang_kikitoru"),
    ("日本語: 前提を、証明してほしい文にする", "logilang/trial/kikitoru.py", 'words["assumed" if lead', 'words["proven" if lead', "test_logilang_kikitoru"),
    ("日本語: 「ある値」を「どの値も」と読む", "logilang/trial/kikitoru.py", '_all("exists", a, h)', '_all("forall", a, h)', "test_logilang_kikitoru"),
    ("日本語: 「3 + ila の 2 倍」を受け付ける", "logilang/trial/kikitoru.py", '(^|[ぁ-ん」] ?)([A-Za-z0-9_]+', '(^|.)([A-Za-z0-9_]+', "test_logilang_kikitoru"),
]


def survives(folder, env, test):
    return subprocess.run([sys.executable, "-m", "pytest", "-x", *[f"tests/{x}.py" for x in test.split()]], cwd=folder, env=env,
                          capture_output=True).returncode == 0


def run(mutant):
    label, path, old, new, *own = mutant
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
        test = {S: "test_logilang_trial", C: "test_logilang_marks", K: "test_logilang_marks test_logilang_missing", "logilang/missing.py": "test_logilang_missing", E: "test_logilang_marks test_logilang_diagnose", T: "test_logilang_speech", G: "test_logilang_diagnose", I: "test_logilang_invariants", N: "test_logilang_preconditions", F: "test_logilang test_logilang_marks", "logilang/stats/call.py": "test_logilang_stats", "logilang/trial/dialogue.py": "test_logilang_dialogue"}.get(path, "test_logilang") if not own else own[0]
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
