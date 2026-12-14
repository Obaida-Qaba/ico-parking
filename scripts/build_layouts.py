"""Render independent offline code indexes from labelled points, without PDF artwork."""
import json
from html import escape
from pathlib import Path

PUBLIC = Path(__file__).resolve().parents[1] / 'public'

def write_layout(m):
    # Keep every source point, including repeated labels. Rectangles are name
    # badges only. Their size is determined by typography and available space.
    w, h = m['width'], m['height']
    marks = list(dict.fromkeys((p.get('printedRange', p['code']), q['x'], q['y'])
                               for p in m['parkings'] for q in p['points']))
    lines = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}">',
             f'<title>{escape(m["name"])} · parking code index · schematic only</title>',
             '<rect width="100%" height="100%" fill="#edf3ee"/>',
             '<g font-family="Arial,sans-serif" text-anchor="middle" font-weight="bold" fill="#103934">']
    max_size = min(24, (w*h/len(marks))**.5 * .17)
    def ratio(c):
        return .72 * len(c) + .8
    for i, (code, x, y) in enumerate(marks):
        # Each pair has at least one separating axis. Account for both widths.
        space = min(max(2*abs(x-px)/(ratio(code)+ratio(other)),abs(y-py)/1.55)
                    for j,(other,px,py) in enumerate(marks) if j != i)
        size = min(max_size, space*.92, 1.95*min(x,w-x)/ratio(code), 1.25*min(y,h-y))
        if size <= 0:
            raise ValueError(f'Coincident or out-of-bounds index code {code}')
        bw, bh = ratio(code)*size, size*1.55
        bg = '#fafdfb' if ord(code[0])%2 else '#d5e8df'
        lines.append(f'<g transform="translate({x} {y})"><rect x="{-bw/2:.2f}" y="{-bh/2:.2f}" width="{bw:.2f}" height="{bh:.2f}" rx="{size*.3:.2f}" fill="{bg}" stroke="#88ac9f" stroke-width="{size*.048:.2f}"/><text y="{size*.34:.2f}" font-size="{size:.2f}">{escape(code)}</text></g>')
    lines.append('</g></svg>')
    (PUBLIC / m['image']).write_text('\n'.join(lines)+'\n', encoding='utf-8')

if __name__ == '__main__':
    for area in json.loads((PUBLIC/'data.json').read_text(encoding='utf-8'))['maps']:
        write_layout(area)
