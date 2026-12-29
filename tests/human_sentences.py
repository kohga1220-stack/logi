"""人がプログラムの横に書いた説明文（英語）が、翻訳機と「文章から条件を読むしくみ」をどこまで通るかを数える（手で回す道具）。

  python tests/human_sentences.py 題材.json [read / rest / all]

DafnyBench のプログラムで、結果の条件（ensures）と同じ行、またはすぐ上の行に、人が書いた注釈を使う。
注釈にしてあるコード（記号で見分ける）のほかは、選り分けない。read は、下の「言いかえ」を作るときに読んだ文、rest は、測るまで読まなかった文。

段は、①全部の語が訳せた ②条件の文として1通りに読める ③横の条件と同じ意味だと Dafny が証明できる、の3つ。
ways の1つ目は、文をそのまま翻訳機に渡す。2つ目は、名前をプログラムに合わせてから渡す（bridged）。
名前を合わせるのは、「出力」「入力」のような言い方を、そのプログラムの結果や引数の名前に置きかえることと、IsOdd のような条件を形容詞（odd）として使うことだけ。
"""

import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(Path(__file__).resolve().parent))

import outside                                                      # noqa: E402

from logilang import keywords                                      # noqa: E402
from logilang import syntax as s                                   # noqa: E402
from logilang.errors import LogiError                              # noqa: E402
from logilang.trial.parser import TrialParser                      # noqa: E402

TABLE = keywords.load()
CODE = re.compile(r"::|==|<=|>=|:=|&&|\|\||[\[\]<>]|^(ensures|requires|decreases|invariant|assert)\b")      # 注釈にしてある、ただのコード
NODE = """
const { createTranslator } = require(process.argv[1] + '/web/translator.js');
const t = createTranslator(require(process.argv[1] + '/web/lexicon.js'));
const lines = JSON.parse(require('fs').readFileSync(0, 'utf8'));
console.log(JSON.stringify(lines.map((x) => { const r = t.translate(x, 'en'); return { logi: r.logi, unknown: r.unknown, notes: r.notes }; })));
"""
NOUNS = ["Pasuta", "Mikota", "Sotipa", "Kasuta", "Tanika", "Kenita", "Natosa", "Kitano", "Tomoka", "Sakito"]      # 翻訳機が、知らない人の名前としてそのまま通す綴り
ADJECTIVES = {"red": "lete", "small": "sumole", "strange": "sutape"}                              # 自分で作った条件の、代わりに立てる形容詞


def collect(path):
    """[(題材の番号, 条件, 説明文, 手順の頭, 1引数の条件の名前)]。注釈にしてあるコードは、文ではないので除く。"""
    out = []
    for x in outside.load(path):
        text = x["ground_truth"].split("\n")
        made = re.findall(r"\b(?:predicate|function)\s+(?:method\s+)?(\w+)\s*\(\s*\w+\s*:\s*\w+\s*\)\s*(?::\s*bool)?", x["ground_truth"])
        for i, line in enumerate(text):
            if not re.match(r"\s*ensures\b", line):
                continue
            head = next((k for k in range(i, -1, -1) if re.match(r"\s*(\w+\s+)*(method|lemma|function|predicate)\b", text[k])), i)
            head = " ".join(text[head:i])
            beside = re.match(r"\s*ensures\b(.*?)//\s*(.+)", line)
            if beside:
                out.append((x["test_ID"], beside[1].strip(), beside[2].strip(), head, made))
            elif i and re.match(r"\s*//", text[i - 1]):
                out.append((x["test_ID"], line.strip()[8:], text[i - 1].strip().lstrip("/").strip(), head, made))
    return [r for r in out if re.search(r"[A-Za-z]{2}", r[2]) and not CODE.search(r[2])]


def was_read(n):
    return hashlib.sha256(str(n).encode()).hexdigest()[0] in "01234567"


def signature(head):
    """手順の頭 → ({引数: 型}, {結果: 型})。"""
    m = re.search(r"\b(?:method|lemma)\b[^(]*\((.*?)\)\s*(?:returns\s*\((.*?)\))?", head)
    return [dict(re.findall(r"(\w+)\s*:\s*((?:array|seq)<\w+>|\w+)", part or "")) for part in m.groups()] if m else [{}, {}]


def bridged(text, head, made):
    """(名前を合わせた文, {立てた名前: 元の名前}, {立てた形容詞: 条件の名前})。"""
    params, results = signature(head)
    names, by, spare = {}, {}, iter(NOUNS)

    def stand(name):
        if name not in by:
            by[name] = next(spare)
            names[by[name].lower()] = name
        return by[name]
    text = re.sub(r"^(this )?(ensures?|ensuring|makes? sure)( that)? ", "", text.replace("`", ""), flags=re.I)
    many = [p for p, t in params.items() if "<" in t]
    whole = [r"(the |an? )?(final |resulting |returned )?(output|result|returned)( (array|list|sequence))?"], [r"(the |an? )?(input|given|original|initial)( (array|list|sequence))?"]
    for name in sorted([*params, *results], key=len, reverse=True):
        word = rf"(?<![\w']){re.escape(name)}(?![\w'])" if name.lower() not in ("a", "i", "is", "in") else rf"(?<=[ay] )(?<=array ){name}\b|\b{name}(?= and \w\b)|(?<=\band ){name}\b|(?<=[fn] ){name}(?=[.,]?$)"
        text = re.sub(word, lambda m, name=name: stand(name), text)
    if len(results) == 1:
        text = re.sub(rf"\b{whole[0][0]}\b", lambda m: stand(*results), text, flags=re.I)
    if len(many) == 1:
        text = re.sub(rf"\b{whole[1][0]}\b", lambda m: stand(*many), text, flags=re.I)
    if all(t in ("array<int>", "seq<int>", "array<nat>", "seq<nat>") for t in [*params.values(), *results.values()] if "<" in t):
        text = re.sub(r"\b(element|item|value|entr(y|ie)|integer)(s?)\b", lambda m: "number" + ("s" if m[0].endswith("s") else ""), text)
    text = re.sub(r"\bin both (\w+) and (\w+)", r"in \1 and in \2", text)
    text = re.sub(r"^The (\w+ in \w+) are all (\w+)", r"All \1 are \2", text)
    such, spare_adjectives = {}, iter(ADJECTIVES.items())
    for f in dict.fromkeys(made):
        word = re.sub(r"^is_?", "", f, flags=re.I).lower()
        if word and re.search(rf"\b{word}\b", text, re.I):
            english, logi = next(spare_adjectives, (None, None))
            if english:
                text, such[logi] = re.sub(rf"\b{word}\b", english, text, flags=re.I), f
    return text[:1].upper() + text[1:], names, such


def translated(texts):
    done = subprocess.run(["node", "-e", NODE, str(ROOT)], input=json.dumps(texts), capture_output=True, text=True, check=True)
    return json.loads(done.stdout)


def glossed(logi):
    """訳し残しのうち、辞書の英語の見出しにそのままある語。"""
    known = {}
    for line in (ROOT / "dictionary" / "glossary_en.csv").read_text(encoding="utf-8").splitlines()[1:]:
        word, _, english = line.partition(",")
        for e in english.split("|"):
            known.setdefault(e.strip(), word)
    return re.sub(r"\[(\w+)\?\]", lambda m: known.get(m[1].lower(), m[0]), logi)


def read(logi, names=None, such=None):
    """条件の式か None。"""
    names, such = names or {}, such or {}
    made = [s.Function(w, [s.Param("sa", "int", None)], "bool", [], None, None) for w in such]
    try:
        p = TrialParser(re.sub(r"\b[A-Z]\w+", lambda m: m[0].lower() if m[0].lower() in names else m[0], logi).rstrip(".!? ") + " .", TABLE, (), made)
        e = p.sentence()
        p.expect(".", "文の終わり")
        return e
    except LogiError:
        return None


def dafny(e, names, such, types):
    """読んだ条件を、元のプログラムの名前で Dafny の式にする。"""
    def go(x):
        if isinstance(x, s.Num):
            return x.value
        if isinstance(x, s.Bool):
            return str(x.value).lower()
        if isinstance(x, s.Name):
            return names.get(x.name, x.name)
        if isinstance(x, s.Call):
            return f"{such.get(x.name, names.get(x.name, x.name))}({', '.join(map(go, x.args))})"
        if isinstance(x, s.Length):
            return f"{go(x.array)}.Length" if types.get(go(x.array), "").startswith("array") else f"|{go(x.array)}|"
        if isinstance(x, s.Index):
            return f"{go(x.array)}[{go(x.index)}]"
        if isinstance(x, s.Unary):
            return f"{x.op}({go(x.operand)})"
        if isinstance(x, s.Binary):
            return f"({go(x.left)} {x.op} {go(x.right)})"
        if isinstance(x, s.Compare):
            return "(" + go(x.operands[0]) + "".join(f" {op} {go(y)}" for (op, _), y in zip(x.ops, x.operands[1:])) + ")"
        if isinstance(x, s.Quantifier) and x.kind == "exists" and len(x.ranges) == 1 and isinstance(x.body, s.Compare) and isinstance(x.body.operands[0], s.Index) \
                and isinstance(x.body.operands[0].index, s.Name) and x.body.operands[0].index.name == x.ranges[0].name:      # 「x が b の中にある」は、Dafny の in で書く
            b = x.body.operands[0].array
            return f"({go(x.body.operands[1])} in {go(b)}[..])"
        if isinstance(x, s.Quantifier):
            span = " && ".join(f"{go(r.low)} <= {r.name} < {go(r.high)}" for r in x.ranges)
            return f"({x.kind} {', '.join(r.name for r in x.ranges)} :: {span} {'==>' if x.kind == 'forall' else '&&'} {go(x.body)})"
        raise ValueError(type(x).__name__)
    return go(e)


def same(program, head, condition, said):
    """元のプログラムに補題を足して、横の条件と同じ意味かを Dafny に尋ねる。"""
    params, results = signature(head)
    values = ", ".join(f"{n}: {t}" for n, t in {**params, **results}.items())
    needs = " ".join(re.findall(r"\brequires\b.*?(?=\brequires\b|\bensures\b|\bmodifies\b|\breads\b|//|$)", head))
    # 「中にある」の2つの言い方（x in b と、番号 i があって b[i] == x）が同じことを、先に確かめさせる
    known = "".join(f"  assert forall x :: x in {n}[..] <==> exists i :: 0 <= i < |{n}[..]| && {n}[..][i] == x;\n" for n, t in {**params, **results}.items() if "<" in t)
    source = f"{program}\nlemma SaidSame({values})\n  {needs}\n  ensures ({condition.rstrip(';')}) <==> {said}\n{{\n{known}}}\n"
    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder) / "same.dfy"
        path.write_text(source)
        done = subprocess.run(["dafny", "verify", "--filter-symbol", "SaidSame", "--allow-warnings", *(["--solver-path", os.environ["LOGI_Z3"]] if os.environ.get("LOGI_Z3") else []), str(path)], capture_output=True, text=True, timeout=120)
    return done.returncode == 0 and " 0 errors" in done.stdout, next((x.split("): ")[-1] for x in done.stdout.split("\n") if "rror:" in x), done.stdout.strip().split("\n")[-1])


def main():
    which = sys.argv[2] if sys.argv[2:] else "all"
    rows = [r for r in collect(sys.argv[1]) if which == "all" or was_read(r[0]) == (which == "read")]
    programs = {x["test_ID"]: x["ground_truth"] for x in outside.load(sys.argv[1])}
    print(len(rows), "文", sep="\t")
    for way in ("そのまま", "名前を合わせてから"):
        made = [bridged(r[2], r[3], r[4]) if way != "そのまま" else (r[2], {}, {}) for r in rows]
        count, shown = Counter({"① 全部の語が訳せた": 0, "② 条件の文として読める": 0, "③ 横の条件と同じだと証明できた": 0}), []
        for (n, condition, text, head, _), (new, names, such), t in zip(rows, made, translated([m[0] for m in made])):
            logi = glossed(t["logi"]) if way != "そのまま" else t["logi"]
            plain = bool(logi) and "[" not in logi and "未対応" not in "".join(t["notes"])
            count["① 全部の語が訳せた"] += plain
            e = read(logi, names, such) if plain else None
            count["② 条件の文として読める"] += e is not None
            why = ""
            if e is not None:
                params, results = signature(head)
                try:
                    ok, why = same(programs[n], head, condition, dafny(e, names, such, {**params, **results}))
                except ValueError as err:
                    ok, why = False, str(err)
                count["③ 横の条件と同じだと証明できた"] += ok
                why = "同じ" if ok else why
            shown.append((n, text, "→", new, "→", logi, why))
        print(f"[{way}]")
        for k, v in count.items():
            print(v, k, sep="\t")
        for r in shown if "-v" in sys.argv else [r for r in shown if r[-1]]:
            print("  ", *r, sep=" | ")


if __name__ == "__main__":
    main()
