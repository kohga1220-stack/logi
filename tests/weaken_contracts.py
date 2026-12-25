"""正しい例題から、結果の条件を1つずつ消して、契約の点検が気づくかを見る。

  python tests/weaken_contracts.py     # Dafny を25回動かす（10秒ほど）

「報告なし」は、結果が1つに決まることを Dafny が証明できたという意味（消した条件は、残りの条件から導ける）。
"""

import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from logilang import contracts, keywords  # noqa: E402
from logilang.parser import parse  # noqa: E402

EXAMPLES = Path(__file__).resolve().parent.parent / "logilang" / "examples"


def jobs():
    for path in sorted((EXAMPLES / "ok").glob("*.logi")):
        source = path.read_text(encoding="utf-8")
        yield path.stem, "もとのまま", source
        lines = source.splitlines(keepends=True)
        for i, line in enumerate(lines):
            if line.strip().startswith("kuawo"):
                yield path.stem, f"{i + 1}行目の kuawo を消す", "".join([*lines[:i], "\n", *lines[i + 1:]])


def look(job):
    table = keywords.load()
    with tempfile.TemporaryDirectory() as folder:
        return *job[:2], contracts.inspect(parse(job[2], table), table, folder)


if __name__ == "__main__":
    with ThreadPoolExecutor(4) as pool:
        for name, change, found in pool.map(look, list(jobs())):
            print(f"{name} {change}: " + ("、".join(f"{f.kind}（{f.message}）" for f in found) or "報告なし"))
