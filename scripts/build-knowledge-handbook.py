# -*- coding: utf-8 -*-
"""生成《小医小医·知识图鉴全知识点手册》Word 文档。"""
from __future__ import annotations

import json
from collections import OrderedDict
from datetime import date
from pathlib import Path

from docx import Document
from docx.enum.section import WD_SECTION
from docx.enum.table import WD_ALIGN_VERTICAL
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor

ROOT = Path(r"D:\Doubao\chats\2026-12-03\new-chat-1")
CARDS_PATH = ROOT / "src" / "data" / "cards.json"
OUT_PATH = ROOT / "小医小医-知识图鉴全知识点手册.docx"

NAVY = RGBColor(0x1E, 0x34, 0x48)
INK = RGBColor(0x1A, 0x1A, 0x1A)
GRAY = RGBColor(0x66, 0x76, 0x86)
LIGHT_GRAY = RGBColor(0x8B, 0x99, 0xA7)
ACCENT = RGBColor(0x2F, 0x6F, 0x8A)
WHITE = RGBColor(0xFF, 0xFF, 0xFF)
HEADER_FILL = "E9F2F8"
COVER_FILL = "F2F7FB"
BORDER = "BFD2DF"

SUBJECT_ORDER = ["病理生理学", "病理学"]


def set_run_font(run, cn_font: str, size: float, bold: bool = False, color: RGBColor | None = None):
    run.font.name = "Times New Roman"
    run.font.size = Pt(size)
    run.font.bold = bold
    if color is not None:
        run.font.color.rgb = color
    rPr = run._element.get_or_add_rPr()
    rFonts = rPr.find(qn("w:rFonts"))
    if rFonts is None:
        rFonts = OxmlElement("w:rFonts")
        rPr.append(rFonts)
    rFonts.set(qn("w:ascii"), "Times New Roman")
    rFonts.set(qn("w:hAnsi"), "Times New Roman")
    rFonts.set(qn("w:eastAsia"), cn_font)


def set_style_font(style, cn_font: str, size: float, bold: bool = False, color: RGBColor = INK):
    style.font.name = "Times New Roman"
    style.font.size = Pt(size)
    style.font.bold = bold
    style.font.color.rgb = color
    rPr = style.element.get_or_add_rPr()
    rFonts = rPr.find(qn("w:rFonts"))
    if rFonts is None:
        rFonts = OxmlElement("w:rFonts")
        rPr.append(rFonts)
    rFonts.set(qn("w:ascii"), "Times New Roman")
    rFonts.set(qn("w:hAnsi"), "Times New Roman")
    rFonts.set(qn("w:eastAsia"), cn_font)


def add_page_field(paragraph):
    run = paragraph.add_run()
    begin = OxmlElement("w:fldChar")
    begin.set(qn("w:fldCharType"), "begin")
    instr = OxmlElement("w:instrText")
    instr.set(qn("xml:space"), "preserve")
    instr.text = " PAGE "
    sep = OxmlElement("w:fldChar")
    sep.set(qn("w:fldCharType"), "separate")
    run._r.append(begin)
    run._r.append(instr)
    run._r.append(sep)
    text_run = paragraph.add_run("1")
    set_run_font(text_run, "宋体", 9, False, GRAY)
    end_run = paragraph.add_run()
    end = OxmlElement("w:fldChar")
    end.set(qn("w:fldCharType"), "end")
    end_run._r.append(end)


def add_toc_field(paragraph):
    run = paragraph.add_run()
    begin = OxmlElement("w:fldChar")
    begin.set(qn("w:fldCharType"), "begin")
    begin.set(qn("w:dirty"), "true")
    instr = OxmlElement("w:instrText")
    instr.set(qn("xml:space"), "preserve")
    instr.text = ' TOC \\o "1-2" \\h \\z \\u '
    sep = OxmlElement("w:fldChar")
    sep.set(qn("w:fldCharType"), "separate")
    run._r.append(begin)
    run._r.append(instr)
    run._r.append(sep)
    placeholder = paragraph.add_run("目录将在打开文档时自动生成；若未显示，请全选后按 F9 更新。")
    set_run_font(placeholder, "宋体", 9, False, GRAY)
    end_run = paragraph.add_run()
    end = OxmlElement("w:fldChar")
    end.set(qn("w:fldCharType"), "end")
    end_run._r.append(end)


def set_cell_shading(cell, fill: str):
    tcPr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), fill)
    tcPr.append(shd)


def set_table_borders(table, color: str = BORDER):
    tblPr = table._tbl.tblPr
    borders = OxmlElement("w:tblBorders")
    for edge in ("top", "left", "bottom", "right", "insideH", "insideV"):
        el = OxmlElement(f"w:{edge}")
        el.set(qn("w:val"), "single")
        el.set(qn("w:sz"), "4")
        el.set(qn("w:space"), "0")
        el.set(qn("w:color"), color)
        borders.append(el)
    tblPr.append(borders)


def mark_row(row, header: bool = False):
    trPr = row._tr.get_or_add_trPr()
    cant = OxmlElement("w:cantSplit")
    trPr.append(cant)
    if header:
        hdr = OxmlElement("w:tblHeader")
        hdr.set(qn("w:val"), "true")
        trPr.append(hdr)


def set_cell_text(cell, text: str, size: float = 10.5, bold: bool = False,
                  align=WD_ALIGN_PARAGRAPH.CENTER, color: RGBColor = INK):
    cell.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
    p = cell.paragraphs[0]
    p.alignment = align
    p.paragraph_format.left_indent = Cm(0)
    p.paragraph_format.right_indent = Cm(0)
    p.paragraph_format.first_line_indent = Cm(0)
    p.paragraph_format.space_before = Pt(0)
    p.paragraph_format.space_after = Pt(0)
    p.paragraph_format.line_spacing = 1.0
    run = p.add_run(text)
    set_run_font(run, "宋体", size, bold, color)


def add_body(doc, text: str, size: float = 12, indent: bool = True):
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    p.paragraph_format.space_before = Pt(0)
    p.paragraph_format.space_after = Pt(4)
    p.paragraph_format.line_spacing = 1.5
    p.paragraph_format.first_line_indent = Cm(0.85) if indent else Cm(0)
    run = p.add_run(text)
    set_run_font(run, "宋体", size, False, INK)
    return p


def add_chapter_meta(doc, cards_count: int, points_count: int):
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(0)
    p.paragraph_format.space_after = Pt(3)
    p.paragraph_format.line_spacing = 1.0
    p.paragraph_format.keep_with_next = True
    run = p.add_run(f"{cards_count} 张卡片 · {points_count} 条知识点")
    set_run_font(run, "宋体", 9, False, LIGHT_GRAY)


def add_card(doc, card: dict):
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(7)
    p.paragraph_format.space_after = Pt(1)
    p.paragraph_format.line_spacing = 1.0
    p.paragraph_format.keep_with_next = True
    p.paragraph_format.left_indent = Cm(0)

    r_id = p.add_run(card["cardId"])
    set_run_font(r_id, "宋体", 8.5, False, ACCENT)

    gap = p.add_run("  ")
    set_run_font(gap, "宋体", 8.5, False, WHITE)

    r_name = p.add_run(card["name"])
    set_run_font(r_name, "黑体", 11.5, True, NAVY)

    gap2 = p.add_run("  ")
    set_run_font(gap2, "宋体", 8.5, False, WHITE)

    r_rarity = p.add_run(f"[{card['rarity']}]")
    set_run_font(r_rarity, "宋体", 8.5, False, LIGHT_GRAY)

    for point in card["back"]["keyPoints"]:
        bp = doc.add_paragraph(style="List Bullet")
        bp.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
        bp.paragraph_format.left_indent = Cm(0.72)
        bp.paragraph_format.first_line_indent = Cm(-0.32)
        bp.paragraph_format.right_indent = Cm(0)
        bp.paragraph_format.space_before = Pt(0)
        bp.paragraph_format.space_after = Pt(2)
        bp.paragraph_format.line_spacing = 1.2
        run = bp.add_run(point)
        set_run_font(run, "宋体", 10.5, False, INK)


def main():
    cards = json.loads(CARDS_PATH.read_text(encoding="utf-8"))
    assert len(cards) == 207, len(cards)
    total_points = sum(len(c["back"]["keyPoints"]) for c in cards)
    assert total_points == 466, total_points

    doc = Document()

    # 页面设置：A4，2.5 cm
    section = doc.sections[0]
    section.page_width = Cm(21)
    section.page_height = Cm(29.7)
    for side in ("top_margin", "bottom_margin", "left_margin", "right_margin"):
        setattr(section, side, Cm(2.5))

    # 样式
    normal = doc.styles["Normal"]
    set_style_font(normal, "宋体", 12, False, INK)
    normal.paragraph_format.line_spacing = 1.5
    normal.paragraph_format.space_before = Pt(0)
    normal.paragraph_format.space_after = Pt(4)
    normal.paragraph_format.first_line_indent = Cm(0.85)

    title_style = doc.styles["Title"]
    set_style_font(title_style, "黑体", 18, True, INK)
    title_style.paragraph_format.alignment = WD_ALIGN_PARAGRAPH.CENTER
    title_style.paragraph_format.space_before = Pt(0)
    title_style.paragraph_format.space_after = Pt(18)
    title_style.paragraph_format.first_line_indent = Cm(0)

    h1 = doc.styles["Heading 1"]
    set_style_font(h1, "黑体", 14, True, INK)
    h1.paragraph_format.space_before = Pt(10)
    h1.paragraph_format.space_after = Pt(5)
    h1.paragraph_format.keep_with_next = True
    h1.paragraph_format.first_line_indent = Cm(0)
    pPr = h1.element.get_or_add_pPr()
    pBdr = OxmlElement("w:pBdr")
    bottom = OxmlElement("w:bottom")
    bottom.set(qn("w:val"), "single")
    bottom.set(qn("w:sz"), "6")
    bottom.set(qn("w:space"), "4")
    bottom.set(qn("w:color"), "C8DAE7")
    pBdr.append(bottom)
    pPr.append(pBdr)

    h2 = doc.styles["Heading 2"]
    set_style_font(h2, "黑体", 12, True, INK)
    h2.paragraph_format.space_before = Pt(8)
    h2.paragraph_format.space_after = Pt(4)
    h2.paragraph_format.keep_with_next = True
    h2.paragraph_format.first_line_indent = Cm(0)

    bullet = doc.styles["List Bullet"]
    set_style_font(bullet, "宋体", 10.5, False, INK)
    bullet.paragraph_format.line_spacing = 1.2
    bullet.paragraph_format.space_before = Pt(0)
    bullet.paragraph_format.space_after = Pt(2)

    # 打开文档时更新域
    settings = doc.settings.element
    update = OxmlElement("w:updateFields")
    update.set(qn("w:val"), "true")
    settings.append(update)

    # 封面
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_before = Pt(105)
    p.paragraph_format.space_after = Pt(6)
    run = p.add_run("小医小医 · 知识图鉴")
    set_run_font(run, "宋体", 10.5, False, ACCENT)

    p = doc.add_paragraph(style="Title")
    p.add_run("全知识点手册")

    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_before = Pt(0)
    p.paragraph_format.space_after = Pt(6)
    run = p.add_run("病理生理学 · 病理学")
    set_run_font(run, "宋体", 11, False, GRAY)

    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_before = Pt(0)
    p.paragraph_format.space_after = Pt(26)
    run = p.add_run("207 张卡片｜466 条知识点｜30 个章节")
    set_run_font(run, "宋体", 10.5, False, GRAY)

    cover_table = doc.add_table(rows=2, cols=3)
    cover_table.alignment = WD_ALIGN_PARAGRAPH.CENTER
    cover_table.autofit = False
    for i in range(3):
        cover_table.columns[i].width = Cm(4.0)
    for row in cover_table.rows:
        for cell in row.cells:
            cell.width = Cm(4.0)
            set_cell_shading(cell, COVER_FILL)
    # 去边框
    tblPr = cover_table._tbl.tblPr
    borders = OxmlElement("w:tblBorders")
    for edge in ("top", "left", "bottom", "right", "insideH", "insideV"):
        el = OxmlElement(f"w:{edge}")
        el.set(qn("w:val"), "nil")
        borders.append(el)
    tblPr.append(borders)
    values = [("207", "卡片"), ("466", "知识点"), ("30", "章节")]
    for idx, (num, label) in enumerate(values):
        c0 = cover_table.cell(0, idx)
        c0.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
        pp = c0.paragraphs[0]
        pp.alignment = WD_ALIGN_PARAGRAPH.CENTER
        pp.paragraph_format.space_before = Pt(8)
        pp.paragraph_format.space_after = Pt(0)
        rr = pp.add_run(num)
        set_run_font(rr, "黑体", 18, True, ACCENT)
        c1 = cover_table.cell(1, idx)
        c1.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
        pp = c1.paragraphs[0]
        pp.alignment = WD_ALIGN_PARAGRAPH.CENTER
        pp.paragraph_format.space_before = Pt(0)
        pp.paragraph_format.space_after = Pt(8)
        rr = pp.add_run(label)
        set_run_font(rr, "宋体", 9, False, GRAY)

    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_before = Pt(150)
    p.paragraph_format.space_after = Pt(0)
    run = p.add_run(f"{date.today().year} 年 {date.today().month} 月")
    set_run_font(run, "宋体", 10, False, GRAY)

    # 目录节
    doc.add_section(WD_SECTION.NEW_PAGE)
    section = doc.sections[-1]
    section.page_width = Cm(21)
    section.page_height = Cm(29.7)
    for side in ("top_margin", "bottom_margin", "left_margin", "right_margin"):
        setattr(section, side, Cm(2.5))
    section.footer.is_linked_to_previous = False
    section.footer.paragraphs[0].text = ""

    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_before = Pt(0)
    p.paragraph_format.space_after = Pt(4)
    run = p.add_run("目　录")
    set_run_font(run, "黑体", 14, True, INK)

    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_before = Pt(0)
    p.paragraph_format.space_after = Pt(14)
    run = p.add_run("两级目录：学科与章节")
    set_run_font(run, "宋体", 9, False, LIGHT_GRAY)

    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(0)
    p.paragraph_format.space_after = Pt(0)
    p.paragraph_format.line_spacing = 1.0
    add_toc_field(p)

    # 正文节
    doc.add_section(WD_SECTION.NEW_PAGE)
    section = doc.sections[-1]
    section.page_width = Cm(21)
    section.page_height = Cm(29.7)
    for side in ("top_margin", "bottom_margin", "left_margin", "right_margin"):
        setattr(section, side, Cm(2.5))
    section.footer.is_linked_to_previous = False
    footer_p = section.footer.paragraphs[0]
    footer_p.text = ""
    footer_p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    add_page_field(footer_p)

    # 正文从 1 开始页码
    sectPr = section._sectPr
    pgNumType = sectPr.find(qn("w:pgNumType"))
    if pgNumType is None:
        pgNumType = OxmlElement("w:pgNumType")
        sectPr.append(pgNumType)
    pgNumType.set(qn("w:start"), "1")

    # 阅读说明
    h = doc.add_paragraph("阅读说明", style="Heading 1")

    add_body(doc, "本手册按「小医小医」知识图鉴的卡片库整理，覆盖全部 207 张卡、466 条知识点。全部条目来自每张卡的背面内容，原文照录，没有扩写、改写或补充结论。")

    add_body(doc, "正文按「学科—章节—卡号」编排。章节名称与卡片库保持一致，不按教材重新编号；卡片顺序也沿用卡片库原始顺序，便于在 App 中逐张对照。")

    add_body(doc, "卡号 kb-physio-xxx、kb-path-xxx 与图鉴内卡片一一对应；N、R、SR、SSR 是卡片的稀有度标记，只反映游戏内解锁与抽取属性，不代表考试权重或重要程度。")

    add_body(doc, "建议分三遍使用：第一遍按章节通读，建立章节轮廓；第二遍只看卡名，遮住知识点尝试复述；第三遍回到 App 翻卡核对，把记不住的点对应到具体卡号。")

    add_body(doc, "本手册是考点摘要，不替代教材、课堂笔记与临床规范。涉及诊断、治疗、操作或具体病例判断时，请以现行教材和所在医院的规范为准。")

    # 表 1
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_before = Pt(10)
    p.paragraph_format.space_after = Pt(4)
    run = p.add_run("表 1　卡片库构成")
    set_run_font(run, "宋体", 10.5, False, INK)

    subj_counts = OrderedDict()
    for s in SUBJECT_ORDER:
        items = [c for c in cards if c["subject"] == s]
        chapters = list(OrderedDict.fromkeys(c["chapter"] for c in items))
        subj_counts[s] = (len(items), sum(len(c["back"]["keyPoints"]) for c in items), len(chapters))

    t = doc.add_table(rows=1, cols=4)
    t.alignment = WD_ALIGN_PARAGRAPH.CENTER
    t.autofit = False
    widths = [Cm(6.0), Cm(3.5), Cm(4.0), Cm(2.5)]
    for i, w in enumerate(widths):
        t.columns[i].width = w
    set_table_borders(t)
    headers = ["学科", "卡片数", "知识点数", "章节数"]
    for i, text in enumerate(headers):
        c = t.rows[0].cells[i]
        c.width = widths[i]
        set_cell_shading(c, HEADER_FILL)
        set_cell_text(c, text, 10.5, True, WD_ALIGN_PARAGRAPH.CENTER, INK)
    mark_row(t.rows[0], header=True)

    for s in SUBJECT_ORDER:
        row = t.add_row()
        mark_row(row)
        vals = [s, str(subj_counts[s][0]), str(subj_counts[s][1]), str(subj_counts[s][2])]
        aligns = [WD_ALIGN_PARAGRAPH.LEFT, WD_ALIGN_PARAGRAPH.CENTER,
                  WD_ALIGN_PARAGRAPH.CENTER, WD_ALIGN_PARAGRAPH.CENTER]
        for i, (val, al) in enumerate(zip(vals, aligns)):
            row.cells[i].width = widths[i]
            set_cell_text(row.cells[i], val, 10.5, False, al, INK)

    row = t.add_row()
    mark_row(row)
    vals = ["合计", str(len(cards)), str(total_points), str(len(SUBJECT_ORDER))]
    vals[3] = str(len({(c["subject"], c["chapter"]) for c in cards}))
    aligns = [WD_ALIGN_PARAGRAPH.LEFT, WD_ALIGN_PARAGRAPH.CENTER,
              WD_ALIGN_PARAGRAPH.CENTER, WD_ALIGN_PARAGRAPH.CENTER]
    for i, (val, al) in enumerate(zip(vals, aligns)):
        row.cells[i].width = widths[i]
        set_cell_text(row.cells[i], val, 10.5, True, al, INK)

    # 学科正文
    for s_index, s in enumerate(SUBJECT_ORDER):
        items = [c for c in cards if c["subject"] == s]
        chapters = list(OrderedDict.fromkeys(c["chapter"] for c in items))
        h = doc.add_paragraph(s, style="Heading 1")
        if s_index > 0:
            h.paragraph_format.page_break_before = True

        p = doc.add_paragraph()
        p.paragraph_format.space_before = Pt(0)
        p.paragraph_format.space_after = Pt(5)
        p.paragraph_format.line_spacing = 1.0
        run = p.add_run(
            f"本编收录 {len(items)} 张卡片、{sum(len(c['back']['keyPoints']) for c in items)} 条知识点，"
            f"按 {len(chapters)} 个章节排列。"
        )
        set_run_font(run, "宋体", 9.5, False, GRAY)

        for chapter in chapters:
            chap_cards = [c for c in items if c["chapter"] == chapter]
            h2p = doc.add_paragraph(chapter, style="Heading 2")
            add_chapter_meta(doc, len(chap_cards), sum(len(c["back"]["keyPoints"]) for c in chap_cards))
            for card in chap_cards:
                add_card(doc, card)

    # 文末说明
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(18)
    p.paragraph_format.space_after = Pt(0)
    p.paragraph_format.line_spacing = 1.0
    run = p.add_run("全书共 207 张卡片、466 条知识点。卡号可在 App「知识图鉴」内直接检索。")
    set_run_font(run, "宋体", 9, False, LIGHT_GRAY)

    # 文档属性
    doc.core_properties.title = "小医小医·知识图鉴全知识点手册"
    doc.core_properties.subject = "病理生理学与病理学 207 张知识卡的全部知识点"
    doc.core_properties.author = "小医小医"

    doc.save(OUT_PATH)
    print(f"OK {OUT_PATH} {OUT_PATH.stat().st_size} bytes")


if __name__ == "__main__":
    main()
