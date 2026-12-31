"""CSV のデータについて、日本語で尋ねる（python -m logilang.stats 聞く データ.csv "後が前より高い人の割合は？"）。

1. 問いの読み方の候補を、列の名前と、列に出てくる値を手がかりに、全部作る。
2. 読み方ごとに、日本語で読み返して、答えを出す。2通りに読めるなら、両方を見せる（黙って1つを選ばない）。
3. 行を選ぶところと、1行ずつの計算は、問いから Logi のプログラムを作って証明する。平均などの計算は、証明ずみの stats.logi を使う。
"""

import re
import tempfile
import unicodedata
from dataclasses import dataclass
from fractions import Fraction
from functools import lru_cache
from pathlib import Path

from .call import Library, NotAllowed

DIGITS = ["ni", "pa", "to", "te", "ku", "pe", "so", "se", "wa", "ja"]


# ---- 読み方の部品 ----
@dataclass(frozen=True)
class E:
    """式。op と、部品。R は1行ごとの数、C は1行ごとの条件、S は1つの答え。"""
    op: str
    args: tuple = ()


def e(op, *args):
    return E(op, args)


AGG = {"平均": "amosa", "中央値": "newia", "分散": "jatoa", "標準偏差": "nejea", "合計": "totala_koto", "最大": "newia", "最小": "newia", "人数": None}
RULES = []


def rule(left, pattern, build, cost=0.0):
    """規則を足す。{X} は種類 X の部分、ほかは正規表現。"""
    items = [("sort", p[1:-1]) if p.startswith("{") else ("word", re.compile(p)) for p in re.split(r"(\{[A-Z]+\})", pattern) if p]
    RULES.append((left, items, build, cost))


POINT = "(の?(点数|得点|スコア|点|値|数値))?"
NUMBER = "(点|人|個|歳|才|回|円|万円|分|秒|ミリ秒|ms|時間|cm|mm|km|kg|g|m|L|ml|%|度|℃|位|年|日|か月|週間|件|本|枚|台|冊|歩|語|ページ|問|票|品|店|杯)?"
WHO = "(人たち|人|行|データ|生徒|学生|回答者|参加者|もの|ケース|子|児童|方|グループ|チーム|群|組|部|課|科|支店|場合|とき|時|日|店|月|週|年|曜日|商品|品|物|回|試合|クラス|学校|会社|国|県|市|町|地域|都市|本|曲|作品|人々|メンバー|会員|客|顧客|社員|患者|教員|教師|先生|職員|保護者|親|選手|利用者|受講者|受験者|対象者|被験者|看護師|医師|園児|部員)"
rule("R", "{COL}" + POINT, lambda c: c)
rule("R", "{R}と{R}の(差|違い)", lambda x, y: e("-", y, x), 0.1)
rule("R", "{R}(から|と){R}(への|の)(変化量?|伸び|増加量?|上昇量?|増えた量)", lambda x, y: e("-", y, x))
rule("R", "{R}と{R}の(差|違い)", lambda x, y: e("-", x, y), 0.1)
rule("R", "{R}から{R}を引いた(差|値|もの|数)?", lambda x, y: e("-", x, y))
rule("R", "{R}と{R}の(合計|和|合計点)", lambda x, y: e("+", x, y))
rule("R", "{R}と{R}を足した(値|もの|数)?", lambda x, y: e("+", x, y))
rule("R", "{R}と{R}の平均", lambda x, y: e("/", e("+", x, y), e("num", Fraction(2))), 0.1)
rule("R", "{SPAN}の(合計点?|和)", lambda cs: added(cs))
rule("R", "{SPAN}の平均点?", lambda cs: e("/", added(cs), e("num", Fraction(len(cs)))))
rule("R", "{R}の絶対値", lambda x: e("abs", min(x, e("-", x.args[1], x.args[0]), key=str) if x.op == "-" else x))
rule("B", "{NUM}" + NUMBER, lambda n: n)
rule("B", "{R}", lambda r: r, 0.05)
rule("B", "{R}の?(全体の)?{AGG}", lambda r, a: e("agg", a, r, None))
rule("B", "(全体の?)?{AGG}", lambda a: e("agg", a, None, None), 0.05)
LINKS = "(が|は|も|の|で|で、|が、)?"
for words, op in (("(以上|より上か同じ)", ">="), ("以下", "<="), ("(未満|より(も)?(低い|低かった|小さい|小さかった|少ない|少なかった|下|下がった|短い|短かった|若い|悪い|悪かった|速い|速かった|早い|早かった|軽い)|を下回る|を下回った)", "<"), ("(より(も)?(高い|高かった|大きい|大きかった|多い|多かった|上|上がった|増えた|長い|長かった|良い|よい|良かった|よかった|遅い|遅かった|重い)|を?超え(る|た|ている)|超|を上回る|を上回った)", ">")):
    rule("C", "{R}" + LINKS + "{B}" + words + "(の|である|だった|になった|だ)?", lambda r, b, op=op: compared(op, r, b))
    rule("C", "{B}" + words + "の{R}", lambda b, r, op=op: compared(op, r, b), 0.1)
rule("C", "{R}(が|は){B}(と同じ|と等しい|に等しい|ちょうど)(の|である|だった)?", lambda r, b: compared("==", r, b))
rule("C", "{R}(が|は){NUM}" + NUMBER + "(の|である|だった)?", lambda r, n: e("==", r, n), 0.1)
rule("C", "{R}(より|よりも){R}(が|のほうが|の方が)(高い|大きい|多い|上|上がった|増えた|良い|よい)", lambda x, y: e(">", y, x))
rule("C", "{R}(より|よりも){R}(が|のほうが|の方が)(低い|小さい|少ない|下|下がった|減った|悪い)", lambda x, y: e("<", y, x))
rule("C", "{R}(から|と比べて|に比べて){R}(が|で|に)?(上がった|増えた|伸びた|高くなった|良くなった)", lambda x, y: e(">", y, x))
rule("C", "{R}(から|と比べて|に比べて){R}(が|で|に)?(下がった|減った|落ちた|低くなった|悪くなった)", lambda x, y: e("<", y, x))
rule("C", "{R}(と|から){R}が?(で)?(同じ|変わらない|変わらなかった|等しい)", lambda x, y: e("==", x, y))
rule("C", "{TEXT}(が|は|を|に|で){VALUE}(の|である|だった|人)?", lambda c, v: same(c, v) if v.args[0] == c else None)
rule("C", "{TEXT}{VALUE}", lambda c, v: same(c, v) if v.args[0] == c else None)
rule("C", "{VALUE}(の)?", lambda v: same(v.args[0], v) if v.op not in ("code", "common") else None, 0.05)
rule("C", "{VALUE}{TEXT}(の)?", lambda v, c: same(c, v) if v.args[0] == c else None)
rule("C", "{VALUE}(以外|ではない|でない|じゃない)(の)?", lambda v: e("not", same(v.args[0], v)) if v.op == "value" else None)
rule("C", "{TEXT}(が|を){VALUE}(以外|ではない|でない|じゃない)(の)?", lambda c, v: e("not", e("is", c, v)) if v.args[0] == c else None)
rule("C", "{C}(、?かつ、?|、|で、?|、?しかも、?|、?なおかつ、?|うえに、?|" + WHO + "で、?)" + "{C}", lambda p, q: both(p, q), 0.05)
rule("C", "{C}(、?または、?|か、?|、?もしくは、?)" + "{C}", lambda p, q: e("or", p, q), 0.1)
rule("C", "{R}と{R}(が|の)?(とも|両方とも|両方|どちらも){B}以上", lambda x, y, b: e("and", compared(">=", x, b), compared(">=", y, b)))
MOST = "(一番|いちばん|最も|もっとも)"
for words, name in (("(高い|高かった|大きい|多い|多かった|長い|長かった|良い|よい|重い|重かった|遅い|年上)", "最大"), ("(低い|低かった|小さい|少ない|少なかった|短い|短かった|悪い|軽い|軽かった|若い|速い|早い)", "最小")):
    rule("C", "{R}(が|の)" + MOST + words, lambda x, name=name: e("==", x, e("agg", name, x, None)))
    rule("C", MOST + "{R}(が|の)" + words, lambda x, name=name: e("==", x, e("agg", name, x, None)))
    rule("S", "{R}(が|の|で)" + MOST + words + "(点|値|数|もの)", lambda x, name=name: e("agg", name, x, None))
rule("C", "{R}(が|は|の)?{NUM}" + NUMBER + "台(の|だった)?", lambda x, n: e("and", e(">=", x, n), e("<", x, e("num", n.args[0] + 10))))
rule("C", "{R}(が|は|の)?{NUM}" + NUMBER + "(以上|から|~|〜|～|-){NUM}" + NUMBER + "(以下|まで|の間)?(の|だった)?", lambda x, n, m: e("and", e(">=", x, n), e("<=", x, m)) if n != m else None)
rule("C", "{R}(が|は|の)?{NUM}" + NUMBER + "以上{NUM}" + NUMBER + "未満(の|だった)?", lambda x, n, m: e("and", e(">=", x, n), e("<", x, m)))
rule("C", "{R}(が|は){NUM}" + NUMBER + "(か|または|、|または、){NUM}" + NUMBER + "(の|だった)?", lambda x, n, m: e("or", e("==", x, n), e("==", x, m)) if n != m else None)
rule("C", "{TEXT}(が|は){VALUE}(か|または|、|と){VALUE}(の|だった)?", lambda c, v, w: e("or", same(c, v), same(c, w)) if v != w and v.args[0] == w.args[0] == c else None)
rule("C", "{VALUE}(か|または){VALUE}(の)?", lambda v, w: e("or", same(v.args[0], v), same(w.args[0], w)) if v != w and v.args[0] == w.args[0] and v.op == w.op == "value" else None)
per = lambda c, s: e("each", c, s) if s.op != "minus" and not (s.op == "each" and (s.args[1].op == "each" or s.args[0] == c)) else None      # noqa: E731
rule("C", "{R}(より|よりも){R}(の.{1,6})?(が|のほうが|の方が)(高い|大きい|多い)(の)?", lambda x, y: e(">", y, x), 0.2)
rule("C", "{R}(より|よりも){R}(の.{1,6})?(が|のほうが|の方が)(低い|小さい|少ない)(の)?", lambda x, y: e("<", y, x), 0.2)
narrow = lambda x: x.op in ("is", "==", "not") or x.op == "and" and all(narrow(y) for y in x.args)      # noqa: E731
rule("C", "{C}{C}", lambda p, q: both(p, q) if q.op == "is" and (narrow(p) or p.op in ("<", "<=", ">", ">=")) else None, 0.05)
rule("C", "{R}も{R}も{B}以上(の)?", lambda x, y, b: e("and", compared(">=", x, b), compared(">=", y, b)) if b.op == "num" else None)
for words, op in (("以上", ">="), ("以下", "<="), ("(より|を超えて)", ">")):
    rule("C", "{R}(が|は){R}(より|よりも){NUM}" + NUMBER + words + "(高い|大きい|多い|上の?|上がった|長い)", lambda x, y, n, op=op: e(op, e("-", x, y), n))
    rule("C", "{R}(が|は){R}(より|よりも){NUM}" + NUMBER + words + "(低い|小さい|少ない|下の?|下がった|短い)", lambda x, y, n, op=op: e(op, e("-", y, x), n))
    rule("C", "{R}(から|より){R}(が|で|に|は)?{NUM}" + NUMBER + words + "(上がった|増えた|伸びた|高い|高くなった)", lambda x, y, n, op=op: e(op, e("-", y, x), n))
    rule("C", "{R}(から|より){R}(が|で|に|は)?{NUM}" + NUMBER + words + "(下がった|減った|落ちた|低い|低くなった)", lambda x, y, n, op=op: e(op, e("-", x, y), n))
rule("S", "(各|それぞれの|どの){TEXT}(ごと)?(の|で|における)、?{S}", lambda c, s: per(c, s))
rule("S", "{TEXT}の?(分布|度数(分布)?|内訳|人数の内訳)", lambda c: e("each", c, e("count", None)))
rule("S", "{G}(は|が)?、?(全体の?|全部の?|全員の?)(うち)?(の)?、?(何%|何割|割合|何パーセント)", lambda g: e("rate", g, None))
rule("S", "{VALUE}(群|組|部|課|の人|人|グループ|チーム)?と{VALUE}(群|組|部|課|の人|人|グループ|チーム)?(で|では|とでは?|の間で)、?{R}の?{AGG}(は|が|に|の)?(どれくらい|どのくらい|どれだけ|何点)(違う|違いがある|差がある|の差)", lambda a, b, r, g: e("minus", e("agg", g, r, same(a.args[0], a)), e("agg", g, r, same(b.args[0], b))) if a.args[0] == b.args[0] and a != b else None)
rule("S", "{G}(で|では|の中で|の中での|について|のうち)、?{S}", lambda g, s: grouped(s, g) if s.op in ("agg", "count", "rate", "corr", "list") else None, 0.08)
rule("S", "{G}(なの|という人)?は、?(何人|何日|何回|何件|いくつ)(いる|ある|います|あります)?", lambda g: e("count", g))
rule("S", "{G}", lambda g: e("count", g), 0.5)
rule("S", "{R}の?{AGG}が" + MOST + "(高い|低い|大きい|小さい|多い|少ない|良い|悪い){TEXT}", lambda r, a, c: e("each", c, e("agg", a, r, None)))
rule("S", "(どの|どちらの){TEXT}の{R}(の平均)?が" + MOST + "(高い|低い|大きい|小さい|多い|少ない|長い|短い|良い|悪い)", lambda c, r: e("each", c, e("agg", "平均", r, None)))
rule("S", "{TEXT}で" + MOST + "{R}が(高い|低い|大きい|小さい|多い|少ない|長い|短い)の(は)?(どこ|どれ)?", lambda c, r: e("each", c, e("agg", "平均", r, None)))
rule("S", "(どの|どちらの){TEXT}(が|の方が|のほうが)、?{R}の?{AGG}(が|は)(高い|低い|大きい|小さい|多い|少ない)", lambda c, r, a: e("each", c, e("agg", a, r, None)))
rule("S", "{R}の?{AGG}と{AGG}の(差|違い)", lambda r, a, b: e("minus", e("agg", a, r, None), e("agg", b, r, None)) if a != b else None)
rule("S", "{R}と{R}(、|で|では|は|で、|では、|は、)?どちらの{AGG}が(高い|低い|大きい|小さい|多い|少ない)", lambda x, y, a: e("minus", e("agg", a, x, None), e("agg", a, y, None)) if x != y else None)
both = lambda p, q: e("and", p, q) if not clash(p, q) else None      # noqa: E731
rule("C", "{VALUE}(の)?" + WHO + "(の|で|、)?", lambda v: same(v.args[0], v) if v.op not in ("code", "common") else None, 0.05)
rule("C", "{NUM}(歳|才)以上{NUM}(歳|才)(未満|以下|まで)(の)?", lambda n, m: e("and", e(">=", AGE, n), e("<", AGE, m)))
for words, op in (("以上", ">="), ("以下", "<="), ("未満", "<"), ("(より上|を超える)", ">")):
    rule("C", "{NUM}(歳|才)" + words + "(の)?", lambda n, op=op: e(op, AGE, n))
rule("C", "{NUM}(代)(の)?", lambda n: e("and", e(">=", AGE, n), e("<", AGE, e("num", n.args[0] + 10))))
rule("C", "{PAIR}(が|は|の)(上がった|増えた|伸びた|高くなった|良くなった|上昇した|増加した)", lambda p: e(">", p[1], p[0]))
rule("C", "{PAIR}(が|は|の)(下がった|減った|落ちた|低くなった|悪くなった|低下した|減少した)", lambda p: e("<", p[1], p[0]))
rule("R", "{PAIR}の(変化量?|伸び|増加量?|上昇量?)", lambda p: e("-", p[1], p[0]))
rule("S", "{R}の?{AGG}が(一番)?(高い|低い|大きい|小さい|多い|少ない)のは、?(どの|どちらの?|どっちの?){TEXT}", lambda r, a, c: e("each", c, e("agg", a, r, None)))
rule("S", "{TEXT}(と|、|・|×){TEXT}(ごと|別|で)(の|に|で)?、?{S}", lambda c, d, s: e("each", c, e("each", d, s)) if c != d and s.op not in ("each", "minus") else None)
rule("S", "{R}を、?{TEXT}(ごとに|別に|で)", lambda r, c: e("each", c, e("list", e("agg", "平均", r, None), e("agg", "標準偏差", r, None))), 0.05)
rule("S", "{R}の(範囲|幅|レンジ)", lambda r: e("minus", e("agg", "最大", r, None), e("agg", "最小", r, None)))
rule("S", "{G}(は|が)(いる|いますか|ある|ありますか|います|あります|いた|いましたか)", lambda g: e("count", g))
rule("S", "(全|全部の|全体の|みんなの|全員の|すべての|全ての)(人|参加者|回答者|データ|行|生徒|学生)?の?、?{S}", lambda s: s, 0.02)
rule("S", "男女の(人数|数|内訳)", lambda: "sex")
rule("S", "平均{R}", lambda x: e("agg", "平均", x, None))
rule("S", "(最高|最大|一番高い|一番大きい){R}", lambda x: e("agg", "最大", x, None))
rule("S", "(最低|最小|一番低い|一番小さい){R}", lambda x: e("agg", "最小", x, None))
rule("S", "{TWO}(で|の|では|とで|の間の)(は)?、?{S}(の|が|に|は|を)?(差|違い|どれだけ違う|どれくらい違う|どのくらい違う)", lambda two, s: e("minus", *(grouped(s, g) for g in two)) if s.op in ("agg", "rate", "count") else None)
rule("S", "{TWO}(で|の|では|とで)(は)?、?{S}", lambda two, s: e("list", *(grouped(s, g) for g in two)) if s.op in ("agg", "rate", "count") else None, 0.1)
rule("TWO", "{VALUE}(群|組|部|課|の人|人|グループ|チーム)?と{VALUE}(群|組|部|課|の人|人|グループ|チーム)?", lambda a, b: (same(a.args[0], a), same(b.args[0], b)) if a.args[0] == b.args[0] and a != b else None)
rule("TWO", "{TEXT}(が|を|に){VALUE}(群|組|部|課|の人|人|グループ|チーム)?と{VALUE}(群|組|部|課|の人|人|グループ|チーム)?", lambda c, a, b: (same(c, a), same(c, b)) if a.args[0] == b.args[0] == c and a != b else None)
rule("S", "{TEXT}の(人数|件数|個数|数)", lambda c: e("each", c, e("count", None)), 0.05)
rule("R", "{R}を{COL}で割った(値|もの|数|商)?", lambda x, c: e("/", x, c))
rule("R", "{COL}(1|1人|1つ|1件|1回)?あたりの{R}", lambda c, x: e("/", x, c))
DIFFER = "(に|で|の間に|の間で|では|とで|によって|による)(は)?、?(有意な|有意に|統計的な|はっきりした)?(差|違い)(が|は)?(ある|あります|ない|出る|あると言える|見られる)?"
rule("S", "{R}(は|に|の|が)?、?{TEXT}" + DIFFER, lambda r, c: e("groups", r, c))
rule("S", "{TEXT}(で|によって|により)、?{R}(に|は|が)?(は)?、?(有意な|有意に|統計的な)?(差|違い)(が|は)?(ある|あります|ない|出る|あると言える|見られる)", lambda c, r: e("groups", r, c))
rule("S", "{TEXT}(で|によって|により)、?{R}(は|が)(有意に)?(違う|異なる|変わる)", lambda c, r: e("groups", r, c))
SHARE = "{G}(の)?(割合|比率|率)"
rule("S", SHARE + "(は|に|の|が)?、?{TEXT}" + DIFFER, lambda g, c: e("rates", g, c))
rule("S", "{TEXT}(で|によって|により)、?" + SHARE + "(に|は|が)?(は)?、?(有意な|有意に|統計的な)?((差|違い)(が|は)?(ある|あります|ない|出る|あると言える|見られる)|違う|異なる|変わる)", lambda c, g: e("rates", g, c))
IS = "(有意な|有意に|統計的な|はっきりした)?((差|違い)(が|は)?(ある|あります|ない|出る|あると言える|見られる)|違う|異なる)"
rule("S", "{TWO}(で|の間で|の間に|では|とで)(は)?、?{R}(に|は|が|の)?、?" + IS, lambda two, r: e("groups", r, two[0].args[0], e("or", *two)))
rule("S", "{R}(は|に|の|が)?、?{TWO}(で|の間で|の間に|では|とで)(は)?、?" + IS, lambda r, two: e("groups", r, two[0].args[0], e("or", *two)))
rule("S", "{TWO}(で|の間で|の間に|では|とで)(は)?、?" + SHARE + "(に|は|が|の)?、?" + IS, lambda two, g: e("rates", g, two[0].args[0], e("or", *two)))
rule("S", SHARE + "(は|に|の|が)?、?{TWO}(で|の間で|の間に|では|とで)(は)?、?" + IS, lambda g, two: e("rates", g, two[0].args[0], e("or", *two)))
rule("S", "{R}と{R}" + DIFFER, lambda x, y: e("paired", x, y) if x != y else None)
rule("S", "{PAIR}(は|が)(有意に)?(変化した|変わった|上がった|下がった|増えた|減った)", lambda p: e("paired", *p))
# 検定のくだけた尋ね方。「比べる値」と「組」が1つずつ見つかり、残りが、意味の決まったつなぎの語だけなら読む。知らない語が残れば、読まない
FILL = ("((?:ほうが|方が|は|が|を|に|の|で|と|も|、|か|より|よりも|から|間|平均|それぞれ|ごと|別|によって|によれば|により|による|について|有意|統計的|はっきり|した|な|本当に|差|違い|ちがい|違う|違います|違った|違って|異なる|異なります|変わる|変わります|変わった|変わらない|変化|減った|減る|増えた|増える|下がった|下がる|上がった|上がる|同じ|等しい|関係|関連|影響|"
        "ある|あった|あります|ありますか|いる|する|して|出る|出た|見られる|見られた|言える|言えます|かどうか|調べて|調べたい|知りたい|比べて|比べる|比べたい|比較して|比較したい|比較する|比較|検定して|検定|教えて|ください|高い|高く|高かった|長い|長く|長かった|短い|短く|短かった|低い|低く|低かった|多い|多く|少ない|大きい|小さい)*)")
INTENT = re.compile("ほうが|方が|同じ|等し|差|違|ちが|異な|変わ|有意|関係|関連|影響|比べ|比較|検定|より|減っ|減る|増え|下が|上が")
MAN = "(?:(?:の|した|だった|な)?(?:人たち|人|者|方|子|児童|生徒|学生|教師|教員|先生|患者|社員|客|会員|参加者|回答者|群|組|グループ|側)(?:のほう|の方)?|のほう|の方)?"
rule("WAY", "((2|3|4|5|二|三)つの|どの|各|それぞれの)?{TEXT}(の(有無|種類|ちがい|違い))?", lambda c: (c, None, False))
SAME_COLUMN = lambda a, b: (a.args[0], (same(a.args[0], a), same(b.args[0], b)), False) if a.args[0] == b.args[0] and a != b and "common" not in (a.op, b.op) else None      # noqa: E731
BESIDE = MAN + "(と|は、?|が|、|や|より|よりも|に比べて|と比べて)"
rule("WAY", "{VALUE}" + BESIDE + "{VALUE}" + MAN, SAME_COLUMN)
rule("WAY", "{VALUE}(と|、|・){VALUE}(と|、|・){VALUE}" + MAN, lambda a, b, c: (a.args[0], tuple(same(v.args[0], v) for v in (a, b, c)), False) if a.args[0] == b.args[0] == c.args[0] and len({a, b, c}) == 3 else None)
rule("ONE", "{VALUE}(した|だった|な|の)?(人|者|群|ほう|方)(のほう|の方)?", lambda v: (v.args[0], None, True))
rule("ONE", "{TEXT}(が|を|に|の)?{VALUE}(した|だった|な|の)?(人|者|群|ほう|方)(のほう|の方)?", lambda c, v: (c, None, True) if c == v.args[0] else None)
rule("WAY", "{TEXT}(が|を|に|の)?{VALUE}" + BESIDE + "{VALUE}" + MAN, lambda c, a, b: SAME_COLUMN(a, b) if c == a.args[0] else None)
rule("WAY", "{TEXT}(が|を|に|の)?{VALUE}" + BESIDE + "{TEXT}(が|を|に|の)?{VALUE}" + MAN, lambda c, a, d, b: SAME_COLUMN(a, b) if c == d == a.args[0] else None)
rule("WAY", "{TEXT}(に|を|が|で)?[ぁ-ん一-龥]{0,4}(いる|ある|した|する)(人|者|群)と、?(いない|ない|しない|していない|してない|しなかった)(人|者|群)", lambda c: (c, None, True))
rule("WAY", "{VALUE}(した|だった|な|の)?(人|者)と、?(していない|しない|でない|そうでない|してない|じゃない|しなかった)(人|者)", lambda v: (v.args[0], None, True) if v.op == "value" else None)
rule("ONE", "{TEXT}(を|に|が|の)?(受けた|受けている|した|している|ある|いる|参加した|参加している|使った|使っている)(人|者|群)(のほう|の方)?", lambda c: (c, None, True))
rule("OUT", "{R}", lambda x: ("groups", x))
rule("OUT", "{TEXT}の有無", lambda c: ("kinds", c))
rule("OUT", "平均{R}", lambda x: ("groups", x))
rule("OUT", SHARE, lambda g: ("rates", g))
rule("OUT", "{TEXT}(した人|する人|ありの人)?の?(割合|比率|率)", lambda c: ("kinds", c))
rule("YES", "{TEXT}", lambda c: ("kinds", c))                          # 「ある・ない」のように2つに分かれる列。割合を比べる


YES = re.compile("ある|あり|有り?|はい|する|した|している|いる|受けた|合格|成功|正解|○|1|yes|true|y", re.I)


def loose(out, way):
    column, two, only = way
    if column in out[1].args or column in [y for x in out[1].args if isinstance(x, E) for y in x.args]:              # 組と、比べる値が、同じ列
        return None
    return e("loose", e(out[0], out[1], column, *([e("or", *two)] if two else [])), only)


rule("S", "{OUT}" + FILL + "{WAY}" + FILL, lambda out, way: loose(out, way), 0.5)
rule("S", "{WAY}" + FILL + "{OUT}" + FILL, lambda way, out: loose(out, way), 0.5)
rule("S", "{WAY}" + FILL + "{YES}" + FILL, lambda way, out: loose(out, way), 0.55)
rule("S", "{YES}(は|に|が|も)、?{WAY}" + FILL, lambda out, way: loose(out, way), 0.55)
rule("S", "{R}(より|よりも|から|と|は|に比べて){R}" + FILL, lambda x, y: e("loose", e("paired", x, y), False) if x != y else None, 0.45)
rule("S", "{OUT}(は|が)、?{ONE}(が|で|は)" + FILL, lambda out, way: loose(out, way), 0.5)
rule("S", "{ONE}(が|は|で|、)" + FILL + "{OUT}" + FILL, lambda way, out: loose(out, way), 0.5)
# 重回帰: 「数学を、英語と勉強時間で予測すると？」
for one in ("{COL}", "{TEXT}"):
    rule("MANY", one, lambda c: (c,))
    rule("MANY", "{MANY}(と|、|・|や|と、|に加えて)" + one, lambda xs, c: (*xs, c) if c not in xs else None)
def crossed(y, xs):
    """かけ合わせの効果。どちらも文字の列なら、2つの組分けの分散分析。ほかは重回帰。"""
    if len(xs) != 2 or y in xs:
        return None
    return twice(y, *xs) if all(x.op == "text" for x in xs) else many(y, (*xs, e("times", *xs)))


for one in ("{COL}", "{TEXT}"):                                             # 「残業が満足度に与える影響は、働き方で違う？」。影響の大きさを比べるので、かけ合わせの効果
    for two in ("{COL}", "{TEXT}"):
        for form in (one + "(が|の){R}(に|へ)(の)?(与える|及ぼす|対する)?(影響|効果)", "{R}(に対する|への)" + one + "の(影響|効果)"):
            rule("S", form + "(は|が)、?" + two + "(で|によって|により)(違う|異なる|変わる)", lambda *a, turn=form.startswith("{R}"): crossed(*((a[0], a[1:]) if turn else (a[1], (a[0], a[2])))))
def split(p, q, r):
    """条件で分けた2つの組を比べる。「経験が10年以上の人は、10年未満の人より困難感が高い？」"""
    if any(x.op == "and" and "common" in [y.args[1].op for y in x.args if y.op == "is"] for x in (p, q)):          # 「使用した人」を、「使用」かつ別の列の「した」と読まない
        return None
    return e("split", r, p, q) if p != q and r.op == "col" and r not in columns_in(p) + columns_in(q) else None


columns_in = lambda x: [x] if x.op == "col" else [z for y in x.args if isinstance(y, E) for z in columns_in(y)]      # noqa: E731
AGAINST = "(より|よりも|で|では|とで|とでは|に比べて|と比べて)(は|も)?、?{R}(が|は|に|も|の平均が|の平均は|の平均に)?、?(有意に|有意な)?(高い|長い|多い|大きい|低い|短い|少ない|小さい|(差|違い)(が|は)?(ある|あります|ない)|違う|異なる)"
rule("S", "{G}(と|は|が|、)、?{G}" + AGAINST, split, 0.9)
for words, op in (("以上", ">="), ("以下", "<="), ("未満", "<"), ("(より上|を超える|超)", ">")):
    rule("S", "{G}(と|は|が|、)、?{NUM}" + NUMBER + words + "(の)?" + WHO + "?" + AGAINST, lambda p, n, r, op=op: split(p, e(op, p.args[0], n), r) if p.op in (">=", "<=", "<", ">") else None, 0.85)
rule("S", "{R}から{R}(へ|まで)?の(変化|伸び|低下|上昇)(は|が|に)、?(有意(な変化)?|統計的に有意|意味)?(と言える|がある|ある|である)?", lambda x, y: e("paired", x, y) if x != y else None, 0.05)
matrix = lambda xs: e("matrix", *xs) if len(xs) > 1 and all(x.op == "col" for x in xs) else None      # noqa: E731
rule("S", "{MANY}(の|で)、?(相関表|相関行列|相関係数の表)(を(出して|作って|見たい))?", matrix)
rule("S", "{MANY}(の|の間の|どうしの|同士の)、?相関(係数|関係)?(は|が)?(ある)?", lambda xs: matrix(xs) if len(xs) > 2 else None)
again = lambda *xs: e("again", *xs) if len(set(xs)) == len(xs) and all(x.op == "col" for x in xs) else None      # noqa: E731
for n in (3, 4, 5, 6):
    rule("S", "(と|、|・|と、)".join(["{R}"] * n) + "(の)?" + DIFFER, again)
    rule("S", "(と|、|・|と、)".join(["{R}"] * n) + "(で|の間で)(は)?、?(有意に)?(違う|異なる|変わる)", again)
for one in ("{COL}", "{TEXT}"):                                             # 「経験年数と困難感の関係は、学校種で違う？」
    rule("S", "{R}と{R}の(関係|関連|相関)(は|が)、?" + one + "(で|によって|により)(違う|異なる|変わる)", lambda x, y, c: crossed(y, (x, c)) if x.op == "col" and x != y else None)
rule("S", "{SPAN}(の)?(平均(点|値)?(の)?)?" + DIFFER, lambda cs: again(*cs) if len(cs) > 2 else None)
rule("S", "{SPAN}(の|の間の|どうしの)相関(表|行列|係数)?(は|を(出して|見たい))?", lambda cs: matrix(cs))
for some in ("{SPAN}", "{MANY}"):
    rule("S", some + "(の|で)、?(信頼性(係数)?|(クロンバックの)?(アルファ|α|アルファー)(係数)?|内的整合性|内的一貫性)(は|を(出して|計算して))?", lambda cs: e("alpha", *cs) if len(cs) > 1 and all(x.op == "col" for x in cs) else None)
rule("S", "{SPAN}の{AGG}", lambda cs, a: e("list", *(e("agg", a, c, None) for c in cs)))
rule("S", "{R}(の(得点|点数|値))?が(高い|長い|多い|大きい|低い|短い|少ない|小さい)" + WHO + "は、?{R}(の(得点|点数|値))?(が|も)(高い|長い|多い|大きい|低い|短い|少ない|小さい)", lambda x, y: e("corr", x, y, None) if x != y else None, 0.05)
twice = lambda y, a, b: e("twice", y, a, b) if a != b and a.op == b.op == "text" and y.op not in ("/", "agg") else None      # noqa: E731
rule("S", "{R}(は|に|の|が)?、?{TEXT}(と|や|、|・){TEXT}" + DIFFER, twice)
rule("S", "{R}(は|が)、?{TEXT}(と|や|、|・){TEXT}(で|によって|により)(有意に)?(違う|異なる|変わる)", twice)
rule("S", "{TEXT}(と|や|、|・){TEXT}(で|によって|により)、?{R}(に|は|が)?(は)?、?(有意な|有意に|統計的な)?(差|違い|違う|異なる|変わる)(が|は)?(ある|あります|ない|出る|あると言える|見られる)?", lambda a, b, y: twice(y, a, b))
many = lambda y, xs: e("many", y, *xs) if y not in xs and not (y.op == "/" or y.op == "agg") else None      # noqa: E731
rule("S", "{R}(に|への|に対する|について|で)、?(は)?、?{MANY}(の|に|に?は)、?(交互作用|相互作用)(が|は)?(ある|あります)?(か)?", crossed)
rule("S", "{MANY}(の|に|に?は)、?(交互作用|相互作用)(が|は|で)?、?{R}(に|を|への)?(影響|予測|ある)?(する|ある)?", lambda xs, y: crossed(y, xs))
HOW = "(どれくらい|どのくらい|どの程度|どれだけ)?(うまく)?"
GUESS = "(予測|説明|予想|決ま)(する(式|モデル)(を(作って|作りたい|立てて))?|できる式|すると|る|って|して|した(い|ら|とき)|する|できる(割合|程度)?|される|できますか|してください)?(どうなる|どうなりますか)?"
rule("S", "{R}(を|は)、?(重回帰で、?)?{MANY}(で|から|によって|を使って)、?" + HOW + GUESS, many)
rule("S", "{MANY}(で|から|によって|を使って|は、?|が、?)、?(重回帰で、?)?{R}(を|は)、?" + HOW + GUESS, lambda xs, y: many(y, xs))
rule("S", "{MANY}(が|は|の)、?{R}(に|への|に対する)、?(どう|どのように|どれくらい|どのくらい|どの程度)?(与える|およぼす|及ぼす)?(影響|効果)(する|している|を与える|を与えている|は|がある)?(どれくらい|どのくらい|どの程度)?(ある)?", lambda xs, y: many(y, xs) if len(xs) > 1 or xs[0].op == "col" else None)          # 文字の列1つなら、組で比べる検定にする
rule("S", "{R}に(一番|いちばん|最も)?影響(する|している|を与える|を与えている)(の|要因|もの|列|項目)は、?{MANY}(の(うち|中で?|なかで?)?、?(どれ|どちら))?", many)
rule("S", "{R}を(目的変数|従属変数|被説明変数)(に|と|とし|にし)?て?、?{MANY}を(説明変数|独立変数|予測変数)(に|と)(した|して|する)?、?(重回帰(分析)?|回帰(分析)?)(して|をして|する)?", many)
rule("S", "{MANY}を(説明変数|独立変数|予測変数)、?{R}を(目的変数|従属変数|被説明変数)(に|と)(した|して|する)?、?(重回帰(分析)?|回帰(分析)?)(して|をして|する)?", lambda xs, y: many(y, xs))
rule("S", "(目的変数|従属変数|被説明変数)(は|が|を|に)、?{R}(で)?、?(説明変数|独立変数|予測変数)(は|が|を|に)、?{MANY}(で|にして)?", many)
rule("S", "{R}(は|が)、?{MANY}(の|から|による)影響を?(受ける|受けている|受けて(いる)?)", many)
rule("S", "{G}の、?{S}", lambda g, s: grouped(s, g) if s.op == "list" else None, 0.1)
rule("S", "{MANY}(、|で|では|で、|では、)?(どちら|どれ)が(一番|より)?、?{R}と(の)?(関係|関連|相関)が?(強い|高い|ある)", lambda xs, y: e("list", *(e("corr", x, y, None) for x in xs)) if len(xs) > 1 and y not in xs and all(x.op == "col" for x in xs) else None)
rule("S", "{MANY}(の中で|のうち|の中では|のうちで)、?{R}と(一番|いちばん|最も)(関係|関連|相関)が?(の)?(強い|高い|ある)(の|列|もの)?", lambda xs, y: e("list", *(e("corr", x, y, None) for x in xs)) if len(xs) > 1 and y not in xs and all(x.op == "col" for x in xs) else None)
rule("S", "{R}と(一番|いちばん|最も)(関係|関連|相関)が?(の)?(強い|高い|ある)のは、?{MANY}(の(うち|中で?|なかで?)?、?(どれ|どちら))?", lambda y, xs: e("list", *(e("corr", x, y, None) for x in xs)) if len(xs) > 1 and y not in xs and all(x.op == "col" for x in xs) else None)
rule("S", "{G}(では|で、|だけで見ると|だけで見て|だけで|に限ると|に限って|の中で|の中では|のうち)、?{S}", lambda g, s: e("where", g, s) if s.op in ("loose", "groups", "twice", "again", "matrix", "alpha", "split", "rates", "paired", "many", "cross") else grouped(s, g) if s.op in ("agg", "count", "rate", "corr", "list") else None, 0.05)
rule("S", "{VALUE}" + MAN + "の?{OUT}(は|が|と|より){VALUE}" + MAN + "の?" + FILL, lambda a, out, b: loose(out, way) if (way := SAME_COLUMN(a, b)) else None, 0.5)
rule("S", "{TEXT}(と|、|・|×|別の?){TEXT}(の|で|を)?、?(人数の)?(クロス集計(表)?|クロス表|集計表|表)(して|した(い|もの)|は|を出して|を作って|を見たい)?", lambda c, d: e("cross", c, d) if c != d else None)
rule("S", "{TEXT}と{TEXT}" + FILL, lambda c, d: e("loose", e("both", c, d), False) if c != d else None, 0.5)

COMMA = "(と|、|・|、?および)"
rule("S", "{R}の?{AGG}" + COMMA + "{AGG}", lambda r, a, b: e("list", e("agg", a, r, None), e("agg", b, r, None)) if a != b else None)
rule("S", "{R}の?{AGG}" + COMMA + "{AGG}" + COMMA + "{AGG}", lambda r, a, b, c: e("list", *(e("agg", x, r, None) for x in (a, b, c))) if len({a, b, c}) == 3 else None)
rule("S", "{R}" + COMMA + "{R}の(それぞれの)?{AGG}", lambda x, y, a: e("list", e("agg", a, x, None), e("agg", a, y, None)) if x != y else None, 0.05)
rule("S", "{VALUE}(のほうが|の方が|は|が){VALUE}(より|よりも)、?{R}(が|は|の平均が|の平均は)(高い|低い|多い|少ない|大きい|小さい)", lambda a, b, r: e("minus", e("agg", "平均", r, same(a.args[0], a)), e("agg", "平均", r, same(b.args[0], b))) if a.args[0] == b.args[0] and a != b else None)
rule("G", "{C}(の)?" + WHO + "?(たち)?", lambda c: c)
IN = "(の中で|のなかで|の中での|のうち|における|では|の|だけの|についての|について)(、)?"
rule("S", "{R}の?{AGG}", lambda r, a: e("agg", a, r, None))
rule("S", "{G}" + IN + "{R}の?{AGG}", lambda g, r, a: e("agg", a, r, g))
rule("S", "{R}の{G}" + IN + "{AGG}", lambda r, g, a: e("agg", a, r, g), 0.2)
rule("S", "{G}" + "の、?" + "{R}(の点数|の値)?", lambda g, r: e("show", r, g), 0.4)
rule("S", "{G}(の)?(人数|数|個数|件数|行数|日数|回数|店数)", lambda g: e("count", g))
rule("S", "{G}(は|が|って)?、?(全部で|全体で|合計で|合わせて)?(何人|何日|何回|何店|何校|いくつ|何件|何行|何個|どれくらい|どのくらい)(いる|ある|いた|あった|います|あります|いました)?", lambda g: e("count", g))
rule("S", "{G}(の|は|が)?、?(割合|比率|パーセント|何%|何％|何割|率)", lambda g: e("rate", g, None))
rule("S", "{G}" + IN + "{G}(の|は|が)?、?(割合|比率|パーセント|何%|何％|何割|率)", lambda a, g: e("rate", g, a))
rule("S", "(全体の?|全部の?)?(人数|行数|件数)", lambda: e("count", None))
rule("S", "(全体の?|全部で?)?(何人|何行|何件)(いる|ある|いますか|ありますか)?", lambda: e("count", None))
rule("S", "{R}と{R}の?(相関係数|相関)(関係)?", lambda x, y: e("corr", x, y, None) if x != y else None)
rule("S", "{G}" + IN + "{R}と{R}の?(相関係数|相関)", lambda g, x, y: e("corr", x, y, g) if x != y else None)
rule("S", "{TEXT}(ごと|別|によって|それぞれ)(に|の|で|に見た|に見ると)?、?{S}", lambda c, s: per(c, s))
rule("S", "{R}の?{AGG}を?{TEXT}(ごと|別)(に)?", lambda r, a, c: e("each", c, e("agg", a, r, None)))
rule("S", "{S}と{S}の(差|違い)", lambda a, b: e("minus", a, b) if a.op == b.op and a.op in ("agg", "count", "rate") else None, 0.05)
rule("S", "{VALUE}(群|組|部|課|の人|人|グループ|チーム)?と{VALUE}(群|組|部|課|の人|人|グループ|チーム)?(で|の|とで)(は)?、?{R}の?{AGG}(の|が|に)?(差|違い|どれだけ違う|どれくらい違う)", lambda a, b, r, g: e("minus", e("agg", g, r, same(a.args[0], a)), e("agg", g, r, same(b.args[0], b))) if a.args[0] == b.args[0] and a != b else None)

rule("VALUE", "{VALUE}{TEXT}", lambda v, c: v if v.args[0] == c else None)
rule("TEXT", "{TEXT}(の?(種類|区分|グループ))", lambda c: c)
rule("S", "{S}を?{TEXT}(ごと|別)(に|で)?", lambda s, c: per(c, s), 0.05)
rule("S", "{S}は{S}(より|よりも|と比べて|に比べて)(どれだけ|どれくらい|どのくらい|何点|いくつ)(高い|低い|違う|大きい|多い)", lambda a, b: e("minus", a, b) if a.op == b.op and a.op in ("agg", "count", "rate") else None)
rule("S", "{R}が(高い|長い|多い|大きい|低い|短い|少ない|小さい|上がる|下がる|増える|減る|伸びる|進む|高くなる|低くなる|長くなる|短くなる)" + WHO + "?ほど、?{R}(が|は|も)(高い|長い|多い|大きい|低い|短い|少ない|小さい|良い|悪い|上がる|下がる|増える|減る|高くなる|低くなる|長くなる|短くなる|良くなる|悪くなる)", lambda x, y: e("corr", x, y, None) if x != y else None)
rule("S", "{TEXT}(によって|により|ごとに|別に|で)、?{TEXT}(に|は|が|の)、?(有意な|有意に)?(違い|差|違う|異なる|変わる)(が|は)?(ある|あります|ない)?", lambda c, d: e("loose", e("both", c, d), True) if c != d else None, 0.1)
rule("S", "{R}が" + MOST + "(高い|低い|大きい|小さい|多い|少ない|長い|短い|良い|悪い){TEXT}", lambda r, c: e("each", c, e("agg", "平均", r, None)), 0.1)
rule("S", "{R}が(高い|長い|多い|大きい|低い|短い|少ない|小さい|増える|減る|上がる|下がる|高くなる|低くなる|長くなる|短くなる)(と|ほうが|方が|と、|ほうが、|方が、){R}(が|は|も)(高い|長い|多い|大きい|低い|短い|少ない|小さい|良い|悪い|上がる|下がる|増える|減る|高くなる|低くなる|長くなる|短くなる|良くなる|悪くなる)", lambda x, y: e("corr", x, y, None) if x != y else None)
rule("C", "{TEXT}の{VALUE}(の)?", lambda c, v: same(c, v) if v.args[0] == c and v.op == "value" else None, 0.05)
rule("S", "{PAIR}(に|で|の)?(は)?、?" + FILL, lambda p: e("loose", e("paired", *p), False), 0.45)
rule("S", "{R}と{R}(に|の|の間に|は|には)?(は)?(関係|関連|相関)(が|は)?(ある|あります)?", lambda x, y: e("corr", x, y, None) if x != y else None, 0.05)
rule("S", WHO + "?(は|の)?、?(全体で|全部で|全員で|合計で)、?(何人|何行|何件)(いる|ある)?", lambda: e("count", None))
for word, pattern in (("平均", "平均(値|点)?"), ("中央値", "(中央値|真ん中の(値|点))"), ("分散", "(不偏)?分散"), ("標準偏差", "(標準偏差|SD|ばらつき|散らばり)"), ("合計", "(合計(点|値)?|総和|総計)"),
                      ("最大", "(最大(値)?|最高(点|値)?|一番(高い|大きい)(値|点|数)?|いちばん(高い|大きい)(値|点|数)?)"), ("最小", "(最小(値)?|最低(点|値)?|一番(低い|小さい)(値|点|数)?|いちばん(低い|小さい)(値|点|数)?)")):
    rule("AGG", pattern, lambda w=word: w)
TAIL = re.compile(r"((を|が)?(求めて|教えて|出して|計算して|調べて|知りたい|見たい|見せて|比べて|比較して|比べたい|比べる|比較する|求める|調べる|出す|計算する|表示して)(ください|下さい|ほしい|欲しい)?|は(いくつ|何点|どれくらい|どのくらい|どれだけ|何人|何日|いくら|何時間|何分|何円|何歳|何|どう|どこ|どれ|どの?組)?(ですか|なのか|です|か|だろう)?|(ですか|なのか|です|でしょうか|か))?[。？?！!]*$")


def added(columns):
    out = columns[0]
    for c in columns[1:]:
        out = e("+", out, c)
    return out


AGE = e("col", "年齢")


def clash(p, q):
    """同じ文字の列が、同時に2つの値になることはない（「男女の人数」を「男かつ女」と読まない）。"""
    flat = lambda x: [z for y in x.args for z in flat(y)] if x.op == "and" else [x]      # noqa: E731
    seen = [x for x in flat(p) + flat(q) if x.op == "is"]
    return any(x.args[0] == y.args[0] and x != y for x in seen for y in seen) or bool(set(flat(p)) & set(flat(q)))


def same(c, v):
    """列 c が値 v。数の列は、数として比べる。"""
    return e("==", e("col", c.args[0]), e("num", Fraction(v.args[1]))) if v.op in ("code", "grade") else e("is", c, e("value", c, v.args[1]))


def compared(op, r, b):
    if b.op == "agg" and b.args[1] is None:                        # 「前が平均以上」の平均は、前の平均
        b = e("agg", b.args[0], r, None)
    return e(op, r, b) if r != b else None


ALIKE = {w: group for group in (["男", "男性", "男子", "男の人", "男の子"], ["女", "女性", "女子", "女の人", "女の子"], ["はい", "ある", "あり", "有"], ["いいえ", "ない", "なし", "無"]) for w in group}


COMMON = re.compile(WHO)                                             # 「雨の日」の「日」のように、値と同じ形の、ふつうの名詞。値として読むのは、列の名前がそばにあるときだけ
WEEK = "月火水木金土日"


class Table:
    """CSV の列。数だけの列と、文字の列に分ける。"""

    def __init__(self, names, rows):
        self.names, self.rows = names, rows
        self.numeric, self.text = {}, {}
        for n in names:
            cells = [r[n].strip() for r in rows if (r[n] or "").strip()]
            try:
                if cells:
                    [Fraction(c) for c in cells]
                    self.numeric[n] = cells
                    if len(set(cells)) <= 12 and all(re.fullmatch(r"\d+", c) for c in cells):          # 1・2 で組を表す列は、文字としても読める
                        self.text[n] = cells
            except (ValueError, ZeroDivisionError):
                self.text[n] = cells


def plain(text):
    return re.sub(r"\s+", "", unicodedata.normalize("NFKC", text)).replace("｣", "」")


class Reader:
    def __init__(self, table):
        self.square = False                                               # 「カイ2乗検定で」と言われたか
        self.table = table
        self.columns = {plain(n): n for n in table.numeric}
        self.texts = {plain(n): n for n in table.text}
        self.values = {}
        self.pairs = {}
        for n, cells in table.text.items():
            for c in dict.fromkeys(cells):
                for spoken in ALIKE.get(plain(c), [plain(c)]):
                    self.values.setdefault(spoken, []).append((n, c))
            if {plain(c) for c in cells} & {"男", "男性", "男子"} and {plain(c) for c in cells} & {"女", "女性", "女子"}:
                self.texts["男女"] = self.texts["性"] = n                     # 「男女差」「性差」
            if set(cells) and {plain(c) for c in cells} <= set(WEEK):
                for c in dict.fromkeys(cells):
                    self.values[f"{plain(c)}曜"] = self.values[f"{plain(c)}曜日"] = [(n, c)]
            if n in table.numeric and plain(n) == "学年":
                for c in dict.fromkeys(cells):
                    self.values[f"{plain(c)}年生"] = [(n, c)]                 # 「2」だけでは、どの列のことか分からないので読まない
                    if n == "学年":
                        self.values[f"{plain(c)}年"] = [(n, c)]

    def read(self, question):
        """読み方。[(点, 式)]。点の小さい順。"""
        s = plain(question)
        self.s = s = s[:TAIL.search(s).start()] or s
        whole = plain(question).rstrip("。?!")
        found = {}
        for text, extra in dict.fromkeys([(s, 0.0), (whole, 0.0), *((x, 0.2) for y in (s, whole) for x in self.twins(y)), (re.sub("(なのですか|なのか|でしょうか|ですか|か)$", "", whole), 0.0)]):
            self.s = text
            self.look = lru_cache(None)(self._look)
            for x, c in self.look("S", 0, len(text)).items():
                inner = x.args[1] if x.op == "where" else x
                if inner.op == "loose":
                    if (inner := self.tight(inner, text)) is None:
                        continue
                if inner.op == "many" and any(y.op == "text" and y.args[0] in self.table.numeric for y in inner.args):
                    continue                                              # 数の列は、数として使う
                if "年齢" not in self.table.names and "年齢" in used(x):          # 「80代の人」。年齢の列がなければ、ほかの列の値「80代」だけを考える
                    continue
                if inner.op == "twice" and any(y.args[0] in self.table.numeric and (re.search("作用|影響|効果", text) or len(set(self.table.text[y.args[0]])) > 6) for y in inner.args[1:]):
                    continue                                              # 数の列は、値の種類が少なく、「差」と尋ねたときだけ、組として使う
                if inner.op in ("groups", "rates") and len(inner.args) > 2 and len(set(self.table.text[inner.args[1].args[0]])) == len(inner.args[2].args):
                    inner = e(inner.op, *inner.args[:2])                  # 名前を挙げた組で、全部
                x = e("where", x.args[0], inner) if x.op == "where" else inner
                found[x] = min(found.get(x, 99), c + extra)
        if any(x.op == "again" for x in found):                             # 「1回目と2回目と3回目で」。数の列を組として使う読み方より、くり返しの比較
            found = {x: c for x, c in found.items() if x.op not in ("twice", "groups")}
        return sorted(((c, n, x) for n, (x, c) in enumerate(found.items())), key=lambda t: t[:2])

    def twins(self, text):
        """「夏と冬でストレスに差はある？」を、「夏のストレスと冬のストレスで差はある？」に言いかえる（その2つの列があるとき）。"""
        names, out = list(self.columns), []
        for a in names:
            for b in names:
                size = 0
                while size < min(len(a), len(b)) and a[-1 - size] == b[-1 - size]:
                    size += 1
                tail = a[len(a) - size:]
                if "の" in tail[1:]:                                      # 「1学期の満足度」と「3学期の満足度」では、「学期」を前に残す
                    size = len(tail) - tail.index("の", 1)
                stem, one, two = a[len(a) - size:].lstrip("の"), a[:len(a) - size], b[:len(b) - size]
                if a == b or len(stem) < 2 or not one or not two or text.count(stem) != 1 or a in text or b in text:
                    continue
                p, q, s = map(re.escape, (one, two, stem))
                for pattern in (f"{p}(?P<and>と|より|から){q}(で|では|の|、)?、?{s}(に|は|が|の)?", f"{s}(は|が|に|で)、?{p}(?P<and>と|より|よりも|から){q}"):
                    if m := re.search(pattern, text):
                        out.append(text[:m.start()] + a + m["and"] + b + ("で" if m.re.pattern.startswith(p) else "") + text[m.end():])
        return out

    def tight(self, x, text):
        """くだけた尋ね方を、検定に決める。決められなければ None。"""
        test, only = x.args
        kinds = lambda c: list(dict.fromkeys(self.table.text[c.args[0]]))      # noqa: E731
        if not INTENT.search(text):
            return None
        if test.op == "both":                                          # 「性別と合否に関係はある？」。2つに分かれるほうを、割合にする
            c, d = test.args
            if not only and not re.search("関係|関連", text):
                return None
            for out, way in ((d, c), (c, d)):
                if len(kinds(out)) == 2 and len(kinds(way)) <= 10 and not self.square:
                    return self.tight(e("loose", e("kinds", out, way), False), text)
            return e("cross", c, d)                                    # どちらも3つ以上に分かれるなら、カイ2乗検定
        if test.op == "paired":
            return None if re.search("関係|関連|影響|効果", text) else test
        if only and len(kinds(test.args[1])) != 2:
            return None
        if test.args[1].args[0] in self.table.numeric and len(kinds(test.args[1])) > 6:                         # 数の列は、値の種類が少ないときだけ、組として読む
            return None
        if test.op == "kinds":
            out = test.args[0]
            if len(kinds(out)) != 2:
                return None
            met = next((k for k in kinds(out) if YES.fullmatch(k)), next((k for k in kinds(out) if not re.search("ない|なし|なかった|未|不|非|無|×|いいえ|^0$", k)), kinds(out)[0]))
            return e("rates", same(out, e("code" if out.args[0] in self.table.numeric else "value", out, met)), *test.args[1:])
        return test

    def atom(self, sort, t):
        q = re.sub(r"^[「『\"'](.*)[」』\"']$", r"\1", t)
        if sort == "NUM":
            if m := re.fullmatch(r"(\d+(?:\.\d+)?)([万千])(\d{0,3})", t):                 # 1万、2千
                return [e("num", Fraction(m[1]) * {"万": 10000, "千": 1000}[m[2]] + int(m[3] or 0))]
            return [e("num", Fraction(t))] if re.fullmatch(r"-?\d+(\.\d+)?", t) else []
        if sort == "COL":
            if q in self.columns:
                return [e("col", self.columns[q])]
            near = [c for c in self.columns if len(q) > 1 and (c.startswith(q) or c.endswith(q))]          # 「事前」で、事前不安の列（ほかに当てはまる列がないとき）
            return [e("col", self.columns[near[0]])] if len(near) == 1 else []
        if sort == "PAIR":                                             # 「不安」で、事前不安と事後不安の2列
            return [(e("col", self.columns[a]), e("col", self.columns[b])) for one, two in (("事前", "事後"), ("前", "後"), ("プレ", "ポスト"), ("pre", "post"))
                    for a, b in (((one + q, two + q)), (q + one, q + two), (f"{q}_{one}", f"{q}_{two}")) if a in self.columns and b in self.columns][:1] if q else []
        if sort == "TEXT":
            return [e("text", self.texts[q])] if q in self.texts else []
        if sort == "VALUE":
            return [e("common" if n not in self.table.numeric and COMMON.fullmatch(q) else "value" if n not in self.table.numeric else "grade" if q.endswith("年生") or n == "学年" and q.endswith("年") else "code", e("text", n), c) for n, c in self.values.get(q, [])]
        if sort == "SPAN":                                             # 問1から問4、問1〜問4、問1と問2と問3
            names = list(self.columns)
            if (m := re.fullmatch(r"(.+?)(?:から|~|〜|～|-)(.+?)(?:まで)?", t)) and m[1] in names and m[2] in names and names.index(m[1]) < names.index(m[2]):
                return [tuple(e("col", self.columns[x]) for x in names[names.index(m[1]):names.index(m[2]) + 1])]
            parts = re.split("[と、・]", t)
            return [tuple(e("col", self.columns[x]) for x in parts)] if len(parts) > 2 and all(x in names for x in parts) else []
        return []

    def _look(self, sort, i, j):
        """s[i:j] を種類 sort として読む。{式: 点}"""
        out = {x: 0.0 for x in self.atom(sort, self.s[i:j])}
        for left, items, build, cost in RULES:
            if left != sort:
                continue
            for args, c in self.fit(items, 0, i, j, (sort, i, j)):
                x = build(*args)
                if x == "sex":
                    x = e("each", e("text", self.texts["男女"]), e("count", None)) if "男女" in self.texts else None
                if x is not None and out.get(x, 99) > c + cost:
                    out[x] = c + cost
        return out

    def fit(self, items, n, i, j, me):
        if n == len(items):
            if i == j:
                yield (), 0.0
            return
        kind, x = items[n]
        if kind == "word":
            for stop in range(i, j + 1):
                if x.fullmatch(self.s, i, stop):
                    for args, c in self.fit(items, n + 1, stop, j, me):
                        yield args, c
        else:
            last = n == len(items) - 1
            for stop in (range(j, j + 1) if last else range(i + 1, j + 1)):
                if stop == i or (x, i, stop) == me:                     # 自分と同じところを、もう一度読まない
                    continue
                if not last and items[n + 1][0] == "word" and stop < j and not items[n + 1][1].match(self.s, stop):
                    continue
                for v, c in self.look(x, i, stop).items():
                    for args, more in self.fit(items, n + 1, stop, j, me):
                        yield (v, *args), c + more


# ---- 言い返す ----
def sides(a):
    """比べる2つの組。"""
    return "と".join(said(v.args[1]) for v in a[2].args) + f"（{said(a[1])}）" if len(a) > 2 else f"{said(a[1])}の組"


def said(x):
    op, a = x.op, x.args
    if op in ("col", "text"):
        return a[0]
    if op == "num":
        return str(a[0]) if a[0].denominator == 1 else str(float(a[0]))
    if op in ("value", "code", "common", "grade"):
        return f"「{a[1]}」"
    if op in ("+", "-", "/"):
        return f"（{said(a[0])} {dict(zip('+-/', '＋−÷'))[op]} {said(a[1])}）"
    if op == "abs":
        return f"{said(a[0])}の絶対値"
    if op == "is":
        return f"{said(a[0])}が{said(a[1])}"
    if op == "not":
        return f"（{said(a[0])}、ではない）"
    if op in ("and", "or"):
        return f"（{said(a[0])}、{'かつ' if op == 'and' else 'または'}、{said(a[1])}）"
    if op in (">=", "<=", "<", ">", "=="):
        other = "全体の" + said(a[1]) if a[1].op == "agg" else said(a[1])
        return f"{said(a[0])}が{other}{ {'>=': '以上', '<=': '以下', '<': 'より小さい', '>': 'より大きい', '==': 'と同じ'}[op]}"
    where = lambda g: f"{said(g)} の行の、" if g else ""      # noqa: E731
    if op == "agg":
        return f"{where(a[2])}{said(a[1])}の{a[0]}"
    if op == "show":
        return f"{where(a[1])}{said(a[0])}（1行ずつ）"
    if op == "count":
        return f"{where(a[0])}数" if a[0] else "全部の行の数"
    if op == "rate":
        return f"{where(a[1]) or '全部の行のうち、'}{said(a[0])} の行の割合"
    if op == "corr":
        return f"{where(a[2])}{said(a[0])}と{said(a[1])}の相関係数"
    if op == "list":
        return "、".join(said(y) for y in a)
    if op == "where":
        return f"{said(a[0])} の行だけで、{said(a[1])}"
    if op == "groups":
        return f"{said(a[0])}を、{sides(a)}で比べる検定"
    if op == "rates":
        return f"{said(a[0])} の行の割合を、{sides(a)}で比べる検定"
    if op == "cross":
        return f"{said(a[0])}と{said(a[1])}の関係の検定（カイ2乗検定）"
    if op == "twice":
        return f"{said(a[0])}を、{said(a[1])}と{said(a[2])}で同時に比べる検定（2要因の分散分析）"
    if op == "split":
        return f"{said(a[0])}を、［{said(a[1])}］の行と［{said(a[2])}］の行で比べる検定"
    if op == "again":
        return f"同じ行の{'・'.join(said(y) for y in a)}の差の検定（対応のある分散分析）"
    if op == "alpha":
        return f"{'・'.join(said(y) for y in a)}の信頼性（クロンバックのアルファ）"
    if op == "matrix":
        return f"{'・'.join(said(y) for y in a)}の相関表"
    if op == "times":
        return f"{said(a[0])}×{said(a[1])}"
    if op == "many":
        return f"{said(a[0])}を、{'・'.join(said(y) for y in a[1:])}で予測する重回帰"
    if op == "paired":
        return f"同じ行の{said(a[0])}から{said(a[1])}への変化の検定"
    if op == "each":
        return f"{said(a[0])}ごとに、{said(a[1])}"
    return f"［{said(a[0])}］から［{said(a[1])}］を引いた差"


def used(x):
    """使う列の名前。"""
    if x.op in ("col", "text"):
        return [x.args[0]]
    return list(dict.fromkeys(n for a in x.args if isinstance(a, E) for n in used(a)))


# ---- 答える ----
def real(n):
    top = f"{n.numerator}.0" if n >= 0 else f"(0.0 - {-n.numerator}.0)"
    return top if n.denominator == 1 else f"({top} / {n.denominator}.0)"


def divided(x):
    """割る数に使う列。"""
    here = [x.args[1].args[0]] if x.op == "/" and x.args[1].op == "col" else []
    return here + [n for a in x.args if isinstance(a, E) for n in divided(a)]


def word(n):
    """番号を、Logi の音で。"""
    return "_".join(DIGITS[int(d)] for d in str(n))


class Answer:
    """読み方1つの答えを出す。library は、証明ずみの stats.logi。"""

    def __init__(self, table, library):
        self.table, self.library = table, library
        self.programs = []

    def run(self, source, given):
        """行を選ぶプログラムを、証明してから動かす。"""
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "tuso.logi"
            path.write_text(source, encoding="utf-8")
            return list(Library(path).call("tuso_nu", *given)[0])

    def rows(self, x):
        names = used(x)
        keep = [r for r in self.table.rows if all((r[n] or "").strip() for n in names)]
        return keep, len(self.table.rows) - len(keep)

    def picked(self, r, g, rows):
        """条件 g の行の、r の値。行を選ぶ Logi の関数を作り、証明してから動かす。"""
        numbers, codes, limits, chosen = [], [], [], []

        def column(n):
            if n not in numbers:
                numbers.append(n)
            return f"ko_{word(numbers.index(n) + 1)}[koto]"

        def write(x):
            op, a = x.op, x.args
            if op == "col":
                return column(a[0])
            if op == "num":
                return real(a[0])
            if op in ("+", "-", "/"):
                return f"({write(a[0])} {op} {write(a[1])})"
            if op == "abs":
                return f"(ipu {write(a[0])} < 0.0 {{ 0.0 - {write(a[0])} }} otepi {{ {write(a[0])} }})"
            if op == "agg":                                            # くらべる相手の「全体の平均」は、先に計算して渡す
                if x not in limits:
                    limits.append(x)
                return f"li_{word(limits.index(x) + 1)}"
            if op == "is":
                n, v = a[0].args[0], a[1].args[1]
                if n not in codes:
                    codes.append(n)
                chosen.append(self.code(n, v))                          # 値は引数で渡す（「組ごと」に、同じプログラムを使い回せる）
                return f"(ke_{word(codes.index(n) + 1)}[koto] == ki_{word(len(chosen))})"
            if op == "not":
                return f"!{write(a[0])}"
            if op in ("and", "or"):
                return f"({write(a[0])} {'&&' if op == 'and' else '||'} {write(a[1])})"
            return f"({write(a[0])} {op} {write(a[1])})"
        value, test = write(r), write(g) if g else "tulue"
        params = [(f"ko_{word(n + 1)}", "semuna<wusaka>") for n in range(len(numbers))] + [(f"ke_{word(n + 1)}", "semuna<numa>") for n in range(len(codes))] + [(f"li_{word(n + 1)}", "wusaka") for n in range(len(limits))] + [(f"ki_{word(n + 1)}", "numa") for n in range(len(chosen))]
        first = params[0][0] if numbers or codes else None
        if first is None:                                              # 1行ごとの値が、列によらない（全部の行の数）
            params, first = [("ke_pa", "semuna<numa>")], "ke_pa"
            codes.append(self.table.names[0])
        head, names = ", ".join(f"{n}: {t}" for n, t in params), ", ".join(n for n, _ in params)
        divisors = list(dict.fromkeys(name for x in (r, g) if x for name in divided(x)))
        for n in divisors:
            if any(Fraction(row[n].strip()) == 0 for row in rows):
                raise NotAllowed(f"{n}が 0 の行があり、割れない")
        fits = "".join("\n  nijo epule i: 0..|{0}| {{ {0}[i] != 0.0 }}".format(column(n).split("[")[0]) for n in divisors)
        same = "".join(f" && |{n}| == |{first}|" for n, t in params[1:] if t.startswith("semuna"))
        source = f"""lunaja tuso({head}, koto: numa): semuna<wusaka>
  nijo 0 <= koto <= |{first}|{same}{fits}
  tekupo |{first}| - koto
{{ ipu koto == |{first}| {{ [] }} otepi {{ ipu {test} {{ [{value}] + tuso({names}, koto + 1) }} otepi {{ tuso({names}, koto + 1) }} }} }}

mutosa tuso_nu({head}) leta (nue: semuna<wusaka>)
  nijo |{first}| >= 0{same}{fits}
  kuawo nue == tuso({names}, 0)
{{
  nue := [];
  nekulo koto := |{first}|;
  wailu koto > 0
    aloi 0 <= koto <= |{first}|
    aloi nue == tuso({names}, koto)
  {{
    koto := koto - 1;
    ipu {test} {{ nue := [{value}] + nue; }}
  }}
}}
"""
        given = [[Fraction(row[n].strip()) for row in rows] for n in numbers] + [[self.code(n, row[n].strip()) for row in rows] for n in codes]
        given += [self.value(x, rows)[0] for x in limits] + chosen
        self.programs.append(source)
        return self.run(source, given)

    def code(self, name, value):
        """文字の列は、値ごとに番号を付けて渡す（「あ」= 1 など）。"""
        return list(dict.fromkeys((r[name] or "").strip() for r in self.table.rows)).index(value) + 1

    def value(self, x, rows):
        """(答え, 使った行の数, ちょうどの値か)"""
        op, a = x.op, x.args
        if op == "agg":
            xs = self.picked(a[1], a[2], rows) if a[1].op != "col" or a[2] else [Fraction(r[a[1].args[0]].strip()) for r in rows]
            if not xs or a[0] in ("分散", "標準偏差") and len(xs) < 2:
                raise NotAllowed("当てはまる行がない" if not xs else f"{a[0]}には、2行以上が要る")
            out = self.library.call(AGG[a[0]], xs)
            if a[0] in ("最大", "最小"):
                return out[1][-1 if a[0] == "最大" else 0], len(xs), True
            return out[0], len(xs), a[0] != "標準偏差" or out[0] ** 2 == out[1]
        if op == "show":
            xs = self.picked(a[0], a[1], rows)
            if not xs:
                raise NotAllowed("当てはまる行がない")
            return xs, len(xs), True
        if op == "count":
            n = len(self.picked(e("num", Fraction(1)), a[0], rows)) if a[0] else len(rows)
            return n, n, True
        if op == "rate":
            inside = len(self.picked(e("num", Fraction(1)), a[1], rows)) if a[1] else len(rows)
            both = e("and", a[1], a[0]) if a[1] else a[0]
            hit = len(self.picked(e("num", Fraction(1)), both, rows))
            if not inside:
                raise NotAllowed("当てはまる行がない")
            return self.library.call("amosa", [Fraction(100)] * hit + [Fraction(0)] * (inside - hit))[0], (hit, inside), True
        if op == "corr":
            xs, ys = self.picked(a[0], a[2], rows), self.picked(a[1], a[2], rows)
            r, squared, _ = self.library.call("jonela", xs, ys)
            return r, len(xs), r ** 2 == squared
        one, n, sure = self.value(a[0], rows)
        other, m, too = self.value(a[1], rows)
        return one - other, (n, m), sure and too


ORDERS = {"": "", "順位": "（順位にして）", "t": "（t 検定で）", "分散": "（分散分析で）"}


def read(table, question):
    """問いの読み方の一覧と、検定のやり方（「順位」「t」「分散」か、空）。"""
    question = unicodedata.normalize("NFKC", question)
    if late := re.search(r"[、,]?\s*((?:対応のある|ウェルチの)?(?:[tT]\s*検定|(?:二元配置の?|[2二]要因の?)?分散分析|重回帰(?:分析)?|カイ(?:2|二|自)乗検定))で(?:確かめて|調べて|検定して|比べて|比較して|見て|分析して)?(?:ください|ほしい|みて)?[。?]?$", question):          # やり方を、終わりに言うとき
        question = f"{late[1]}で、{question[:late.start()]}"
    order = re.match(r"\s*(?:順位(?:で|にして|に直して|を使って)(?:比べて|比べると|は)?|(対応のある|ウェルチの)?([tT]\s*検定|(?:二元配置の?|[2二]要因の?)?分散分析|重回帰(?:分析)?|カイ(?:2|二|自)乗検定)(?:で|をして|をすると|すると|を使って)(?:比べて|比べると|は)?)[、,。]?\s*", question)          # 検定のやり方
    reader = Reader(table)
    reader.square = bool(order and order[2] and "乗" in order[2])
    readings = reader.read(question[order.end():] if order else question)
    if order:
        fit = ("many",) if (order[2] or "").startswith("重回帰") else ("again",) if order[1] == "対応のある" and (order[2] or "").endswith("分散分析") else ("groups", "twice", "again", "split") if (order[2] or "").endswith("分散分析") or order[1] == "ウェルチの" else ("paired",) if order[1] else ("cross",) if reader.square else ("groups", "paired", "split")
        readings = [r for r in readings if (r[2].args[1] if r[2].op == "where" else r[2]).op in fit]
    order = "" if not order else "順位" if not order[2] else "" if reader.square or order[2].startswith("重回帰") else "分散" if order[2].endswith("分散分析") else "t"
    return readings, order


def ask(table, question, library, show, say=print, answer=Answer, tests=None):
    """問いに答えて、行の一覧を返す。終了コード 0 は、答えたとき。"""
    readings, order = read(table, question)
    if not readings:
        say("読めない問い。列の名前と、「平均」「人数」「割合」「相関」などを使って、短く書いてください。")
        say(f"  列: {'、'.join(table.names)}")
        say("  例: 「" + "」「".join(examples(table)) + "」")
        return 1
    best = readings[0][0]
    near = [x for c, _, x in readings if c - best <= 0.04][:3]
    if len(near) > 1:
        say(f"{len(near)}通りに読める。言いたいほうを選んでください。")
    code = 1
    for n, x in enumerate(near, 1):
        mark = f"{n}. " if len(near) > 1 else ""
        say(f"{mark}読み方: {said(x)}{ORDERS[order] if x.op not in ('twice', 'again') else ''}")
        maker = answer(table, library)
        rows, dropped = maker.rows(x)
        if x.op == "where":                                                # 条件に合う行だけにする
            marked = [{**r, "": str(n)} for n, r in enumerate(rows)]
            rows = [rows[int(n)] for n in maker.picked(e("col", ""), x.args[0], marked)]
            x = x.args[1]
        if len(x.args) > 2 and x.op in ("groups", "rates"):                 # 名前を挙げた2つの組だけにする
            column, chosen = x.args[1].args[0], [v.args[1] for v in x.args[2].args]
            rows = [r for r in rows if any(Fraction(r[column].strip()) == v.args[0] if v.op == "num" else r[column].strip() == v.args[1] for v in chosen)]
        if x.op in ("groups", "paired", "rates", "many", "cross", "twice", "again", "matrix", "alpha", "split"):
            try:
                if x.op == "many":
                    own = [c for c in x.args[1:] if c.op != "times"]
                    raw = [[r[c.args[0]].strip() for r in rows] for c in own]
                    tests["重回帰"](library, [said(y) for y in (x.args[0], *own)], maker.picked(x.args[0], None, rows), *([Fraction(v) for v in vs] if c.op == "col" else vs for c, vs in zip(own, raw)),
                                   products=[tuple(said(y) for y in c.args) for c in x.args[1:] if c.op == "times"])
                elif x.op in ("matrix", "alpha"):
                    tests["相関表" if x.op == "matrix" else "信頼性"](library, [said(y) for y in x.args], *(maker.picked(y, None, rows) for y in x.args))
                elif x.op == "again":
                    tests["くり返し"](library, [said(y) for y in x.args], *(maker.picked(y, None, rows) for y in x.args))
                elif x.op == "split":
                    sets = [maker.picked(x.args[0], g, rows) for g in x.args[1:]]
                    if maker.picked(x.args[0], e("and", *x.args[1:]), rows):
                        raise NotAllowed("両方の条件に当てはまる行があるので、2つの組に分けられない")
                    if not all(sets):
                        raise NotAllowed("どちらかの条件に当てはまる行がない")
                    tests[order + "群"](library, [said(x.args[0]), "条件"], [*sets[0], *sets[1]], [said(g) for g, xs in zip(x.args[1:], sets) for _ in xs])
                    if len(sets[0]) + len(sets[1]) < len(rows):
                        say(f"  （どちらの条件にも当てはまらない {len(rows) - len(sets[0]) - len(sets[1])}行は除いた）")
                elif x.op == "twice":
                    tests["2要因"](library, [said(y) for y in x.args], maker.picked(x.args[0], None, rows), *([r[c.args[0]].strip() for r in rows] for c in x.args[1:]))
                elif x.op == "cross":
                    tests["カイ2乗"](library, [said(y) for y in x.args], *([r[c.args[0]].strip() for r in rows] for c in x.args))
                elif x.op == "paired":
                    tests[order + "前後"](library, [said(y) for y in x.args], *(maker.picked(y, None, rows) for y in x.args))
                elif x.op == "rates":                                 # 組ごとに、当てはまる行を選んで数える
                    column = x.args[1].args[0]
                    labels = [r[column].strip() for r in rows]
                    met = {k: len(maker.picked(e("num", Fraction(1)), x.args[0], [r for r, own in zip(rows, labels) if own == k])) for k in sorted(set(labels))}
                    seen = dict.fromkeys(met, 0)
                    hits = []
                    for k in labels:
                        seen[k] += 1
                        hits.append(Fraction(seen[k] <= met[k]))        # 並びは答えに関係しない。数だけを合わせる
                    tests["割合群"](library, [said(x.args[0]) + " の行", column], hits, labels)
                else:
                    tests[order + "群"](library, [said(x.args[0]), x.args[1].args[0]], maker.picked(x.args[0], None, rows), [r[x.args[1].args[0]].strip() for r in rows])
                code = 0
            except NotAllowed as why:
                say(f"  計算できない（{why}）")
            if dropped:
                say(f"  （使う列に空の値がある {dropped}行は除いた）")
            continue
        for target, label in spread(x, rows, table):
            try:
                v, count, sure = maker.value(target, rows)
            except NotAllowed as why:
                say(f"  {label}: 計算できない（{why}）")
                continue
            code = 0
            unit = "%" if target.op == "rate" else ""
            many = f"（{count[0]}行 ÷ {count[1]}行）" if target.op == "rate" else "" if target.op == "count" else f"（{count[0]}行と{count[1]}行）" if isinstance(count, tuple) else f"（{count}行）"
            shown = "、".join(show(x) for x in v[:20]) + (f" …（あと{len(v) - 20}行）" if len(v) > 20 else "") if isinstance(v, list) else show(v, sure)
            say(f"  {label}: {shown}{unit}{many}")
        if dropped:
            say(f"  （使う列に空の値がある {dropped}行は除いた）")
    return code


def spread(x, rows, table, label=""):
    """「〜ごと」と、並べて尋ねたものを、1つずつにする。[(式, 見出し)]"""
    if x.op == "list":
        return [(y, (label + "・" if label else "") + said(short(y))) for y in x.args]
    if x.op != "each":
        return [(x, label or "答え")]
    column = x.args[0].args[0]
    kinds = list(dict.fromkeys(r[column].strip() for r in rows))
    week = set(kinds) <= set(WEEK)
    kinds.sort(key=lambda c: (0, Fraction(c), c) if column in table.numeric else (1, WEEK.index(c), c) if week else (2, 0, c))
    return [pair for kind in kinds for pair in spread(grouped(x.args[1], e("is", x.args[0], e("value", x.args[0], kind))), rows, table, (label + "・" if label else "") + kind)]


def short(x):
    """並べて答えるときの見出し。行の条件は、読み方に書いてあるので省く。"""
    return e("agg", x.args[0], x.args[1], None) if x.op == "agg" else x


def grouped(x, g):
    """1つの答え x を、条件 g の行だけのものにする。"""
    join = lambda old: e("and", g, old) if old else g      # noqa: E731
    a = x.args
    if x.op == "each":
        return e("each", x.args[0], grouped(x.args[1], g))
    if x.op == "list":
        return e("list", *(grouped(y, g) for y in a))
    return {"agg": lambda: e("agg", a[0], a[1], join(a[2])), "count": lambda: e("count", join(a[0])), "rate": lambda: e("rate", a[0], join(a[1])), "show": lambda: e("show", a[0], join(a[1])), "corr": lambda: e("corr", a[0], a[1], join(a[2]))}[x.op]()


def examples(table):
    """このデータで読める問いの例。1通りに読めるものだけを出す。"""
    sizes = {n: len(set(c)) for n, c in table.text.items()}
    numbers = [n for n, c in table.numeric.items() if len(set(c)) > 2 and not (len(set(c)) == len(c) == len(table.rows) and all(re.fullmatch(r"\d+", x) for x in c))]          # 番号の列は除く
    texts = [n for n in table.text if n not in table.numeric and sizes[n] < len(table.text[n])]          # 名前のように、全部ちがう列は除く
    two = [n for n in texts if sizes[n] == 2]
    many = [n for n in texts if 2 <= sizes[n] <= 8]
    out = []
    if numbers:
        a = numbers[-1]
        out += [f"{a}の平均", f"{a}が平均以上の人の割合"]
        out += [f"{many[0]}ごとの{a}の平均"] if many else []
        out += [f"{two[0]}で{a}に差がある？"] if two else [f"{many[0]}で{a}に差がある？"] if many else []
        out += [f"{numbers[-2]}と{a}の相関"] if len(numbers) > 1 else []
    pairs = [(x, y) for x in numbers for y in numbers for one, after in (("前", "後"), ("事前", "事後"), ("pre", "post")) if one in x and x.replace(one, after) == y]
    out += [f"{pairs[0][0]}と{pairs[0][1]}に有意な差がある？"] if pairs else []
    out += [f"{two[-1]}と{many[0]}に関係はある？"] if two and many and two[-1] != many[0] else []
    out += [f"{numbers[-1]}を、{numbers[-2]}と{numbers[-3]}で予測すると？"] if len(numbers) > 2 else []
    wide = [n for n in many if sizes[n] > 2]
    out += [f"{wide[0]}と{wide[1]}に関係はある？"] if len(wide) > 1 else []
    clear = []
    for q in out:
        found = Reader(table).read(q)
        if found and sum(c - found[0][0] <= 0.04 for c, _, _ in found) == 1:
            clear.append(q)
    return clear
