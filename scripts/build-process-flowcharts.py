"""Generate the implemented PostgreSQL and MongoDB workflow diagrams."""
from pathlib import Path
import math
from reportlab.pdfgen import canvas
from reportlab.lib import colors
from reportlab.lib.pagesizes import A3, landscape
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont

ROOT = Path(__file__).resolve().parents[1]


def build():
    out = ROOT / 'output/pdf/HemoLink_Process_Flowcharts.pdf'
    out.parent.mkdir(parents=True, exist_ok=True)
    for name, file in [('Arial', 'arial.ttf'), ('Arial-Bold', 'arialbd.ttf')]:
        pdfmetrics.registerFont(TTFont(name, 'C:/Windows/Fonts/' + file))
    W, H = landscape(A3)
    navy, ink, muted = [colors.HexColor(s) for s in ('#172d49', '#22324a', '#54677d')]
    c = canvas.Canvas(str(out), pagesize=(W, H))
    c.setTitle('HemoLink - PostgreSQL and MongoDB Process Flowcharts')
    c.setAuthor('HemoLink')

    def text(x, y, label, size=11, bold=False, color=ink):
        c.setFillColor(color)
        c.setFont('Arial-Bold' if bold else 'Arial', size)
        for i, line in enumerate(label.split('\n')):
            c.drawCentredString(x, H-y-i*(size+4), line)

    def box(x, y, w, h, label, kind='process', size=11):
        palette = {'sql': ('#edf2ff', '#3556a5'), 'mongo': ('#e8f5ef', '#167267'), 'decision': ('#fff4df', '#aa7620'),
                   'error': ('#fff0f0', '#a72140'), 'process': ('#f3f5f9', '#71829a'),
                   'end': ('#172d49', '#172d49')}
        fill, stroke = palette[kind]
        c.setFillColor(colors.HexColor(fill)); c.setStrokeColor(colors.HexColor(stroke)); c.setLineWidth(1.3)
        if kind == 'decision':
            p = c.beginPath(); p.moveTo(x+w/2, H-y); p.lineTo(x+w, H-y-h/2)
            p.lineTo(x+w/2, H-y-h); p.lineTo(x, H-y-h/2); p.close(); c.drawPath(p, stroke=1, fill=1)
        else:
            c.roundRect(x, H-y-h, w, h, 8, stroke=1, fill=1)
        for line in label.split('\n'):
            assert pdfmetrics.stringWidth(line, 'Arial-Bold' if kind == 'end' else 'Arial', size) < w-12, line
        n = len(label.split('\n'))
        text(x+w/2, y+h/2-(n-1)*(size+4)/2+size*.34, label, size, kind == 'end', colors.white if kind == 'end' else ink)

    def arrow(points, label=None, lx=None, ly=None):
        c.setStrokeColor(muted); c.setFillColor(muted); c.setLineWidth(1.3)
        p = c.beginPath(); p.moveTo(points[0][0], H-points[0][1])
        for x, y in points[1:]: p.lineTo(x, H-y)
        c.drawPath(p)
        (x0, y0), (x, y) = points[-2:]; angle = math.atan2(y-y0, x-x0)
        p = c.beginPath(); p.moveTo(x, H-y)
        for d in (2.65, -2.65): p.lineTo(x+7*math.cos(angle+d), H-(y+7*math.sin(angle+d)))
        p.close(); c.drawPath(p, stroke=0, fill=1)
        if label: text(lx if lx is not None else (x+x0)/2, ly if ly is not None else (y+y0)/2-5, label, 10, True)

    def header(n, title):
        c.setFillColor(navy); c.rect(0, H-52, W, 52, fill=1, stroke=0)
        c.setFont('Arial-Bold', 21); c.setFillColor(colors.white); c.drawString(28, H-32, title)
        c.setFillColor(muted); c.setFont('Arial', 10)
        c.drawString(28, 22, f'HemoLink | Process flowchart | {n}/2')
        c.drawRightString(W-28, 22, 'Implemented PostgreSQL + MongoDB workflow')

    header(1, 'HemoLink: complete system process')
    box(440,72,310,42,'Start PostgreSQL, MongoDB and Express\nInitialize schema / indexes; seed empty stores')
    box(440,136,310,42,'Sign in: verify password\nCreate SQL session; load React workspace')
    box(440,202,310,48,'Express API boundary\nSession + role + origin + CSRF + validation')
    arrow([(595,114),(595,136)]); arrow([(595,178),(595,202)])
    box(60,202,270,48,'Invalid / unauthorized input\nReturn error; no business mutation','error')
    arrow([(440,226),(330,226)],'Reject',385,218)
    centers=[151,447,743,1039]
    labels=['Inventory and hospitals','Emergency dispatch','Donor network','History, reports and alerts']
    bodies=[
      'Receive physical units\nQuarantine / release / expiry\nAdmin hospital maintenance',
      'Save request + unique retry key\nAllocate by earliest expiry (FEFO)\nDetailed decision flow on page 2',
      'Create / update donor profile\nValidate fields and coordinates\nRead / filter matching profiles',
      'SQL joins, grouping and CSV\nSaved outcomes / audit inspection\nSimulated alerts: recheck consent']
    stores=[
      'PostgreSQL\nblood_bags, hospitals, audit_events\nStock + audit transaction: commit / rollback',
      'PostgreSQL allocation + saved request\nShortage: rollback, then MongoDB search\nSave donor outcome in PostgreSQL',
      'MongoDB donors\nGeoJSON Point + 2dsphere index\nAvailability + consent + health flags',
      'PostgreSQL history + alert_simulations\nMongoDB current donor recheck\nSimulation only; no real messages']
    arrow([(595,250),(595,275),(151,275),(151,300)])
    for cx in centers[1:]: arrow([(595,275),(cx,275),(cx,300)])
    for cx,label,body,store in zip(centers,labels,bodies,stores):
        box(cx-119,300,238,40,label,'end')
        box(cx-119,365,238,86,body,size=10.6); arrow([(cx,340),(cx,365)])
        box(cx-119,482,238,88,store,'mongo' if cx == 743 else 'sql',10.2); arrow([(cx,451),(cx,482)])
        arrow([(cx,570),(cx,604),(595,604),(595,634)])
    box(345,634,500,50,'Return data / saved outcome; publish live update event (SSE)\nMain site refetches current records and refreshes the interface','end')
    arrow([(595,684),(595,715)])
    box(345,715,500,46,'Read-only database browser on localhost:8001\nActual SQL tables / MongoDB documents; optional 5-second refresh')
    text(160,726,'PostgreSQL tables\nMongoDB documents',bold=True)
    text(1015,726,'Persistent local stores\nNo distributed transaction',bold=True)
    c.showPage()

    header(2,'Emergency dispatch: transaction, fallback and recovery')
    box(420,68,340,44,'Validate active hospital; expire stale stock\nPersist request with unique retry key')
    box(420,137,340,44,'Acquire per-request session advisory lock\nRead saved request by retry key')
    arrow([(590,112),(590,137)]); arrow([(590,181),(590,207)])
    box(485,207,210,76,'Saved response\nalready exists?','decision',12)
    box(46,215,282,60,'Return saved response\nNo second allocation\nFinish request','end')
    arrow([(485,245),(328,245)],'Yes',401,233)
    arrow([(590,283),(590,318)],'No',610,303)
    box(420,318,340,64,'BEGIN; per-group transaction advisory lock\nIn-transaction expiry pass; 8-second lock timeout\nFEFO: ORDER BY expiry_date LIMIT qty FOR UPDATE','sql',10.2)
    arrow([(590,382),(590,414)])
    box(485,414,210,80,'Enough valid\nexact-group units?','decision',12)
    box(46,325,282,64,'Allocation / write error\nROLLBACK open transaction\nReturn error; allow safe retry','error')
    arrow([(420,350),(328,350)],'Error',373,338)
    box(46,525,282,80,'UPDATE selected bags: dispatched\nINSERT dispensing audit_events\nUPDATE request + saved response','sql',10.6)
    arrow([(485,454),(357,454),(357,565),(328,565)],'Yes',393,443)
    box(46,640,282,50,'COMMIT PostgreSQL allocation\nStock + audit + saved outcome together','sql')
    arrow([(187,605),(187,640)])
    arrow([(46,565),(25,565),(25,357),(46,357)],'Error',25,467)
    box(46,725,282,44,'Return dispatched result + live update\nFinally release session lock / client','end',10.5)
    arrow([(187,690),(187,725)])
    box(838,414,300,50,'ROLLBACK allocation\nNo partial dispatch','sql',12)
    arrow([(695,454),(780,454),(780,439),(838,439)],'No',748,443)
    box(838,493,300,62,'MongoDB donors: $near within 10 km\nExact group + available + consenting\nGeoJSON Point and 2dsphere index','mongo')
    arrow([(988,464),(988,493)])
    box(883,587,210,78,'Zero donors\nat 10 km?','decision',12)
    arrow([(988,555),(988,587)])
    box(416,512,340,65,'Donor search fails\nSave matching_unavailable in SQL; return 503\nStock unchanged; retry matching from history','error',10.4)
    arrow([(838,524),(756,524)],'Error',795,513)
    box(416,618,340,52,'Save awaiting_donors response in PostgreSQL\nInclude donor response and search radius','sql')
    arrow([(883,626),(756,644)],'No',812,620)
    box(838,703,300,56,'Search 25 km; save PostgreSQL result:\nawaiting_donors or no_donors\nSearch failure uses unavailable outcome','mongo',10.7)
    arrow([(988,665),(988,703)],'Yes',1008,688)
    box(416,716,340,52,'Return result + SSE; release session lock / client\nOptional: recheck donors, log simulated alerts','end',10.5)
    arrow([(586,670),(586,716)]); arrow([(838,735),(756,742)])
    arrow([(416,546),(385,546),(385,742),(416,742)])
    text(595,794,'Request session lock survives ROLLBACK; group transaction lock releases at COMMIT / ROLLBACK.',10)
    c.showPage(); c.save()
    print(out)


if __name__ == '__main__':
    build()
