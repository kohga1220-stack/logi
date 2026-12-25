"""エラーの型。どれも、Logi のソースの行と桁（1始まり）を持つ。"""

from dataclasses import dataclass


@dataclass(frozen=True)
class Pos:
    line: int
    col: int


class LogiError(Exception):
    """Dafny に渡す前に見つかった誤り（書き方・名前・型の誤り）。"""

    def __init__(self, message, pos):
        super().__init__(message)
        self.message = message
        self.pos = pos


class ToolMissing(Exception):
    """Dafny が見つからない、または起動できない。"""
