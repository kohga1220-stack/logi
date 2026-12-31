"""Excel のファイル（.xlsx）から、値の表を取り出す。中身は zip に入った XML なので、Python だけで読める。"""

import re
import zipfile
from datetime import datetime, timedelta
from decimal import Decimal
from xml.etree import ElementTree

from .call import NotAllowed

LINK = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"
DATES = {*range(14, 23), *range(27, 37), *range(45, 48), *range(50, 59)}          # 日付や時刻の、決まった見せ方の番号
BIG = 300 * 1024 * 1024


def tag(x):
    return x.tag.rsplit("}", 1)[-1]


def words(x):
    """文字。ふりがな（rPh）は除く。"""
    return "".join(t.text or "" for part in x for t in ([part] if tag(part) == "t" else part if tag(part) == "r" else []) if tag(t) == "t")


def number(text):
    """Excel は、0.1 を 0.10000000000000001 のように書くことがある。見えるとおりの15桁に戻す。"""
    return format(Decimal(f"{float(text):.15g}"), "f")


def when(text, old):
    day = (datetime(1904, 1, 1) if old else datetime(1899, 12, 30)) + timedelta(days=float(text))
    day += timedelta(microseconds=500_000)
    if 0 <= float(text) < 1:                                             # 時刻だけ
        return day.strftime("%H:%M:%S")
    return day.strftime("%Y-%m-%d" if day.hour == day.minute == day.second == 0 else "%Y-%m-%d %H:%M:%S")


def column(name):
    n = 0
    for c in name:
        n = n * 26 + ord(c) - 64
    return n - 1


def read(path):
    """(行の一覧。(何行目か, 値の一覧) の形, 説明)。はじめのシートだけを読む。"""
    try:
        with zipfile.ZipFile(path) as z:
            if sum(i.file_size for i in z.infolist()) > BIG:
                raise NotAllowed("Excel のファイルが大きすぎる。CSV で保存し直してください")
            names = set(z.namelist())
            tree = lambda name: ElementTree.fromstring(z.read(name))      # noqa: E731
            book = tree("xl/workbook.xml")
            sheets = [s for part in book if tag(part) == "sheets" for s in part if s.get("state") in (None, "visible")]
            old = any(tag(p) == "workbookPr" and p.get("date1904") in ("1", "true") for p in book)
            links = {r.get("Id"): r.get("Target") for r in tree("xl/_rels/workbook.xml.rels")}
            shared = [words(x) for x in tree("xl/sharedStrings.xml")] if "xl/sharedStrings.xml" in names else []
            dated = styles(tree("xl/styles.xml")) if "xl/styles.xml" in names else []
            where = links[sheets[0].get(LINK)]
            page = tree(where.lstrip("/") if where.startswith("/") else "xl/" + where)
    except (zipfile.BadZipFile, KeyError, IndexError, ElementTree.ParseError, OSError) as e:
        if isinstance(e, FileNotFoundError):
            raise
        raise NotAllowed("Excel のファイルとして読めない（パスワードが付いていれば外すか、CSV で保存し直してください）") from None
    rows = []
    for part in page:
        for row in part if tag(part) == "sheetData" else []:
            line, cells = int(row.get("r", len(rows) + 1)), []
            for c in row:
                at = column(re.match("[A-Z]+", c.get("r"))[0]) if c.get("r") else len(cells)
                cells += [""] * (at + 1 - len(cells))
                kind, value = c.get("t", "n"), next((v.text or "" for v in c if tag(v) == "v"), "")
                if kind == "s" and value:
                    value = shared[int(value)]
                elif kind == "inlineStr":
                    value = "".join(words(x) for x in c if tag(x) == "is")
                elif kind == "b":
                    value = "TRUE" if value == "1" else "FALSE"
                elif kind == "n" and value:
                    style = int(c.get("s", 0))
                    value = when(value, old) if style < len(dated) and dated[style] else number(value)
                cells[at] = value.strip()
            rows.append((line, cells))
    note = [f"シート「{sheets[0].get('name')}」だけを読んだ（ほかに {'、'.join('「' + s.get('name') + '」' for s in sheets[1:])}）"] if len(sheets) > 1 else []
    return rows, note


def styles(x):
    """見せ方の番号ごとに、日付かどうか。"""
    own = {int(f.get("numFmtId")): f.get("formatCode", "") for part in x if tag(part) == "numFmts" for f in part}
    date = lambda n: n in DATES or bool(re.search("[ymdhs]", re.sub(r'"[^"]*"|\[(?!h|m|s)[^\]]*\]|\\.', "", own.get(n, "")), re.I))      # noqa: E731
    return [date(int(f.get("numFmtId", 0))) for part in x if tag(part) == "cellXfs" for f in part]
