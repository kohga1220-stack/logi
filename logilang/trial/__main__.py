"""条件を文でも書ける版と、文に印を付ける試作。

  python -m logilang.trial verify ファイル.logi              # python -m logilang と同じ使い方（run、mark なども）
  python -m logilang.trial say ファイル.logi                 # 契約を Logi の文で読み上げ、証明の結果の印を付ける
  python -m logilang.trial tell ファイル.logi 文章.txt       # 文章の印が、証明の結果に合うかを確かめる（--write で直す）
"""

import sys
from pathlib import Path

from .. import keywords
from ..__main__ import main, report
from ..errors import LogiError, ToolMissing
from . import speech
from .parser import parse


def talk(command, args):
    path, *rest = args
    table = keywords.load()
    source, where = Path(path).read_text(encoding="utf-8"), path
    try:
        program = parse(source, table)
        if command == "tell":
            source, where = Path(rest[0]).read_text(encoding="utf-8"), rest[0]
        return speech.main([command, *rest], program, table)
    except LogiError as e:
        report(where, source, e.pos, e.message)
        return 1
    except ToolMissing as e:
        print(e, file=sys.stderr)
        return 3


if __name__ == "__main__":
    command, count = (sys.argv[1:2] or [""])[0], len(sys.argv) - 2
    if command in ("say", "tell"):
        if count < (1 if command == "say" else 2):
            sys.exit(__doc__)
        sys.exit(talk(command, sys.argv[2:]))
    sys.exit(main(parse=parse, prog="python -m logilang.trial"))
