"""CSV と Excel のファイルを読む。表計算ソフトが書き出した形（Shift_JIS・タブ区切り・桁区切りのコンマ・NA など）も、そのまま使えるようにする。"""

import csv
import re
from collections import Counter
from fractions import Fraction
from pathlib import Path

from . import excel
from .call import NotAllowed

MISSING = {"NA", "N/A", "#N/A", "NaN", "nan", "NULL", "null", "欠損", "欠測", "未回答", "無回答", "-", "－", "―", "ー", "."}
THOUSANDS = re.compile(r"[-+]?\d{1,3}(,\d{3})+(\.\d+)?")


class Row(dict):
    """1行。line は、ファイルの何行目か。shown は、読むときに直した値の、もとの書き方。"""
    line, shown = 0, {}


def is_number(text):
    try:
        Fraction(text)
        return True
    except (ValueError, ZeroDivisionError):
        return False


def cut_off(text):
    """「2.6666666667」のように、割り切れない値を途中で丸めたものなら、もとの分数（8/3）。違えば None。"""
    if not re.fullmatch(r"-?\d+\.\d{9,}", text):
        return None
    places, value = len(text.split(".")[1]), Fraction(text)
    near = value.limit_denominator(60)
    return near if near != value and abs(near - value) <= Fraction(1, 10 ** places) else None


def sheet(path):
    """CSV の行。(何行目か, 値の一覧) の形。"""
    raw, notes = Path(path).read_bytes(), []
    for code in ("utf-8-sig", "cp932", None):
        if code is None:
            raise NotAllowed("文字の形式が分からない。UTF-8 の CSV で保存し直してください")
        try:
            text = raw.decode(code)
            break
        except UnicodeDecodeError:
            continue
    if code == "cp932":
        notes.append("Shift_JIS の文字として読んだ")
    top = text.split("\n", 1)[0]
    return list(enumerate(csv.reader(text.splitlines(keepends=True), delimiter="\t" if "\t" in top and "," not in top else ","), 1)), notes


def read(path):
    """(列の名前, 行の一覧, 読むときに直したことの説明)。"""
    if str(path).lower().endswith((".xlsx", ".xlsm")):
        lines, notes = excel.read(path)
    elif str(path).lower().endswith((".xls", ".numbers", ".ods")):
        raise NotAllowed("この形式は読めない。.xlsx か CSV で保存し直してください")
    else:
        lines, notes = sheet(path)
    lines = [(n, [c.strip() for c in cells]) for n, cells in lines if any(c.strip() for c in cells)]
    if not lines:
        raise NotAllowed("空のファイル")
    names = lines[0][1]
    twice = [n for n, k in Counter(n for n in names if n).items() if k > 1]
    if twice:
        raise NotAllowed(f"同じ名前の列が2つある: {'、'.join(twice)}")
    keep = [k for k, n in enumerate(names) if n]
    rows = []
    for n, cells in lines[1:]:
        if any(cells[len(names):]):
            raise NotAllowed(f"{n}行目の値の数が、列の数より多い")
        rows.append(Row({names[k]: cells[k] if k < len(cells) else "" for k in keep}))
        rows[-1].line = n
    names = [names[k] for k in keep]
    for name in names:
        cells = [r[name] for r in rows if r[name]]
        plain = [c.replace(",", "") if THOUSANDS.fullmatch(c) else c for c in cells if c not in MISSING]
        if not plain or not all(map(is_number, plain)):                     # 文字の列は、そのまま
            continue
        gone = Counter(c for c in cells if c in MISSING)
        for r in rows:
            r[name] = "" if r[name] in MISSING else r[name].replace(",", "") if THOUSANDS.fullmatch(r[name]) else r[name]
        guessed = [(r, f) for r in rows if r[name] and (f := cut_off(r[name])) is not None]
        for r, f in guessed:
            r.shown = {**r.shown, name: r[name]}
            r[name] = str(f)
        if guessed:
            r, f = guessed[0]
            notes.append(f"列「{name}」の {r.shown[name]} などは、割り切れない値を丸めたものと見て、{f} のような分数に戻した")
        if gone:
            notes.append(f"列「{name}」の{'、'.join(f'「{c}」{k}個' for c, k in gone.items())}は、空の値として読んだ")
    return names, rows, notes
