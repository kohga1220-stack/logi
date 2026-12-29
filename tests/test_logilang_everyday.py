"""番号を使わない言い方（「sa の中のすべての数は、su の中にある」など）と、自分で作った条件を形容詞として使う言い方。"""

import itertools
import operator
import shutil
import sys
from dataclasses import replace
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "tests"))

import human_sentences                                                # noqa: E402

from logilang import keywords                                         # noqa: E402
from logilang import syntax as s                                      # noqa: E402
from logilang.errors import LogiError                                 # noqa: E402
from logilang.trial import complete, parser                                     # noqa: E402

TABLE = keywords.load()
ODD = "lunaja lula(ni_na: numa): pemija { ni_na % 2 == 1 }\n"
LISTS = [list(x) for n in range(4) for x in itertools.product([-1, 0, 1], repeat=n)]
NAMES = {"==": "eq", "!=": "ne", "<": "lt", ">": "gt", "<=": "le", ">=": "ge"}
SMALL = [x for x in LISTS if len(x) < 3]


def holds(e, env):
    """条件の値。道具の計算とは別に、ここで書いたもので確かめる。"""
    def go(x, env):
        if isinstance(x, s.Name):
            return env[x.name]
        if isinstance(x, s.Num):
            return int(x.value)
        if isinstance(x, s.Length):
            return len(go(x.array, env))
        if isinstance(x, s.Index):
            i = go(x.index, env)
            if i < 0:
                raise IndexError(i)
            return go(x.array, env)[i]
        if isinstance(x, s.Call):
            return {"lula": lambda n: n % 2 == 1}[x.name](go(x.args[0], env))
        if isinstance(x, s.Unary):
            return not go(x.operand, env)
        if isinstance(x, s.Binary):
            a = go(x.left, env)
            return {"&&": lambda: a and go(x.right, env), "||": lambda: a or go(x.right, env), "==>": lambda: not a or go(x.right, env), "+": lambda: a + go(x.right, env), "-": lambda: a - go(x.right, env), "*": lambda: a * go(x.right, env), "%": lambda: a % go(x.right, env)}[x.op]()
        if isinstance(x, s.Compare):
            values = [go(y, env) for y in x.operands]
            return all(getattr(operator, NAMES[op])(a, b) for (op, _), a, b in zip(x.ops, values, values[1:]))
        r, *rest = x.ranges
        inner = s.Quantifier(x.kind, rest, x.body, x.pos) if rest else x.body
        return (all if x.kind == "forall" else any)(go(inner, env | {r.name: i}) for i in range(go(r.low, env), go(r.high, env)))
    return go(e, env)


def read(text, made=ODD):
    functions = [i for i in parser.parse(made, TABLE).items] if made else []
    p = parser.TrialParser(text + " .", TABLE, (), functions)
    e = p.sentence()
    p.expect(".", "文の終わり")
    return e


@pytest.mark.parametrize("text, meaning", [
    ("epule numa inute sa alo inute su", lambda sa, su: all(x in su for x in sa)),
    ("epule numa inute sa no alo inute su", lambda sa, su: all(x not in su for x in sa)),
    ("epule numa inute sa alo inute su e pio moli lase tanute ni", lambda sa, su: all(x in su and x > 0 for x in sa)),
    ("epule numa inute sa pio tipe", lambda sa, su: len(set(sa)) == len(sa)),
    ("epule numa inute sa pio lula, e epule numa inute sa alo inute su", lambda sa, su: all(x % 2 == 1 and x in su for x in sa)),
    ("epule numa inute sa no pio lula", lambda sa, su: all(x % 2 == 0 for x in sa)),
    ("epule lula numa inute sa alo inute su", lambda sa, su: all(x in su for x in sa if x % 2 == 1)),
    ("epule numa inute sa pio moli lase tanute epule numa inute su", lambda sa, su: all(x > y for x in sa for y in su)),
    ("epule numa inute sa pio moli sumole tanute epule numa inute su", lambda sa, su: all(x < y for x in sa for y in su)),
    ("epule numa inute sa pio ni", lambda sa, su: all(x == 0 for x in sa)),
    ("epule numa inute sa pio ekoe tote pa", lambda sa, su: all(x == 1 for x in sa)),
    ("sa pio eme, o epule numa inute su pio pa", lambda sa, su: not sa or all(x == 1 for x in su)),
    ("ipu sa pio eme, su pio eme", lambda sa, su: bool(sa) or not su),
    ("sa no pio eme", lambda sa, su: bool(sa)),
    ("epule numa inute sa[..|sa|] alo inute su[0..]", lambda sa, su: all(x in su for x in sa)), ("sa pio eme, o epule numa inute sa[1..] pio tipe", lambda sa, su: len(set(sa[1:])) == len(sa[1:])),
    ("sa pio eme, o sa[0] no alo inute sa[1..]", lambda sa, su: not sa or sa[0] not in sa[1:]), ("ipu |su| no pio moli lase tanute |sa|, epule numa inute sa[..|su|] pio ni", lambda sa, su: len(su) > len(sa) or not any(sa[:len(su)])),
])
def test_the_reading_says_what_the_sentence_says(text, meaning):
    e = read(text)
    for sa, su in itertools.product(LISTS, SMALL):
        assert bool(holds(e, {"sa": sa, "su": su})) == meaning(sa, su), (text, sa, su)


@pytest.mark.parametrize("text, meaning", [
    ("ila alo inute sa", lambda ila, sa: ila in sa), ("ila pio numa inute sa", lambda ila, sa: ila in sa), ("ila no pio numa inute sa", lambda ila, sa: ila not in sa),
    ("ila alo inute sa e su", lambda ila, sa: ila in sa and ila in [0, 1]),
    ("ila pio moli lase tanute epule numa inute sa", lambda ila, sa: all(ila > x for x in sa)), ("ila pio lula", lambda ila, sa: ila % 2 == 1), ("ila no pio lula", lambda ila, sa: ila % 2 == 0),
    ("ila alo inute sa, ipu e onuli ipu ila pio moli lase tanute ni", lambda ila, sa: (ila in sa) == (ila > 0)),
    ("ila pio ni, ipu e onuli ipu epule numa inute sa pio ni", lambda ila, sa: (ila == 0) == (not any(sa))),
    ("ila pio ni, ipu e onuli ipu ipu sa pio eme, ila pio lula", lambda ila, sa: (ila == 0) == (bool(sa) or ila % 2 == 1)),
    ("ila no pio ekoe tote ni", lambda ila, sa: ila != 0), ("ila pio ni", lambda ila, sa: ila == 0),
])
def test_a_sentence_about_one_number(text, meaning):
    e = read(text)
    for ila, sa in itertools.product([-1, 0, 1, 2], LISTS):
        assert bool(holds(e, {"ila": ila, "sa": sa, "su": [0, 1]})) == meaning(ila, sa), (text, ila, sa)


@pytest.mark.parametrize("text", [
    "ila no pio moli lase tanute epule numa inute sa",                       # 「どれよりも大きくない」とも「全部より大きいわけではない」とも取れる
    "epule numa inute sa no pio tipe", "epule lola numa inute sa alo inute su", "ila pio lula lula",
])
def test_unclear_sentences_are_refused(text):
    with pytest.raises(LogiError):
        read(text)


def test_names_made_for_a_sentence_never_clash_with_the_program():
    source = ODD + """
mutosa pilu(sa: semuna<numa>) leta (su: semuna<numa>)
  kuawo: epule lula numa inute sa alo inute su.
{
  su := sa;
  nekulo i: numa := 0;
  nekulo u: numa := 0;
  jejo: epule numa inute su alo inute sa.
}
"""
    [*_, m] = parser.parse(source, TABLE).items
    said = [st.condition if hasattr(st, "condition") else st.expr for st in m.body if type(st).__name__ == "Assert"][0]
    inner = [said.ranges[0].name, said.body.ranges[0].name]
    assert len({*inner, "i", "u", "sa", "su", "pilu"}) == 7


def test_the_words_are_in_the_dictionary():
    words = {line.split(",")[0]: line for line in (ROOT / "dictionary" / "glossary_en.csv").read_text(encoding="utf-8").splitlines()}
    for w in ("epule", "inute", "alo", "tipe", "ekoe", "tote", "eme", "numa", "pio", "moli", "lase", "sumole", "tanute"):
        assert w in words


HEAD = "method Pick(xs: seq<int>, k: int) returns (out: seq<int>)"


@pytest.mark.skipif(not shutil.which("node"), reason="翻訳機を動かす Node.js がない")
@pytest.mark.parametrize("english, condition", [
    ("All elements in the output are in the input", lambda out, xs, k: all(x in xs for x in out)),
    ("The elements in the output are all different", lambda out, xs, k: len(set(out)) == len(out)),
    ("All odd numbers in the input are in the output", lambda out, xs, k: all(x in out for x in xs if x % 2 == 1)),
    ("k is larger than all numbers in the output", lambda out, xs, k: all(k > x for x in out)),
])
def test_english_beside_a_program_becomes_a_condition(english, condition):
    """人が書いた説明文を、翻訳機とこの読み方だけで条件にする（tests/human_sentences.py の道具）。"""
    text, names, such = human_sentences.bridged(english, HEAD, ["IsOdd"])
    [t] = human_sentences.translated([text])
    e = human_sentences.read(human_sentences.glossed(t["logi"]), names, such)
    assert e is not None, t
    for out, xs, k in itertools.product(SMALL, SMALL, [0, 1, 2]):
        env = {logi: {"out": out, "xs": xs, "k": k}[name] for logi, name in names.items()}
        got = holds(_named(e, such), env)
        assert bool(got) == condition(out, xs, k), (english, out, xs, k)


def _named(e, such):
    """立てた形容詞（IsOdd の代わり）を、holds の知っている名前に。"""
    def go(x):
        if isinstance(x, list):
            return [go(y) for y in x]
        if not hasattr(x, "__dataclass_fields__"):
            return x
        x = replace(x, **{f: go(getattr(x, f)) for f in x.__dataclass_fields__ if f != "pos"})
        return replace(x, name="lula") if isinstance(x, s.Call) and x.name in such else x
    return go(e)



def test_the_comma_after_if_keeps_its_place():
    """「ipu A, B」の A と B は、コンマで分かれる。「, o」のコンマを飛ばすのは、ipu がないときだけ。"""
    e = read("ipu sa pio eme o su pio eme, ila pio ni")
    for sa, su, ila in itertools.product(SMALL, SMALL, [0, 1]):
        assert bool(holds(e, {"sa": sa, "su": su, "ila": ila})) == ((bool(sa) and bool(su)) or ila == 0)
    with pytest.raises(LogiError):
        read("ipu sa pio eme, o su pio eme, ila pio ni")


@pytest.mark.skipif(not shutil.which("dafny"), reason="Dafny がない")
def test_prose_without_indices_makes_a_proven_program():
    """番号を1つも書かない文章3つから、くり返しの条件まで足して、検証を通す。"""
    folder = ROOT / "logilang" / "trial" / "examples" / "prose"
    source, prose = [(folder / f"sutape.{x}").read_text(encoding="utf-8") for x in ("logi", "txt")]
    made, spoken, outcome = complete.complete(source, prose, TABLE, keywords.load_marks())
    assert outcome.clean and made.count("kuawo") == 3 and "aloi" in made and "aloi" not in source
