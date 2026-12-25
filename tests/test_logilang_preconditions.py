"""足りない前提条件の案（logilang/preconditions.py）の試験。数の多い確かめは tests/drop_requires.py。"""

import shutil
from pathlib import Path

import pytest
from drop_requires import bare

from logilang import keywords, preconditions
from logilang.parser import parse
from logilang.syntax import Program
from logilang.trial import parser, speech
from logilang.unparse import unparse

ROOT = Path(__file__).resolve().parent.parent
TABLE, WORDS = keywords.load(), keywords.load_marks()


@pytest.mark.parametrize("path, name, expected", [
    ("logilang/examples/ok/10_satuso.logi", "satuso", "apano(pona_semuna)"),
    ("logilang/examples/ok/3_tipito.logi", "tipito", "tota_numa >= 0 && patala_numa > 0"),
    ("logilang/examples/ok/11_lase_pona.logi", "lase_pona", "|pona_semuna| > 0"),
    ("tests/loops/lase_kopi.logi", "ano", "|la| <= |le|"),                              # もとは ==。これでも正しいので、ゆるいほう
])
def test_a_dropped_precondition_comes_back(path, name, expected):
    program = parse((ROOT / path).read_text(encoding="utf-8"))
    less = [bare(i) if i.name == name else i for i in program.items]
    found = preconditions.suggest(Program(less, []), next(i for i in less if i.name == name))
    assert " && ".join(map(unparse, found)) == expected


@pytest.mark.parametrize("name", ["1_kuawo", "5_ekate_ila", "6_sumole_sukua", "7_ano_semuna", "9_satuso"])
def test_a_real_mistake_is_not_hidden_by_a_precondition(name):
    program = parse((ROOT / "logilang/examples/stop" / f"{name}.logi").read_text(encoding="utf-8"))
    for m in program.items:
        if getattr(m, "results", None):
            assert preconditions.suggest(program, m) is None


@pytest.mark.skipif(shutil.which("dafny") is None, reason="dafny が入っていない")
def test_a_sentence_true_only_for_some_arguments():
    program = parser.parse("mutosa a(i: numa) leta (leta_numa: numa) { leta_numa := i * 2; }", TABLE)
    [found] = speech.judge(program, TABLE, "a:\nleta_numa pio moli lase tanute i pulonu.\n", WORDS)
    assert found.status == "unchecked" and found.why.startswith("間違い。動かすと破れる: i = 0")
    assert "前提条件に「nijo i > 0」を足せば正しい（証明できた）" in found.why
