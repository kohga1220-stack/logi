"""人が書いた「頼みごと」（英語の説明）を、読んだ人が Logi の文にし、道具がどこまで確かめられるかを測る（手で回す道具）。

  python tests/requests.py heads 題材のフォルダ 名前…       # 説明と、手順の頭だけを見せる（条件と中身は見せない）
  python tests/requests.py one 題材のフォルダ 名前          # tests/requests/名前.txt の文を、1件だけ調べる（JSON）
  python tests/requests.py nihongo 題材のフォルダ 名前      # tests/requests/nihongo/名前.txt の日本語の文が、元の条件と同じ意味か（証明は試さない）

題材は CloverBench の textbook_algo（Sun ら, 2024）。規則は logilang/trial/LOG.md の25巡目。説明とプログラムは、リポジトリに入れない。

1件ごとに、次を見る。
  read    どの文も、条件の文として1通りに読めたか
  proven  文から条件を作り、くり返しの条件を足して、元のプログラムが検証を通ったか
  enough  文の条件から、元のプログラムの結果の条件が出てくるか（言い足りなくないか）
  no_more 元の条件から、文の条件が出てくるか（言い過ぎていないか）
  loose   道具が「言い足りない」と言ったか
"""

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(ROOT), str(ROOT / "tests")]

import dafny_import                                          # noqa: E402
import outside                                               # noqa: E402

from logilang import keywords                                # noqa: E402
from logilang import syntax as s                             # noqa: E402
from logilang.errors import LogiError                        # noqa: E402
from logilang.parser import parse                            # noqa: E402
from logilang.trial import complete, kikitoru, sentence                # noqa: E402
from logilang.trial.parser import TrialParser, names         # noqa: E402
from logilang.unparse import unparse                         # noqa: E402

TABLE, WORDS = keywords.load(), keywords.load_marks()
HERE = Path(__file__).resolve().parent / "requests"


def program(folder, name):
    return (Path(folder) / f"{name}_strong.dfy").read_text(encoding="utf-8")


def heads(folder, name):
    """説明・元の手順の頭・直した手順の頭・関数の名前。条件と中身は出さない。"""
    dafny = program(folder, name)
    source, _ = dafny_import.convert(dafny)
    head = lambda text, word: [re.sub(r"\s+", " ", m) for m in re.findall(rf"^\s*{word}\b[^\n{{]*", text, re.M)]      # noqa: E731
    return "\n".join([(Path(folder) / f"{name}_spec.txt").read_text(encoding="utf-8").strip(), *head(dafny, "method"), *head(source, "mutosa"), *head(source, "lunaja")])


def conditions(source, text):
    """({手順の名前: ([仮定], [結果])}, 読めなかった文)。"""
    made, bad, now = {}, [], None
    p = parse(source, TABLE)
    functions = [f for f in p.items if isinstance(f, s.Function)]
    for line in filter(None, map(str.strip, text.split("\n"))):
        if m := re.fullmatch(r"(\w+):", line):
            now = made.setdefault(m[1], ([], []))
            continue
        body, _, mark = line.rstrip(".").rpartition(" ")
        try:
            t = TrialParser(body + " .", TABLE, p.types, functions, {n for n, _ in names(p)})
            e = t.sentence()
            t.expect(".", "文の終わり")
            now[mark == WORDS["proven"]].append(e)
        except LogiError as e:
            bad.append(f"{line} … {e.message}")
    return made, bad


def follows(source, said, forward):
    """文の条件と元の条件の、片方からもう片方が出てくるか。手順ごとに補題を1つ作って、Dafny に尋ねる。"""
    p = parse(source, TABLE)
    lines = [x for x in re.split(r"\n(?=\s?(?:lunaja|mutosa|sola)\b)", source) if not x.strip().startswith(TABLE["method"])]
    show = lambda e: unparse(e, TABLE)      # noqa: E731
    for m in [m for m in p.items if isinstance(m, s.Method)]:
        old = {k: [c.expr for c in m.clauses if c.kind == k] for k in ("requires", "ensures")}
        new = dict(zip(("requires", "ensures"), said.get(m.name, ([], []))))
        given, wanted = (new, old) if forward else (old, new)
        generic = re.search(rf"\b{m.name}(<[^>(]*>)?\(", source)[1] or ""
        params = ", ".join(f"{q.name}: {source_type(q.type)}" for q in m.params + m.results)
        for k, first in (("requires", []), ("ensures", old["requires"] + new["requires"])):
            if not wanted[k]:
                continue
            here = [f"mutosa {m.name}_{TABLE[k]}{generic}({params})", *(f"  {TABLE['requires']} {show(e)}" for e in first + given[k]), *(f"  {TABLE['ensures']} {show(e)}" for e in wanted[k]), "{", "}"]
            lines.append("\n".join(here))
    return complete.checked("\n\n".join(lines) + "\n", TABLE)


def source_type(t):
    from logilang import kinds
    return kinds.spell(t, TABLE)


def one(folder, name):
    source, _ = dafny_import.convert(program(folder, name))
    text = (HERE / f"{name}.txt").read_text(encoding="utf-8")
    said, bad = conditions(source, text)
    out = {"name": name, "read": not bad, "bad": bad}
    if bad:
        return out
    bare = bare_of(source)
    made, spoken, outcome = complete.complete(bare, text, TABLE, WORDS)
    out["proven"] = outcome.verdict.ok and not [x for x in spoken if x.claim != "assumed" and x.status != "proven" and not x.line]
    out["said"] = [f"{x.text} … {x.why}" for x in spoken if x.claim != "assumed" and x.status != "proven" and not x.line]
    out["loose"] = [found.message for found, *_ in complete.unsaid(made, text, TABLE, WORDS)] if outcome.verdict.ok else []
    for key, forward in (("enough", True), ("no_more", False)):
        verdict = follows(source, said, forward).verdict
        out[key] = verdict.ok
        if not verdict.ok:
            out[key + "_why"] = verdict.summary
    return out


def nihongo(folder, name):
    """日本語の文から作った条件と、元の人が書いた条件が、同じ意味か。"""
    source, _ = dafny_import.convert(program(folder, name))
    text = kikitoru.to_logi((HERE / "nihongo" / f"{name}.txt").read_text(encoding="utf-8"), parse(source, TABLE), TABLE, WORDS)
    said, bad = conditions(source, "\n".join(line.replace(". ", ".\n") for line in text.split("\n")))
    return {"name": name, "read": not bad, "bad": bad} | ({} if bad else {key: follows(source, said, forward).verdict.ok for key, forward in (("enough", True), ("no_more", False))})


def bare_of(source):
    """手順の条件を消したソース。"""
    p = parse(source, TABLE)
    gone = {c.pos.line for m in p.items if isinstance(m, s.Method) for c in m.clauses if c.kind in ("requires", "ensures")}
    return "\n".join("" if n in gone else x for n, x in enumerate(source.split("\n"), 1))


if __name__ == "__main__":
    what, folder, *some = sys.argv[1:]
    for name in some:
        try:
            print(f"== {name}\n{heads(folder, name)}" if what == "heads" else json.dumps({"one": one, "nihongo": nihongo}[what](folder, name), ensure_ascii=False), flush=True)
        except dafny_import.Unsupported as e:
            print(f"== {name}\n書けない: {e}" if what == "heads" else json.dumps({"name": name, "why": f"書けない: {e}"}, ensure_ascii=False), flush=True)
