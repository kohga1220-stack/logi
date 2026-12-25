"""条件を文でも書ける版。使い方は python -m logilang と同じ（例: python -m logilang.trial run ファイル.logi）。"""

import sys

from ..__main__ import main
from .parser import parse

if __name__ == "__main__":
    sys.exit(main(parse=parse, prog="python -m logilang.trial"))
