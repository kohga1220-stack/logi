"""書きかえで証明の見込みを立てる道具（logilang/rewrite.py）と、TIP の問題を直す道具（tests/tip_import.py）。

rewrite.py の「証明できた」は、見込みでしかない（最後は Dafny が決める）。それでも、間違った文を「できた」と言うなら、どこかが壊れている。
"""

import itertools
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "tests"))

import tip_import                                                     # noqa: E402

from logilang import contracts, keywords, rewrite                     # noqa: E402
from logilang import syntax as s                                      # noqa: E402
from logilang.parser import parse                                     # noqa: E402

TABLE = keywords.load()
LIST = """
sola nato = eme | satu(pati: nato);
sola saluna = ano | tuni(pusi: nato, nete: saluna);
lunaja tasu(a: nato, e: nato): nato { ipu a.eme? { e } otepi { satu(tasu(a.pati, e)) } }
lunaja tuna(sa: saluna, su: saluna): saluna { ipu sa.ano? { su } otepi { tuni(sa.pusi, tuna(sa.nete, su)) } }
lunaja kisa(sa: saluna): nato { ipu sa.ano? { eme } otepi { satu(kisa(sa.nete)) } }
lunaja sima(a: nato, e: nato): pemija { ipu a.eme? { tulue } otepi { ipu e.eme? { lone } otepi { sima(a.pati, e.pati) } } }
"""
TYPES = {"a": "@nato", "e": "@nato", "sa": "@saluna", "su": "@saluna", "si": "@saluna"}


def tools(more=""):
    program = parse(LIST + more, TABLE)
    contracts.learn(program)
    return rewrite.Book({i.name: i for i in program.items if isinstance(i, s.Function)})


def term(text, variables):
    program = parse(LIST + f"lunaja pilu({', '.join(f'{v}: {TYPES[v][1:]}' for v in variables)}): pemija {{ {text} }}", TABLE)
    return program.items[-1].body


def proved(text, variables, when=None, book=None):
    e = term(text, variables)
    left, right = map(rewrite.term, e.operands) if isinstance(e, s.Compare) else (rewrite.term(e), rewrite.TRUE)
    return rewrite.prove(book or tools(), left, right, {v: TYPES[v] for v in variables}, rewrite.term(term(when, variables)) if when else None)


@pytest.mark.parametrize("text, variables", [
    ("tasu(a, eme) == a", "a"), ("tuna(sa, ano) == sa", ["sa"]), ("tuna(tuna(sa, su), si) == tuna(sa, tuna(su, si))", ["sa", "su", "si"]),
    ("kisa(tuna(sa, su)) == tasu(kisa(sa), kisa(su))", ["sa", "su"]), ("tasu(a, satu(e)) == satu(tasu(a, e))", "ae"), ("sima(a, a)", "a"), ("sima(a, tasu(a, e))", "ae"),
])
def test_true_sentences_that_need_only_induction(text, variables):
    assert proved(text, variables) is not None


@pytest.mark.parametrize("text, variables", [
    ("tasu(a, e) == a", "ae"), ("tuna(sa, su) == tuna(su, sa)", ["sa", "su"]), ("sima(a, e)", "ae"), ("kisa(tuna(sa, su)) == kisa(sa)", ["sa", "su"]), ("tasu(a, a) == a", "a"),
    ("sima(satu(a), a)", "a"), ("tuna(sa, sa) == sa", ["sa"]),
])
def test_false_sentences_are_not_proved(text, variables):
    assert proved(text, variables) is None


def test_a_condition_is_used_and_needed():
    assert proved("sima(a, satu(e))", "ae", "sima(a, e)") is not None
    assert proved("sima(a, satu(e))", "ae") is None


def test_a_known_sentence_helps():
    """a + e == e + a は、足りない補題を2つ教えると通る。"""
    book = tools()
    for text, vs in (("tasu(a, eme) == a", "a"), ("tasu(a, satu(e)) == satu(tasu(a, e))", "ae")):
        left, right = map(rewrite.term, term(text, vs).operands)
        book.add(rewrite.rules(left, right, list(vs), text))
    assert proved("tasu(a, e) == tasu(e, a)", "ae", book=book) is not None


def number(n):
    return ("make", "eme") if n == 0 else ("make", "satu", number(n - 1))


def values(xs):
    return ("make", "ano") if not xs else ("make", "tuni", number(xs[0]), values(xs[1:]))


def test_rewriting_computes_the_same_as_python():
    book = tools()
    call = lambda f, *a: book.normal(("call", f, *a))[0]                                          # noqa: E731
    for a, e in itertools.product(range(4), repeat=2):
        assert call("tasu", number(a), number(e)) == number(a + e)
        assert call("sima", number(a), number(e)) == (rewrite.TRUE if a <= e else rewrite.FALSE)
    for sa, su in itertools.product([[], [1], [0, 2], [2, 1, 0]], repeat=2):
        assert call("tuna", values(sa), values(su)) == values(sa + su)
        assert call("kisa", values(sa)) == number(len(sa))


SMT = """
(declare-datatype list (par (a) ((nil) (cons (head a) (tail (list a))))))
(declare-datatype Nat ((Z) (S (proj1-S Nat))))
(define-fun-rec len (par (a) (((x (list a))) Nat)) (match x ((nil Z) ((cons y xs) (S (len xs))))))
(define-fun-rec app (par (a) (((x (list a)) (y (list a))) (list a))) (match x ((nil y) ((cons z xs) (cons z (app xs y))))))
(prove (par (a) (forall ((x (list a)) (y (list a))) (=> (= (len x) Z) (= (len (app x y)) (len y))))))
"""


def test_a_problem_in_the_tip_format_becomes_a_program():
    """TIP の書き方（ここでは自分で書いた小さな問題）を、この言語に直す。"""
    program = parse(tip_import.convert(SMT), TABLE)
    contracts.learn(program)
    kinds = [type(i).__name__ for i in program.items]
    assert kinds.count("Function") == 2 and len(program.types) == 2 and kinds[-1] == "Method"
    m = program.items[-1]
    assert [c.kind for c in m.clauses] == ["requires", "ensures"] and not m.body
