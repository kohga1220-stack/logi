"""Dafny 4.11.0 の報告のうち、よく出るものの日本語訳。ここにないものは、英語の原文のまま出す。"""

import re

RULES = [(re.compile(p), ja) for p, ja in [
    (r"a postcondition could not be proved", "手順を終えるときに、結果の条件（{ensures}）が成り立つと証明できない"),
    (r"this is the postcondition that could not be proved", "証明できなかった結果の条件"),
    (r"a precondition for this call could not be proved|function precondition could not be proved",
     "呼び出しの前提条件（{requires}）が成り立つと証明できない"),
    (r"this is the precondition that could not be proved|this proposition could not be proved", "証明できなかった条件"),
    (r"this decreases clause was not satisfied", "証明できなかった減る値"),
    (r"this (?:loop )?invariant could not be proved on entry|invariant could not be proved on entry",
     "ループに入るときに、不変条件（{invariant}）が成り立つと証明できない"),
    (r"invariant could not be proved to be maintained", "ループの本体を1回まわしたあとも不変条件（{invariant}）が成り立つと証明できない"),
    (r"index out of range", "番号が配列の外に出る可能性がある"),
    (r"lower bound out of range|upper bound below lower bound", "切り出す範囲が配列の外に出る可能性がある"),
    (r"possible division by zero", "0 で割る可能性がある"),
    (r"assertion might not hold", "確認する条件（{assert}）が成り立つと証明できない"),
    (r"cannot prove termination", "止まることを証明できない。減る値（{decreases}）を書くと証明できることがある"),
    (r"decreases (?:expression|clause) might not decrease", "減る値（{decreases}）が、減ると証明できない"),
    (r"decreases expression.*bounded below by 0", "減る値（{decreases}）が、0 以上にとどまると証明できない"),
    (r"out-parameter '.*might be uninitialized", "結果に値が入らないまま終わる可能性がある"),
    (r"timed out|out of resource", "時間切れ。正しいとも間違いとも判定できていない"),
]]


def translate(message, table):
    for pattern, ja in RULES:
        if pattern.search(message):
            return ja.format(**table)
    return None
