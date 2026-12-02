"""Clone the official schedule template and fill leader morning/afternoon cells."""

from __future__ import annotations

import copy
import io
import re
import zipfile
from dataclasses import dataclass
from datetime import date
from pathlib import Path
from typing import Iterable

from lxml import etree

W_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
NSMAP = {"w": W_NS}


def qn(tag: str) -> str:
    return f"{{{W_NS}}}{tag}"


DEFAULT_LEADERS = [
    "周健",
    "雷科",
    "曹波",
    "游忠源",
    "唐毅",
    "梁龙",
    "董勇",
    "李坦",
    "杨亮",
    "侯向东",
]

NOTE_TEXT = "（排序待区委组织部反馈）"
TEMPLATE_PATH = Path(__file__).resolve().parent / "templates" / "source.docx"

FONTS = {
    "title": "方正小标宋_GBK",
    "name": "方正黑体_GBK",
    "body": "方正仿宋_GBK",
}


@dataclass
class LeaderSchedule:
    name: str
    today_am: str = ""
    today_pm: str = ""
    yesterday_am: str = ""
    yesterday_pm: str = ""


def format_leader_name(name: str) -> str:
    name = re.sub(r"\s+", "", name or "")
    if len(name) == 2:
        return f"{name[0]}  {name[1]}"
    return name


def _text_of(el: etree._Element) -> str:
    return "".join(t.text or "" for t in el.xpath(".//w:t", namespaces=NSMAP))


def _first_rpr(el: etree._Element) -> etree._Element | None:
    for rpr in el.xpath(".//w:r/w:rPr", namespaces=NSMAP):
        return copy.deepcopy(rpr)
    for rpr in el.xpath(".//w:pPr/w:rPr", namespaces=NSMAP):
        return copy.deepcopy(rpr)
    return None


def _ensure_rpr(rpr: etree._Element | None, font_name: str) -> etree._Element:
    node = copy.deepcopy(rpr) if rpr is not None else etree.Element(qn("rPr"))
    fonts = node.find(qn("rFonts"))
    if fonts is None:
        fonts = etree.Element(qn("rFonts"))
        node.insert(0, fonts)
    fonts.set(qn("eastAsia"), font_name)
    fonts.set(qn("cs"), font_name)
    fonts.set(qn("hint"), "eastAsia")
    if node.find(qn("b")) is None:
        node.append(etree.Element(qn("b")))
    if node.find(qn("bCs")) is None:
        node.append(etree.Element(qn("bCs")))
    sz = node.find(qn("sz"))
    if sz is None:
        sz = etree.Element(qn("sz"))
        node.append(sz)
    sz.set(qn("val"), "21")
    sz_cs = node.find(qn("szCs"))
    if sz_cs is None:
        sz_cs = etree.Element(qn("szCs"))
        node.append(sz_cs)
    sz_cs.set(qn("val"), "21")
    return node


def _make_run(text: str, rpr: etree._Element | None) -> etree._Element:
    r = etree.Element(qn("r"))
    if rpr is not None:
        r.append(copy.deepcopy(rpr))
    t = etree.SubElement(r, qn("t"))
    if text.startswith(" ") or text.endswith(" ") or "  " in text:
        t.set("{http://www.w3.org/XML/1998/namespace}space", "preserve")
    t.text = text
    return r


def _clear_runs(paragraph: etree._Element) -> None:
    for child in list(paragraph):
        if child.tag == qn("r"):
            paragraph.remove(child)
        elif child.tag in {qn("hyperlink"), qn("ins"), qn("del")}:
            paragraph.remove(child)


def _set_paragraph_text(paragraph: etree._Element, text: str, rpr: etree._Element | None) -> None:
    _clear_runs(paragraph)
    paragraph.append(_make_run(text, rpr))


def _split_items(content: str) -> list[str]:
    content = (content or "").strip()
    if not content:
        return []

    # Normalize full-width digits / dots a bit
    content = content.replace("．", ".")
    lines = [ln.strip() for ln in content.splitlines() if ln.strip()]
    if len(lines) > 1:
        return [re.sub(r"^\d+[\.、．]\s*", "", ln) for ln in lines]

    parts = re.split(r"(?:(?<=\D)|^)(\d+)[\.、．]\s*", content)
    # re.split with group: ['', '1', 'a', '2', 'b'] or ['single']
    if len(parts) >= 3:
        items = []
        i = 1
        while i + 1 < len(parts):
            items.append(parts[i + 1].strip())
            i += 2
        items = [x for x in items if x]
        if items:
            return items

    return [content]


def _period_lines(period: str, content: str) -> list[str]:
    items = _split_items(content)
    if not items:
        return [f"{period}："]
    if len(items) == 1:
        return [f"{period}：{items[0]}"]
    lines = [f"{period}：1.{items[0]}"]
    for idx, item in enumerate(items[1:], start=2):
        lines.append(f"{idx}.{item}")
    return lines


def _set_cell_lines(cell: etree._Element, lines: Iterable[str], font_name: str = FONTS["body"]) -> None:
    lines = list(lines)
    paragraphs = cell.xpath("./w:p", namespaces=NSMAP)
    if not paragraphs:
        p = etree.SubElement(cell, qn("p"))
        paragraphs = [p]

    template_p = paragraphs[0]
    p_pr = template_p.find(qn("pPr"))
    rpr = _ensure_rpr(_first_rpr(cell) or _first_rpr(template_p), font_name)

    for p in paragraphs:
        cell.remove(p)

    for line in lines:
        p = etree.Element(qn("p"))
        if p_pr is not None:
            p_pr_copy = copy.deepcopy(p_pr)
            old = p_pr_copy.find(qn("rPr"))
            if old is not None:
                p_pr_copy.remove(old)
            p_pr_copy.append(_ensure_rpr(rpr, font_name))
            p.append(p_pr_copy)
        _set_paragraph_text(p, line, rpr)
        cell.append(p)


def _set_name_cell(cell: etree._Element, name: str) -> None:
    display = format_leader_name(name)
    paragraphs = cell.xpath("./w:p", namespaces=NSMAP)
    if not paragraphs:
        return
    rpr = _ensure_rpr(_first_rpr(cell), FONTS["name"])
    for extra in paragraphs[1:]:
        cell.remove(extra)
    p_pr = paragraphs[0].find(qn("pPr"))
    if p_pr is not None:
        old = p_pr.find(qn("rPr"))
        if old is not None:
            p_pr.remove(old)
        p_pr.append(_ensure_rpr(rpr, FONTS["name"]))
    _set_paragraph_text(paragraphs[0], display, rpr)


def _update_title(body: etree._Element, schedule_date: date) -> None:
    for p in body.xpath("./w:p", namespaces=NSMAP):
        text = _text_of(p)
        if "工作安排" in text and "经开区" in text:
            rpr = _ensure_rpr(_first_rpr(p), FONTS["title"])
            title = f"经开区管委会（区政府）领导{schedule_date.month}月{schedule_date.day}日工作安排"
            p_pr = p.find(qn("pPr"))
            if p_pr is not None:
                old = p_pr.find(qn("rPr"))
                if old is not None:
                    p_pr.remove(old)
                p_pr.append(_ensure_rpr(rpr, FONTS["title"]))
            _set_paragraph_text(p, title, rpr)
            return


def _remove_note(body: etree._Element) -> None:
    for p in list(body.xpath("./w:p", namespaces=NSMAP)):
        if NOTE_TEXT in _text_of(p):
            body.remove(p)


def _iter_leader_blocks(table: etree._Element) -> list[tuple[etree._Element, etree._Element]]:
    rows = table.xpath("./w:tr", namespaces=NSMAP)
    blocks = []
    # row0 header; then pairs
    i = 1
    while i + 1 < len(rows):
        blocks.append((rows[i], rows[i + 1]))
        i += 2
    return blocks


def fill_document(
    leaders: list[LeaderSchedule],
    schedule_date: date,
    template_path: Path | None = None,
) -> bytes:
    template_path = template_path or TEMPLATE_PATH
    if len(leaders) != 10:
        raise ValueError("当前模板按 10 位领导固定行数设计，请保持 10 人（可留空内容）")

    with zipfile.ZipFile(template_path, "r") as zf:
        original_files = {name: zf.read(name) for name in zf.namelist()}

    root = etree.fromstring(original_files["word/document.xml"])
    body = root.find(qn("body"))
    if body is None:
        raise RuntimeError("invalid document.xml: missing body")

    _update_title(body, schedule_date)
    _remove_note(body)

    table = body.find(qn("tbl"))
    if table is None:
        raise RuntimeError("template missing main table")

    blocks = _iter_leader_blocks(table)
    if len(blocks) != 10:
        raise RuntimeError(f"template leader blocks expected 10, got {len(blocks)}")

    for leader, (am_row, pm_row) in zip(leaders, blocks):
        am_cells = am_row.xpath("./w:tc", namespaces=NSMAP)
        pm_cells = pm_row.xpath("./w:tc", namespaces=NSMAP)
        if len(am_cells) < 3 or len(pm_cells) < 3:
            raise RuntimeError("unexpected table shape")

        _set_name_cell(am_cells[0], leader.name)
        _set_cell_lines(am_cells[1], _period_lines("上午", leader.today_am), FONTS["body"])
        _set_cell_lines(am_cells[2], _period_lines("上午", leader.yesterday_am), FONTS["body"])
        _set_cell_lines(pm_cells[1], _period_lines("下午", leader.today_pm), FONTS["body"])
        _set_cell_lines(pm_cells[2], _period_lines("下午", leader.yesterday_pm), FONTS["body"])

    xml_bytes = etree.tostring(
        root,
        xml_declaration=True,
        encoding="UTF-8",
        standalone=True,
    )
    xml_text = xml_bytes.decode("utf-8")
    for font, label in (
        (FONTS["title"], "标题"),
        (FONTS["name"], "姓名"),
        (FONTS["body"], "正文"),
    ):
        if f'w:eastAsia="{font}"' not in xml_text and f"w:eastAsia=\"{font}\"" not in xml_text:
            # lxml may serialize as eastAsia without prefix in Clark form; check Clark too
            if font not in xml_text:
                raise RuntimeError(f"版式校验失败：缺少{label}字体 {font}")
    if NOTE_TEXT in xml_text:
        raise RuntimeError("版式校验失败：备注段落未删除")
    if "vMerge" not in xml_text:
        raise RuntimeError("版式校验失败：姓名纵向合并丢失")


    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as out:
        for name, data in original_files.items():
            if name == "word/document.xml":
                out.writestr(name, xml_bytes)
            else:
                out.writestr(name, data)
    return buf.getvalue()


def default_leaders_payload() -> list[dict]:
    return [
        {
            "name": name,
            "today_am": "",
            "today_pm": "",
            "yesterday_am": "",
            "yesterday_pm": "",
        }
        for name in DEFAULT_LEADERS
    ]
