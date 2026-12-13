"""Build the illustrated guide from its editable Markdown source.

Document tooling only: requires reportlab and Pillow. It is not needed to run HemoLink.
"""

from pathlib import Path
import re
from html import escape

from PIL import Image as PillowImage
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.platypus import (
    BaseDocTemplate,
    Frame,
    Image,
    KeepTogether,
    PageBreak,
    PageTemplate,
    Paragraph,
    Preformatted,
    Spacer,
    Table,
    TableStyle,
)
from reportlab.platypus.tableofcontents import TableOfContents

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'docs' / 'PROJECT_AND_SITE_GUIDE.md'
OUTPUT = ROOT / 'output' / 'pdf' / 'HemoLink_Project_and_Site_Guide.pdf'
OUTPUT.parent.mkdir(parents=True, exist_ok=True)
PAGE_W, PAGE_H = letter
MARGIN_X, TOP, BOTTOM = 46, 43, 43
WIDTH = PAGE_W - 2 * MARGIN_X

styles = getSampleStyleSheet()
styles.add(ParagraphStyle('GuideTitle', fontName='Helvetica-Bold', fontSize=25,
                          leading=29, textColor=colors.black, spaceAfter=13))
styles.add(ParagraphStyle('GuideChapter', fontName='Helvetica-Bold', fontSize=17,
                          leading=21, textColor=colors.black, spaceAfter=13,
                          keepWithNext=True))
styles.add(ParagraphStyle('GuideSub', fontName='Helvetica-Bold', fontSize=11.5,
                          leading=15, textColor=colors.black, spaceBefore=9,
                          spaceAfter=5, keepWithNext=True))
styles.add(ParagraphStyle('GuideBody', fontName='Helvetica', fontSize=11,
                          leading=14.6, textColor=colors.HexColor('#252525'),
                          spaceAfter=8))
styles.add(ParagraphStyle('GuideList', parent=styles['GuideBody'], leftIndent=15,
                          firstLineIndent=-13, spaceAfter=6))
styles.add(ParagraphStyle('GuideCaption', fontName='Helvetica-Oblique', fontSize=8.5,
                          leading=11, alignment=TA_CENTER, spaceAfter=11,
                          textColor=colors.HexColor('#595959')))
styles.add(ParagraphStyle('GuideCell', fontName='Helvetica', fontSize=9.5, leading=12.2,
                          textColor=colors.HexColor('#252525')))
styles.add(ParagraphStyle('GuideCellHeader', parent=styles['GuideCell'],
                          fontName='Helvetica-Bold', textColor=colors.white))
styles.add(ParagraphStyle('GuideCode', fontName='Courier', fontSize=9,
                          leading=12, leftIndent=12, spaceBefore=6, spaceAfter=12))
styles.add(ParagraphStyle('GuideContents', fontName='Helvetica', fontSize=10.5,
                          leading=15, textColor=colors.black, spaceAfter=5,
                          leftIndent=0, firstLineIndent=0))


def inline(value):
    value = escape(value)
    value = re.sub(r'`([^`]+)`', r'<font name="Courier">\1</font>', value)
    value = re.sub(r'\*\*([^*]+)\*\*', r'<b>\1</b>', value)
    value = re.sub(r'\[([^]]+)\]\(([^)]+)\)',
                   lambda m: '<link href="' + m[2] + '" color="#193e63">' + m[1] + '</link>',
                   value)
    return value


def p(value, style='GuideBody'):
    return Paragraph(inline(value), styles[style])


def table(rows):
    count = len(rows[0])
    first_heading = rows[0][0].lower()
    if count == 4:
        widths = [WIDTH * .55, WIDTH * .13, WIDTH * .13, WIDTH * .19]
    elif count == 3:
        if first_heading == 'account':
            widths = [WIDTH * .21, WIDTH * .44, WIDTH * .35]
        elif first_heading == 'sidebar entry':
            widths = [WIDTH * .27, WIDTH * .17, WIDTH * .56]
        else:
            widths = [WIDTH * .23, WIDTH * .23, WIDTH * .54]
    else:
        widths = [WIDTH * .34, WIDTH * .66]
    cells = [[p(cell, 'GuideCellHeader' if idx == 0 else 'GuideCell')
              for cell in row] for idx, row in enumerate(rows)]
    result = Table(cells, colWidths=widths, repeatRows=1, hAlign='LEFT', spaceAfter=12)
    commands = [
        ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor('#353b43')),
        ('GRID', (0, 0), (-1, -1), .5, colors.HexColor('#d9d9d9')),
        ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'),
        ('LEFTPADDING', (0, 0), (-1, -1), 8),
        ('RIGHTPADDING', (0, 0), (-1, -1), 8),
        ('TOPPADDING', (0, 0), (-1, -1), 6),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 6),
        ('ROWBACKGROUNDS', (0, 1), (-1, -1), [colors.white, colors.HexColor('#f5f6f7')]),
    ]
    result.setStyle(TableStyle(commands))
    return result


class GuideDoc(BaseDocTemplate):
    def afterFlowable(self, flowable):
        if isinstance(flowable, Paragraph) and flowable.style.name == 'GuideChapter':
            text = flowable.getPlainText()
            if text == 'Contents':
                return
            key = 'chapter-' + re.sub('[^a-zA-Z0-9]+', '-', text)
            self.canv.bookmarkPage(key)
            self.canv.addOutlineEntry(text, key, 0, False)
            self.notify('TOCEntry', (0, text, self.page, key))


def footer(canvas, doc):
    canvas.saveState()
    canvas.setFont('Helvetica', 8)
    canvas.setFillColor(colors.HexColor('#606060'))
    canvas.drawString(MARGIN_X, 23, 'HemoLink project and website guide')
    canvas.drawRightString(PAGE_W - MARGIN_X, 23, str(doc.page))
    canvas.restoreState()


def parse(source):
    lines = source.splitlines()
    story = []
    i = 0
    while i < len(lines):
        line = lines[i].strip()
        if not line:
            i += 1
            continue
        if line == '<!-- page -->':
            story.append(PageBreak())
        elif line == '<!-- contents -->':
            contents = TableOfContents()
            contents.levelStyles = [styles['GuideContents']]
            contents.dotsMinLevel = 0
            story += [contents, Spacer(1, 17)]
        elif line.startswith('# '):
            story.append(p(line[2:], 'GuideTitle'))
        elif line.startswith('## '):
            story.append(p(line[3:], 'GuideChapter'))
        elif line.startswith('### '):
            story.append(p(line[4:], 'GuideSub'))
        elif line.startswith('!['):
            match = re.fullmatch(r'!\[([^]]*)\]\(([^)]+)\)', line)
            path = SOURCE.parent / match[2]
            with PillowImage.open(path) as original:
                w, h = original.size
            factor = min(WIDTH / w, 240 / h)
            figure = Image(str(path), width=w * factor, height=h * factor)
            figure.hAlign = 'CENTER'
            caption = p(match[1] + ' | Captured 17 October 2026', 'GuideCaption')
            story.append(KeepTogether([figure, Spacer(1, 5), caption]))
        elif line.startswith('|'):
            rows = []
            while i < len(lines) and lines[i].strip().startswith('|'):
                cells = [x.strip() for x in lines[i].strip().strip('|').split('|')]
                if not all(re.fullmatch(r':?-+:?', x) for x in cells):
                    rows.append(cells)
                i += 1
            story.append(table(rows))
            continue
        elif line.startswith('```'):
            code = []
            i += 1
            while i < len(lines) and not lines[i].startswith('```'):
                code.append(lines[i])
                i += 1
            story.append(Preformatted('\n'.join(code), styles['GuideCode']))
        elif re.match(r'^\d+\. ', line):
            story.append(p(line, 'GuideList'))
        else:
            paragraph = [line]
            i += 1
            while i < len(lines) and lines[i].strip():
                if lines[i].strip().startswith(('#', '<!--', '![', '|', '```')):
                    break
                paragraph.append(lines[i].strip())
                i += 1
            story.append(p(' '.join(paragraph)))
            continue
        i += 1
    return story


doc = GuideDoc(str(OUTPUT), pagesize=letter, leftMargin=MARGIN_X,
               rightMargin=MARGIN_X, topMargin=TOP, bottomMargin=BOTTOM,
               title='HemoLink project and website guide', author='HemoLink project')
frame = Frame(MARGIN_X, BOTTOM, WIDTH, PAGE_H - TOP - BOTTOM,
              leftPadding=0, rightPadding=0, topPadding=0, bottomPadding=0)
doc.addPageTemplates(PageTemplate(id='guide', frames=frame, onPage=footer))
doc.multiBuild(parse(SOURCE.read_text(encoding='utf-8')))
print(OUTPUT)
