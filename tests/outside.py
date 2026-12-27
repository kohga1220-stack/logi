"""ほかの人が書いた題材（DafnyBench）で、道具の成績を測る（手で回す道具。規則は logilang/trial/LOG.md の21巡目）。

  python tests/outside.py count  test.json            # 直せる題材の数と、直せない理由（両方の組）
  python tests/outside.py run    test.json 組 番号 分ける数 出力.jsonl [測り方…]    # 組: fix（直す組）か final（最後まで開かない組）。+ をつけると、21巡目には書けなかったものだけ
  python tests/outside.py one    test.json 題材の番号 測り方                 # 1件だけ。できたソースと理由も出す
  python tests/outside.py broken test.json 番号 分ける数 件数   # 中身を1か所ずつ壊して、嘘の条件が入らないかを、動かして確かめる
  python tests/outside.py table  出力.jsonl…           # まとめ

測り方: alone = 手がかりを消して Dafny だけ、prose = 条件も消して文章から、given = 条件は残して手がかりを道具が探す、
human = 元の人の手がかりつき。test.json はリポジトリに入れていない（元のプログラムのライセンスがまちまちなので）。
番号ごとの結果は tests/outside_results.csv（old_ は直す前の道具）。
"""

import csv
import hashlib
import json
import os
import signal
import subprocess
import sys
import time
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(ROOT), str(ROOT / "tests")]

import dafny_import                                          # noqa: E402
import prose_programs                                        # noqa: E402
from logilang import invariants, keywords, to_dafny                      # noqa: E402
from logilang import syntax as s                             # noqa: E402
from logilang.errors import LogiError                        # noqa: E402
from logilang.parser import parse                            # noqa: E402
from logilang.trial import complete, sentence                # noqa: E402
from logilang.unparse import unparse                         # noqa: E402

SHA = "a6b7a48465a4ba814a60b84f23a07f228c949ac510a4914004b96cb9ebe47261"
TABLE, WORDS = keywords.load(), keywords.load_marks()
WAYS = ("alone", "human", "given", "prose")
LIMIT = 600


def load(path):
    raw = Path(path).read_bytes()
    if hashlib.sha256(raw).hexdigest() != SHA:
        sys.exit("test.json の版が違います")
    text = raw.decode()
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        return [json.loads(x) for x in text.splitlines() if x.strip()]


def side(item):
    return "fix" if hashlib.sha256(item["ground_truth"].encode()).hexdigest()[0] in "01234567" else "final"


def measured():
    """21巡目に測った題材の番号。"""
    with (ROOT / "tests" / "outside_results.csv").open(encoding="utf-8") as f:
        return {r["id"] for r in csv.DictReader(f) if r.get("round", "21") == "21"}


def ready(items):
    """[(題材, 直したソース)] と、直せなかった理由の数（組ごと）。同じものは、直す組、番号の順で、先のものだけ残す。"""
    good, why, seen = [], defaultdict(Counter), {}
    for item in sorted(items, key=lambda x: (side(x) == "final", x["test_ID"])):
        why[side(item)]["全部"] += 1
        try:
            source, _ = dafny_import.convert(item["ground_truth"])
            to_dafny.translate(parse(source, TABLE), TABLE)
        except dafny_import.NoTarget:
            why[side(item)]["規則1: 結果の条件のある手順がない"] += 1
            continue
        except dafny_import.Unsupported as e:
            why[side(item)][f"規則2: {e}"] += 1
            continue
        except LogiError as e:
            why[side(item)][f"規則2: 型か書き方が合わない（{e.message[:40]}）"] += 1
            continue
        if source in seen:
            why[side(item)]["規則3: 同じもの"] += 1
            continue
        seen[source] = item["test_ID"]
        why[side(item)]["測る"] += 1
        good.append((item, source))
    return good, why


def stripped(source):
    """手順の条件を消したソースと、条件を文にしたもの。文にできない条件があれば NotSayable。"""
    program, gone, prose = parse(source, TABLE), set(), []
    for m in [i for i in program.items if isinstance(i, s.Method)]:
        said = []
        for c in m.clauses:
            if c.kind in ("requires", "ensures"):
                gone.add(c.pos.line)
                said += [f"{x} {WORDS['assumed' if c.kind == 'requires' else 'proven']}." for x in sentence.write_all(c.expr)]
        if said:
            prose += [f"{m.name}:", *said, ""]
    return "\n".join("" if n in gone else x for n, x in enumerate(source.split("\n"), 1)), "\n".join(prose)


def faithful(made, source):
    """できたプログラムに元の結果の条件を足し、前提条件が同じことを見て、もう一度検証する。"""
    before, after = parse(source, TABLE), parse(made, TABLE)
    show = lambda m, kind: [unparse(x, TABLE) for c in m.clauses if c.kind == kind for x in invariants.parts(c.expr)]      # noqa: E731
    lines = []
    for m in [i for i in before.items if isinstance(i, s.Method)]:
        now = next(i for i in after.items if i.name == m.name)
        if set(show(now, "requires")) - set(show(m, "requires")):
            return False
        extra = [x for x in show(m, "ensures") if x not in show(now, "ensures")]
        if extra:
            lines.append((now.start, [f"{TABLE['ensures']} {x}" for x in extra], False))
    return complete.checked(complete.insert(made, lines), TABLE).verdict.ok


def measure(item, way):
    """(通ったか, 理由, できたソース)。"""
    source, _ = dafny_import.convert(item["ground_truth"])
    try:
        if way == "human":
            source, lost = dafny_import.convert(item["ground_truth"], hints=True, lengths=True)
            outcome = complete.checked(source, TABLE)
            return outcome.verdict.ok, f"直せない手がかり {lost}: {outcome.verdict.summary}", source
        if way == "alone":
            source, _ = dafny_import.convert(item["ground_truth"], lengths=True)
            outcome = complete.checked(source, TABLE)
            return outcome.verdict.ok, outcome.verdict.summary, source
        bare, prose = (source, "") if way == "given" else stripped(source)
        made, spoken, outcome = complete.complete(bare, prose, TABLE, WORDS)
    except sentence.NotSayable as e:
        return False, f"文にできない: {e}", source
    except LogiError as e:
        return False, f"誤り: {e.message}（{e.pos.line}行目）", source
    left = [f"{x.text} → {x.why}" for x in spoken if (x.claim != "assumed" and x.status != "proven" and not x.line) or (x.claim == "assumed" and x.expr is None)]
    if not outcome.verdict.ok or left:
        return False, " / ".join([outcome.verdict.summary, *left]), made
    return (True, "", made) if faithful(made, source) else (False, "元の条件に戻すと通らない", made)


def bounded(path, number, way):
    """別のプロセスで測る。長すぎるものは止める。"""
    start = time.monotonic()
    p = subprocess.Popen([sys.executable, __file__, "one", path, number, way, "json"], stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                         text=True, start_new_session=True)
    try:
        out, err = p.communicate(timeout=LIMIT)
        try:
            row = json.loads(out.splitlines()[-1])
        except (IndexError, json.JSONDecodeError):
            row = {"ok": False, "why": "道具が落ちた: " + (err.strip().splitlines() or ["?"])[-1]}
    except subprocess.TimeoutExpired:
        os.killpg(p.pid, signal.SIGKILL)
        p.communicate()
        row = {"ok": False, "why": "時間切れ"}
    return {"id": number, "way": way, **row, "seconds": round(time.monotonic() - start)}


def kind(name):
    return "Clover" if "lover" in name else "MBPP" if "dafny-synthesis" in name else "GitHub"


def table(paths):
    rows = {}
    for p in paths:
        for x in Path(p).read_text(encoding="utf-8").splitlines():
            r = json.loads(x)
            rows[r["id"], r["way"]] = r
    ids = sorted({i for i, _ in rows})
    print("件数", len(ids))
    for way in WAYS:
        mine = [rows[i, way] for i in ids if (i, way) in rows]
        by = Counter((r["from"], r["ok"]) for r in mine)
        print(way, f"{sum(r['ok'] for r in mine)}/{len(mine)}", *[f"{k} {by[k, True]}/{by[k, True] + by[k, False]}" for k in ("Clover", "MBPP", "GitHub")], sep="\t")
    hard = [i for i in ids if (i, "alone") in rows and not rows[i, "alone"]["ok"]]
    for way in WAYS[1:]:
        print(f"Dafny だけでは通らない {len(hard)}件のうち {way}: {sum(rows[i, way]['ok'] for i in hard if (i, way) in rows)}")


def main():
    how, *rest = sys.argv[1:]
    if how == "table":
        return table(rest)
    items = load(rest[0])
    if how == "count":
        for group, why in ready(items)[1].items():
            print(group, *[f"  {n}\t{k}" for k, n in why.most_common()], sep="\n")
    elif how == "one":
        item = next(x for x in items if x["test_ID"] == rest[1])
        ok, why, made = measure(item, rest[2])
        if rest[3:]:
            return print(json.dumps({"ok": ok, "why": why}, ensure_ascii=False))
        print(made, "通った" if ok else f"通らない: {why.replace(' / ', chr(10) + '  ')}", sep="\n")
    elif how == "broken":                                                       # 中身を1か所ずつ壊して、嘘の条件が入らないか
        part, whole, many = map(int, rest[1:])
        some = sorted((x for x, _ in ready(items)[0]), key=lambda x: hashlib.sha256(x["ground_truth"].encode()).hexdigest()[1:])
        able = []
        for x in some:
            try:
                able.append((x["test_ID"], *stripped(dafny_import.convert(x["ground_truth"])[0])))
            except sentence.NotSayable:
                continue
        prose_programs.check_broken(able[:many][part::whole], TABLE, WORDS, seeds=1)
    elif how == "run":
        group, part, whole, out, *only = rest[1:]
        good = [x for x, _ in ready(items)[0] if side(x) == group.rstrip("+") and (group[-1] != "+" or x["test_ID"] not in measured())]
        done = {(r["id"], r["way"]) for r in map(json.loads, Path(out).read_text(encoding="utf-8").splitlines())} if Path(out).exists() else set()
        with open(out, "a", encoding="utf-8") as f:
            for x in good[int(part)::int(whole)]:
                for way in only or WAYS:
                    if (x["test_ID"], way) in done:
                        continue
                    row = {**bounded(rest[0], x["test_ID"], way), "from": kind(x["test_file"])}
                    f.write(json.dumps(row, ensure_ascii=False) + "\n")
                    f.flush()


if __name__ == "__main__":
    main()
