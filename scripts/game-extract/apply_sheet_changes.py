#!/usr/bin/env python3
"""Applies the sheet part of a content plan (content-diff.js) to CharacterTable.xlsx.

Patches the sheet XML inside the workbook instead of rewriting the file with a spreadsheet
library: a rewrite drops the date style of the 출시일 column, and the build then reads every
release date as empty. Called by content-apply.js; standard library only, so it also runs
with `python -I`.

    python apply_sheet_changes.py <plan.json> --workbook <CharacterTable.xlsx> [--dry]
"""
import datetime
import io
import json
import re
import sys
import zipfile
from xml.sax.saxutils import escape, unescape

CELL = re.compile(r'<c r="([A-Z]+)(\d+)"([^>]*?)(?:/>|>(.*?)</c>)', re.S)
ROW = re.compile(r'<row [^>]*?r="(\d+)"[^>]*>(.*?)</row>', re.S)
EPOCH = datetime.date(1899, 12, 30)


def col_index(col):
    n = 0
    for ch in col:
        n = n * 26 + ord(ch) - 64
    return n


def date_serial(value):
    return (datetime.date.fromisoformat(value) - EPOCH).days


def cell_xml(ref, kind, value, style=None):
    s = ' s="%s"' % style if style else ''
    if kind == 'date':
        return '<c r="%s"%s t="n"><v>%d</v></c>' % (ref, s, date_serial(value))
    if kind == 'n':
        return '<c r="%s"%s t="n"><v>%s</v></c>' % (ref, s, value)
    text = escape(str(value))
    if text == '':
        return '<c r="%s"%s t="str" />' % (ref, s)
    return '<c r="%s"%s t="str"><v>%s</v></c>' % (ref, s, text)


def sheet_entries(z):
    """Sheet name -> path of its XML inside the workbook."""
    targets = dict(re.findall(r'<Relationship [^>]*?Id="([^"]+)"[^>]*?Target="([^"]+)"', z.read('xl/_rels/workbook.xml.rels').decode('utf-8')))
    targets.update((i, t) for t, i in re.findall(r'<Relationship [^>]*?Target="([^"]+)"[^>]*?Id="([^"]+)"', z.read('xl/_rels/workbook.xml.rels').decode('utf-8')))
    out = {}
    for tag in re.findall(r'<sheet [^>]*?/>', z.read('xl/workbook.xml').decode('utf-8')):
        name = re.search(r' name="([^"]+)"', tag)
        rid = re.search(r' r:id="([^"]+)"', tag)
        if name and rid and rid.group(1) in targets:
            target = targets[rid.group(1)]
            out[unescape(name.group(1))] = target.lstrip('/') if target.startswith('/') else 'xl/' + target
    return out


def shared_strings(z):
    if 'xl/sharedStrings.xml' not in z.namelist():
        return []
    xml = z.read('xl/sharedStrings.xml').decode('utf-8')
    return [unescape(''.join(re.findall(r'<t[^>]*>(.*?)</t>', si, re.S))) for si in re.findall(r'<si>(.*?)</si>', xml, re.S)]


def cell_value(attrs, inner, strings):
    inner = inner or ''
    v = re.search(r'<v>(.*?)</v>', inner, re.S)
    if 't="s"' in attrs:
        return strings[int(v.group(1))] if v else ''
    if 't="inlineStr"' in attrs:
        return unescape(''.join(re.findall(r'<t[^>]*>(.*?)</t>', inner, re.S)))
    return unescape(v.group(1)) if v else ''


def style_of(body, col):
    for c in CELL.finditer(body):
        if c.group(1) == col:
            found = re.search(r' s="(\d+)"', c.group(3))
            return found.group(1) if found else None
    return None


def patch_sheet(xml, name, sets, appends, strings, report):
    row_of = {}
    for m in ROW.finditer(xml):
        first = CELL.search(m.group(2))
        if first and first.group(1) == 'A':
            row_of[cell_value(first.group(3), first.group(4), strings).strip()] = m
    # Group the edits per row and rebuild each touched row once, back to front so offsets stay valid.
    per_row = {}
    for change in sets:
        m = row_of.get(str(change['id']))
        if not m:
            raise SystemExit('%s: ID %s 행이 없습니다.' % (name, change['id']))
        per_row.setdefault(m.start(), (m, []))[1].append(change)
    for start in sorted(per_row, reverse=True):
        m, edits = per_row[start]
        rownum, body = m.group(1), m.group(2)
        for change in edits:
            ref = change['col'] + rownum
            found = next((c for c in CELL.finditer(body) if c.group(1) == change['col']), None)
            if found:
                style = re.search(r' s="(\d+)"', found.group(3))
                new = cell_xml(ref, change['type'], change['value'], style.group(1) if style else None)
                body = body[:found.start()] + new + body[found.end():]
            else:
                if change['type'] == 'date':
                    raise SystemExit('%s %s: 날짜 서식을 가져올 기존 셀이 없습니다.' % (name, ref))
                after = next((c for c in CELL.finditer(body) if col_index(c.group(1)) > col_index(change['col'])), None)
                pos = after.start() if after else len(body)
                body = body[:pos] + cell_xml(ref, change['type'], change['value']) + body[pos:]
            report.append('%s row %s %s' % (name, rownum, change['col']))
        xml = xml[:m.start()] + xml[m.start():m.start(2)] + body + '</row>' + xml[m.end():]
    if appends:
        rows = list(ROW.finditer(xml))
        last = max(int(m.group(1)) for m in rows)
        last_body = max(rows, key=lambda m: int(m.group(1))).group(2)
        dim = re.search(r'<dimension ref="A1:([A-Z]+)(\d+)"/>', xml)
        if not dim or int(dim.group(2)) != last or xml.count('</sheetData>') != 1:
            raise SystemExit('%s: 시트 범위가 예상과 다릅니다 (%s, 마지막 행 %d).' % (name, dim and dim.group(0), last))
        old_range = 'A1:%s%d' % (dim.group(1), last)
        built = ''
        for row in appends:
            cells = row['cells']
            key = str(cells[0]['value']).strip()
            if key in row_of:
                raise SystemExit('%s: ID %s 행이 이미 있습니다. content-diff.js를 다시 실행해 계획을 새로 만드세요.' % (name, key))
            row_of[key] = None
            last += 1
            for cell in cells:
                # A date needs the column's date style; take it from the row above.
                style = style_of(last_body, cell['col']) if cell['type'] == 'date' else None
                if cell['type'] == 'date' and not style:
                    raise SystemExit('%s %s열: 날짜 서식을 가져올 기존 행이 없습니다.' % (name, cell['col']))
                cell['_xml'] = cell_xml(cell['col'] + str(last), cell['type'], cell['value'], style)
            built += '<row r="%d">%s</row>' % (last, ''.join(cell['_xml'] for cell in cells))
            report.append('%s new row %d (%s)' % (name, last, key))
        new_range = 'A1:%s%d' % (dim.group(1), last)
        xml = xml.replace('</sheetData>', built + '</sheetData>')
        xml = xml.replace('<dimension ref="%s"/>' % old_range, '<dimension ref="%s"/>' % new_range)
        xml = xml.replace('sqref="%s"' % old_range, 'sqref="%s"' % new_range)
    return xml


def main():
    args = sys.argv[1:]
    if not args or '--workbook' not in args:
        raise SystemExit(__doc__)
    plan = json.load(io.open(args[0], encoding='utf-8'))
    path = args[args.index('--workbook') + 1]
    src = zipfile.ZipFile(path)
    strings, entries = shared_strings(src), sheet_entries(src)
    report, patched = [], {}
    for name in sorted(set(plan.get('set', {})) | set(plan.get('rows', {}))):
        sets, appends = plan.get('set', {}).get(name, []), plan.get('rows', {}).get(name, [])
        if not sets and not appends:
            continue
        if name not in entries:
            raise SystemExit('%s 시트를 찾지 못했습니다.' % name)
        patched[entries[name]] = patch_sheet(src.read(entries[name]).decode('utf-8'), name, sets, appends, strings, report).encode('utf-8')
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, 'w', zipfile.ZIP_DEFLATED) as dst:
        for info in src.infolist():
            dst.writestr(info, patched.get(info.filename, src.read(info.filename)), compress_type=zipfile.ZIP_DEFLATED)
    src.close()
    count = {}
    for line in report:
        key = line.split(' new row ')[0] + ' 새 행' if ' new row ' in line else line.split(' row ')[0] + ' 셀'
        count[key] = count.get(key, 0) + 1
    summary = ', '.join('%s %d' % item for item in sorted(count.items())) or '바꿀 것 없음'
    if '--dry' in args:
        print('  시트(미리 보기): ' + summary)
    else:
        if report:
            io.open(path, 'wb').write(buf.getvalue())
        print('  시트: ' + summary)


main()
