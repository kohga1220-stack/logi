"""構文木の式 → Logi のソースの式。"""

from . import keywords, kinds
from . import syntax as s

IMPLIES, LOGIC, COMPARE, SUM, PRODUCT, UNARY, POSTFIX, ATOM = range(8)


def escaped(text, quote):
    for a, b in (("\\", "\\\\"), ("\n", "\\n"), ("\t", "\\t"), (quote, "\\" + quote)):
        text = text.replace(a, b)
    return text


def unparse(e, table=None):
    """読み直すと同じ式になるソース。"""
    table = table or keywords.load()

    def at(e, least):
        text, level = go(e)
        return text if level >= least else f"({text})"

    def commas(items):
        return ", ".join(at(x, IMPLIES) for x in items)

    def go(e):
        if isinstance(e, s.Num):
            return e.value, ATOM
        if isinstance(e, s.Real):
            return e.value, ATOM
        if isinstance(e, s.Char):
            return f"'{escaped(e.value, chr(39))}'", ATOM
        if isinstance(e, s.Text):
            return f'"{escaped(e.value, chr(34))}"', ATOM
        if isinstance(e, s.Convert):
            return f"{table[e.type]}({at(e.value, IMPLIES)})", ATOM
        if isinstance(e, s.Bool):
            return table["true" if e.value else "false"], ATOM
        if isinstance(e, s.Name):
            return e.name, ATOM
        if isinstance(e, s.Call):
            return f"{e.name}({commas(e.args)})", ATOM
        if isinstance(e, s.Any):
            return "_" + (f": {kinds.spell(e.type, table)}" if e.type else ""), ATOM
        if isinstance(e, s.Make):
            return f"{e.form}({commas(e.args)})" if e.args else e.form, ATOM
        if isinstance(e, s.Is):
            return f"{at(e.value, POSTFIX)}.{e.form}?", POSTFIX
        if isinstance(e, s.Part):
            return f"{at(e.value, POSTFIX)}.{e.name}", POSTFIX
        if isinstance(e, s.Array):
            return f"[{commas(e.items)}]", ATOM
        if isinstance(e, s.Length):
            return f"|{at(e.array, IMPLIES)}|", ATOM
        if isinstance(e, s.Contents):
            return f"{table['contents']}({at(e.array, IMPLIES)})", ATOM
        if isinstance(e, s.Index):
            return f"{at(e.array, POSTFIX)}[{at(e.index, IMPLIES)}]", POSTFIX
        if isinstance(e, s.Update):
            return f"{at(e.array, POSTFIX)}[{at(e.index, IMPLIES)} := {at(e.value, IMPLIES)}]", POSTFIX
        if isinstance(e, s.Slice):
            low, high = (at(x, IMPLIES) if x else "" for x in (e.low, e.high))
            return f"{at(e.array, POSTFIX)}[{low}..{high}]", POSTFIX
        if isinstance(e, s.Quantifier):
            ranges = ", ".join(f"{r.name}: {at(r.low, SUM)}..{at(r.high, SUM)}" for r in e.ranges)
            return f"{table[e.kind]} {ranges} {{ {at(e.body, IMPLIES)} }}", ATOM
        if isinstance(e, s.IfExpr):
            return (f"{table['if']} {at(e.cond, IMPLIES)} {{ {at(e.then, IMPLIES)} }} {table['else']} "
                    f"{{ {at(e.other, IMPLIES)} }}", ATOM)
        if isinstance(e, s.Unary):
            return e.op + at(e.operand, UNARY), UNARY
        if isinstance(e, s.Compare):
            return at(e.operands[0], SUM) + "".join(f" {op} {at(x, SUM)}" for (op, _), x in zip(e.ops, e.operands[1:])), COMPARE
        if e.op == "==>":
            return f"{at(e.left, LOGIC)} ==> {at(e.right, IMPLIES)}", IMPLIES
        if e.op in ("&&", "||"):
            same = isinstance(e.left, s.Binary) and e.left.op == e.op          # && と || を混ぜるときは、括弧がいる
            return f"{at(e.left, LOGIC if same else COMPARE)} {e.op} {at(e.right, COMPARE)}", LOGIC
        level = SUM if e.op in "+-" else PRODUCT
        return f"{at(e.left, level)} {e.op} {at(e.right, level + 1)}", level
    return at(e, IMPLIES)
