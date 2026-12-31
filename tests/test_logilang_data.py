"""表計算ソフトが書き出した CSV を、そのまま読めるか。証明器は使わない。"""

import zipfile

import pytest

from logilang.stats import data, excel, kiku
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


def workbook(path, rows, more="", shared=""):
    """小さな .xlsx。Excel が書く形（共有の文字、ふりがな、日付の見せ方、2枚目のシート）を入れる。"""
    head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    main_ns, rel = "http://schemas.openxmlformats.org/spreadsheetml/2006/main", "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
    with zipfile.ZipFile(path, "w") as z:
        z.writestr("xl/workbook.xml", f'{head}<workbook xmlns="{main_ns}" xmlns:r="{rel}"><sheets><sheet name="隠し" sheetId="9" state="hidden" r:id="rId9"/><sheet name="回答" sheetId="1" r:id="rId1"/>{more}</sheets></workbook>')
        z.writestr("xl/_rels/workbook.xml.rels", f'{head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="worksheets/sheet2.xml"/></Relationships>')
        z.writestr("xl/sharedStrings.xml", f'{head}<sst xmlns="{main_ns}">{shared}</sst>')
        z.writestr("xl/styles.xml", f'{head}<styleSheet xmlns="{main_ns}"><numFmts><numFmt numFmtId="170" formatCode="yyyy&quot;年&quot;m&quot;月&quot;"/><numFmt numFmtId="171" formatCode="0.0&quot;days&quot;"/></numFmts><cellXfs><xf numFmtId="0"/><xf numFmtId="14"/><xf numFmtId="170"/><xf numFmtId="171"/></cellXfs></styleSheet>')
        z.writestr("xl/worksheets/sheet1.xml", f'{head}<worksheet xmlns="{main_ns}"><sheetData>{rows}</sheetData></worksheet>')


def test_an_excel_file_is_read(tmp_path):
    path = tmp_path / "a.xlsx"
    shared = '<si><t>名前</t><rPh sb="0" eb="2"><t>ナマエ</t></rPh></si><si><r><t>点</t></r><r><t>数</t></r></si><si><t>日付</t></si><si><t>長さ</t></si><si><t>三橋</t></si>'
    rows = ('<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c><c r="D1" t="s"><v>3</v></c><c r="E1" t="inlineStr"><is><t>可否</t></is></c></row>'
            '<row r="2"><c r="A2" t="s"><v>4</v></c><c r="B2"><v>5.0999999999999996</v></c><c r="C2" s="1"><v>46113</v></c><c r="D2" s="3"><v>1.5</v></c><c r="E2" t="b"><v>1</v></c></row>'
            '<row r="4"><c r="A4" t="str"><v>花子</v></c><c r="C4" s="2"><v>46114.5</v></c><c r="D4"><v>1E-3</v></c><c r="E4" t="b"><v>0</v></c></row>')
    workbook(path, rows, '<sheet name="メモ" sheetId="2" r:id="rId2"/>', shared)
    names, table, notes = data.read(path)
    assert names == ["名前", "点数", "日付", "長さ", "可否"]
    assert [list(r.values()) for r in table] == [["三橋", "5.1", "2026-04-01", "1.5", "TRUE"], ["花子", "", "2026-04-02 12:00:00", "0.001", "FALSE"]]
    assert excel.when("0.545138888888889", False) == "13:05:00" and excel.when("0", True) == "00:00:00" and excel.when("1", True) == "1904-01-02"
    assert [r.line for r in table] == [2, 4] and notes == ["シート「回答」だけを読んだ（ほかに 「メモ」）"]


def test_a_file_that_only_looks_like_excel(tmp_path):
    path = tmp_path / "a.xlsx"
    path.write_text("a,b\n1,2\n", encoding="utf-8")
    with pytest.raises(NotAllowed, match="Excel のファイルとして読めない"):
        data.read(path)
    with pytest.raises(NotAllowed, match="保存し直して"):
        data.read(tmp_path / "a.xls")
    with pytest.raises(OSError):
        data.read(tmp_path / "nothing.xlsx")


def test_rounded_fractions_are_put_back(tmp_path):
    path = tmp_path / "a.csv"
    path.write_text("得点,はかった値,答え\n2.6666666667,2.66666,1.3333333333\n0.333333333333333,2.1234567891,はい\n-1.25,3,いいえ\n", encoding="utf-8")
    names, rows, notes = data.read(path)
    assert [r["得点"] for r in rows] == ["8/3", "1/3", "-1.25"] and rows[0].shown == {"得点": "2.6666666667"} and rows[2].shown == {}
    assert [r["はかった値"] for r in rows] == ["2.66666", "2.1234567891", "3"] and rows[0]["答え"] == "1.3333333333"
    assert len(notes) == 1 and "2.6666666667 など" in notes[0] and "8/3" in notes[0]
