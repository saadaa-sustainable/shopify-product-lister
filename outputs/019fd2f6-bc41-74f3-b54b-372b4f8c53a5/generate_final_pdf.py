import json
from datetime import datetime, timedelta
from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import LongTable, PageBreak, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle


BASE = Path("/Users/saadaa/Documents/Product-Lister-for-Shopify/outputs/019fd2f6-bc41-74f3-b54b-372b4f8c53a5")
DATA_PATH = BASE / "final_workbook_data.json"
PDF_PATH = BASE / "eUpkaran_Verification_KTPL_Complaint_Format_Final.pdf"
BLUE = colors.HexColor("#1F4E78")
GRID = colors.HexColor("#B7B7B7")


def text(value, date=False, percent=False):
    if value is None:
        return ""
    if date and isinstance(value, (int, float)):
        return (datetime(1899, 12, 30) + timedelta(days=value)).strftime("%d/%m/%Y")
    if percent and isinstance(value, (int, float)):
        return f"{value:.0%}"
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    return str(value)


styles = getSampleStyleSheet()
title = ParagraphStyle("TitleClean", parent=styles["Title"], fontName="Helvetica-Bold", fontSize=20, leading=23, textColor=BLUE, alignment=TA_CENTER, spaceAfter=3)
subtitle = ParagraphStyle("SubtitleClean", parent=styles["Heading2"], fontName="Helvetica-Bold", fontSize=16, leading=19, alignment=TA_CENTER, spaceAfter=3)
meta = ParagraphStyle("MetaClean", parent=styles["BodyText"], fontName="Helvetica-Oblique", fontSize=11, leading=13, alignment=TA_CENTER, textColor=colors.HexColor("#555555"))
cell = ParagraphStyle("Cell", parent=styles["BodyText"], fontName="Helvetica", fontSize=10, leading=12, alignment=TA_LEFT)
cell_center = ParagraphStyle("CellCenter", parent=cell, alignment=TA_CENTER)
head = ParagraphStyle("Head", parent=cell_center, fontName="Helvetica-Bold", fontSize=10.5, leading=12.5, textColor=colors.white)
summary_cell = ParagraphStyle("SummaryCell", parent=styles["BodyText"], fontName="Helvetica", fontSize=14, leading=17, alignment=TA_LEFT)
summary_center = ParagraphStyle("SummaryCenter", parent=summary_cell, alignment=TA_CENTER)
summary_head = ParagraphStyle("SummaryHead", parent=summary_center, fontName="Helvetica-Bold", fontSize=13.5, leading=16, textColor=colors.white)


def p(value, style=cell):
    safe = text(value).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\n", "<br/>")
    return Paragraph(safe, style)


def section_header(story, rows):
    story.extend([
        Paragraph(text(rows[0][0]), title),
        Paragraph(text(rows[1][0]), subtitle),
        Paragraph(text(rows[2][0]), meta),
        Paragraph(text(rows[3][0]), meta),
        Spacer(1, 4 * mm),
    ])


def footer(canvas, doc):
    canvas.saveState()
    canvas.setFont("Helvetica", 6)
    canvas.setFillColor(colors.HexColor("#666666"))
    canvas.drawCentredString(landscape(A4)[0] / 2, 7 * mm, f"Page {doc.page}")
    canvas.restoreState()


data = json.loads(DATA_PATH.read_text())
log_rows = [row for row in data["log"][8:] if row[0] is not None]
pending = [row for row in log_rows if row[8] == "Pending"]
assert len(log_rows) == 189
assert sum(row[5] == "offline" for row in log_rows) == 28
assert len(pending) == 3
assert {row[2] for row in pending} == {"DVT Pump 1", "DVT Pump 2", "Portable Ventilator (Transport)"}
assert data["summary"][6][3:6] == [189, 186, 3]

doc = SimpleDocTemplate(str(PDF_PATH), pagesize=landscape(A4), leftMargin=9 * mm, rightMargin=9 * mm, topMargin=9 * mm, bottomMargin=12 * mm, title="e-Upkaran Verification and KTPL Complaint Report", author="SMS Medical College")
story = []

# Verification Status
verification = data["verification"]
section_header(story, verification)
verification_rows = [verification[7]] + [row for row in verification[8:] if isinstance(row[0], (int, float))]
verification_table = []
for row_index, row in enumerate(verification_rows):
    rendered = []
    for col_index, value in enumerate(row):
        rendered.append(p(text(value, percent=(row_index > 0 and col_index == 4)), head if row_index == 0 else (cell_center if col_index not in (1, 12) else cell)))
    verification_table.append(rendered)
vt = Table(verification_table, colWidths=[19, 93, 45, 45, 47, 40, 45, 45, 52, 47, 50, 51, 132], repeatRows=1)
vt.setStyle(TableStyle([
    ("BACKGROUND", (0, 0), (-1, 0), BLUE),
    ("GRID", (0, 0), (-1, -1), 0.35, GRID),
    ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
    ("LEFTPADDING", (0, 0), (-1, -1), 1.5),
    ("RIGHTPADDING", (0, 0), (-1, -1), 1.5),
    ("TOPPADDING", (0, 0), (-1, -1), 2),
    ("BOTTOMPADDING", (0, 0), (-1, -1), 2),
]))
story.extend([vt, PageBreak()])

# KTPL Complaint Log
log = data["log"]
section_header(story, log)
log_table = [[p(value, head) for value in log[7]]]
for row in log_rows:
    rendered = []
    for col_index, value in enumerate(row):
        value = text(value, date=col_index in (4, 7))
        rendered.append(p(value, cell_center if col_index in (0, 3, 4, 5, 7, 8, 9) else cell))
    log_table.append(rendered)
lt = LongTable(log_table, colWidths=[24, 98, 82, 55, 55, 90, 120, 58, 70, 45, 83], repeatRows=1, splitByRow=1)
log_style = [
    ("BACKGROUND", (0, 0), (-1, 0), BLUE),
    ("GRID", (0, 0), (-1, -1), 0.3, GRID),
    ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
    ("LEFTPADDING", (0, 0), (-1, -1), 1.25),
    ("RIGHTPADDING", (0, 0), (-1, -1), 1.25),
    ("TOPPADDING", (0, 0), (-1, -1), 1.3),
    ("BOTTOMPADDING", (0, 0), (-1, -1), 1.3),
]
for row_index, row in enumerate(log_rows, start=1):
    if row[8] == "Pending":
        log_style.append(("BACKGROUND", (0, row_index), (-1, row_index), colors.HexColor("#FFF2CC")))
lt.setStyle(TableStyle(log_style))
story.extend([lt, PageBreak()])

# Consolidated Summary
summary = data["summary"]
section_header(story, summary)
summary_rows = [summary[5], summary[6], summary[26]]
summary_table = []
for row_index, row in enumerate(summary_rows):
    summary_table.append([p(value, summary_head if row_index == 0 else (summary_cell if col_index in (1, 6) else summary_center)) for col_index, value in enumerate(row)])
st = Table(summary_table, colWidths=[28, 130, 90, 78, 78, 78, 248], repeatRows=1)
st.setStyle(TableStyle([
    ("BACKGROUND", (0, 0), (-1, 0), BLUE),
    ("BACKGROUND", (0, 2), (-1, 2), colors.HexColor("#D9EAF7")),
    ("GRID", (0, 0), (-1, -1), 0.45, GRID),
    ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
    ("LEFTPADDING", (0, 0), (-1, -1), 4),
    ("RIGHTPADDING", (0, 0), (-1, -1), 4),
    ("TOPPADDING", (0, 0), (-1, -1), 5),
    ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
    ("FONTNAME", (0, 2), (-1, 2), "Helvetica-Bold"),
]))
story.append(st)

doc.build(story, onFirstPage=footer, onLaterPages=footer)
print(PDF_PATH)
