"""表計算ソフトが書き出した CSV を、そのまま読めるか。証明器は使わない。"""

import pytest

from logilang.stats import data, kiku
from logilang.stats.__main__ import main
from logilang.stats.call import NotAllowed

SHEET = """名前,性別,点数,前,後,
一郎,男,"1,200",3,5,
花子,女,NA,4,6,
次郎,男, 70 ,,5,
,,,,,
五月,女,80,2,9,
"""


@pytest.mark.parametrize("code", ["utf-8", "utf-8-sig", "cp932"])
def test_a_sheet_is_read_as_it_is(tmp_path, code):
    path = tmp_path / "a.csv"
    path.write_bytes(SHEET.replace("\n", "\r\n").encode(code))
    names, rows, notes = data.read(path)
    assert names == ["名前", "性別", "点数", "前", "後"]
    assert [r["点数"] for r in rows] == ["1200", "", "70", "80"] and [r["前"] for r in rows] == ["3", "4", "", "2"]
    assert ("Shift_JIS の文字として読んだ" in notes) == (code == "cp932") and "列「点数」の「NA」1個は、空の値として読んだ" in notes


def test_tabs_and_text_columns(tmp_path):
    path = tmp_path / "a.tsv"
    path.write_text("組\t答え\t数\nあ\t未回答\t1\nい\tはい\t－\n", encoding="utf-8")
    names, rows, notes = data.read(path)
    assert rows == [{"組": "あ", "答え": "未回答", "数": "1"}, {"組": "い", "答え": "はい", "数": ""}]          # 文字の列の「未回答」は、答えの1つかもしれないので残す
    assert notes == ["列「数」の「－」1個は、空の値として読んだ"]


@pytest.mark.parametrize("text, words", [("", "空のファイル"), ("a,b,a\n1,2,3\n", "同じ名前の列"), ("a,b\n1,2,3\n", "2行目の値の数")])
def test_a_broken_sheet_is_refused(tmp_path, text, words):
    path = tmp_path / "a.csv"
    path.write_text(text, encoding="utf-8")
    with pytest.raises(NotAllowed, match=words):
        data.read(path)


def test_the_guide_offers_questions_that_can_be_read(tmp_path, capsys):
    path = tmp_path / "a.csv"
    path.write_bytes(SHEET.encode("cp932"))
    assert main(["例", str(path)]) == 0
    out = capsys.readouterr().out
    assert "4行、5列" in out and "点数: 数（70 から 1200、空 1個）" in out and "性別: 文字（男、女）" in out
    asked = [line.split('"')[1] for line in out.splitlines() if " 聞く " in line]
    names, rows, _ = data.read(path)
    assert "前と後に有意な差がある？" in asked and "性別で後に差がある？" in asked and not any("名前" in q for q in asked)
    assert all(kiku.Reader(kiku.Table(names, rows)).read(q) for q in asked)


def test_a_column_name_is_needed(capsys, tmp_path):
    assert main(["記述", str(tmp_path / "a.csv")]) == 2 and "列の名前" in capsys.readouterr().err
