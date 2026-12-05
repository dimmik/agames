#!/usr/bin/env python3
"""Иконки набора и игр: пишет SVG и рендерит PNG через headless Chrome.

Запуск из корня репозитория:  python3 tools/make_icons.py
"""
import math, os, subprocess, tempfile, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
CHROME = os.environ.get('CHROME', 'google-chrome')
ORDER = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14,
         31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26]
REDS = {1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36}

DEFS = '''<defs>
 <radialGradient id="bg" cx="50%" cy="30%" r="80%"><stop offset="0" stop-color="#2a8a5a"/><stop offset=".55" stop-color="#0f4a2f"/><stop offset="1" stop-color="#052015"/></radialGradient>
 <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff1c2"/><stop offset=".35" stop-color="#d6a246"/><stop offset=".65" stop-color="#f7dc95"/><stop offset="1" stop-color="#7a5518"/></linearGradient>
 <linearGradient id="wood" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#b56a32"/><stop offset=".5" stop-color="#6a3212"/><stop offset="1" stop-color="#2c1104"/></linearGradient>
 <radialGradient id="cone" cx="45%" cy="40%" r="60%"><stop offset="0" stop-color="#d08844"/><stop offset="1" stop-color="#4a200a"/></radialGradient>
 <radialGradient id="ball" cx="35%" cy="30%" r="70%"><stop offset="0" stop-color="#fff"/><stop offset=".5" stop-color="#e8e6e0"/><stop offset="1" stop-color="#8c8a85"/></radialGradient>
 <radialGradient id="gloss" cx="30%" cy="22%" r="70%"><stop offset="0" stop-color="#fff" stop-opacity=".28"/><stop offset=".6" stop-color="#fff" stop-opacity="0"/></radialGradient>
 <radialGradient id="chip" cx="40%" cy="32%" r="75%"><stop offset="0" stop-color="#ff5a68"/><stop offset=".6" stop-color="#c4162a"/><stop offset="1" stop-color="#6d0712"/></radialGradient>
 <filter id="sh" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="14" stdDeviation="14" flood-opacity=".6"/></filter>
</defs>'''


def frame(inner, maskable):
    bg = ('<rect width="512" height="512" fill="url(#bg)"/>' if maskable
          else '<rect width="512" height="512" rx="112" fill="url(#bg)"/>'
               '<rect x="6" y="6" width="500" height="500" rx="107" fill="none" stroke="url(#gold)" stroke-width="5" opacity=".7"/>')
    scale = 0.78 if maskable else 1.0
    off = 256 * (1 - scale)
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">{DEFS}{bg}'
            f'<g transform="translate({off} {off}) scale({scale})">{inner}</g></svg>')


def wheel():
    cx = cy = 256
    out = [f'<g filter="url(#sh)"><circle cx="{cx}" cy="{cy}" r="212" fill="url(#wood)"/></g>',
           f'<circle cx="{cx}" cy="{cy}" r="200" fill="none" stroke="url(#gold)" stroke-width="6"/>',
           f'<circle cx="{cx}" cy="{cy}" r="186" fill="#1d0f07"/>']
    seg = 2 * math.pi / 37
    for i, n in enumerate(ORDER):
        a0 = i * seg - math.pi / 2 - seg / 2
        a1 = a0 + seg
        col = '#0f8a45' if n == 0 else ('#c4162a' if n in REDS else '#1b1b1f')
        r0, r1 = 110, 182
        p = (f'M{cx + r1 * math.cos(a0):.2f},{cy + r1 * math.sin(a0):.2f} '
             f'A{r1},{r1} 0 0 1 {cx + r1 * math.cos(a1):.2f},{cy + r1 * math.sin(a1):.2f} '
             f'L{cx + r0 * math.cos(a1):.2f},{cy + r0 * math.sin(a1):.2f} '
             f'A{r0},{r0} 0 0 0 {cx + r0 * math.cos(a0):.2f},{cy + r0 * math.sin(a0):.2f}Z')
        out.append(f'<path d="{p}" fill="{col}" stroke="#e9e4d6" stroke-width="1.6"/>')
    out += [f'<circle cx="{cx}" cy="{cy}" r="146" fill="none" stroke="#e9e4d6" stroke-width="3" opacity=".8"/>',
            f'<circle cx="{cx}" cy="{cy}" r="110" fill="url(#cone)" stroke="url(#gold)" stroke-width="5"/>']
    for j in range(4):
        a = j * math.pi / 2 + math.pi / 4
        x, y = cx + 62 * math.cos(a), cy + 62 * math.sin(a)
        out.append(f'<line x1="{cx}" y1="{cy}" x2="{x:.1f}" y2="{y:.1f}" stroke="url(#gold)" stroke-width="11" stroke-linecap="round"/>')
        out.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="13" fill="url(#gold)"/>')
    out += [f'<circle cx="{cx}" cy="{cy}" r="24" fill="url(#gold)"/>',
            f'<circle cx="{cx + 118}" cy="{cy - 98}" r="17" fill="url(#ball)"/>',
            f'<circle cx="{cx}" cy="{cy}" r="212" fill="url(#gloss)"/>']
    return ''.join(out)


def chips():
    out = []
    for k, (dx, dy) in enumerate([(-40, 60), (40, 40), (0, -10)]):
        x, y = 256 + dx, 256 + dy
        for layer in range(4 if k < 2 else 6):
            yy = y - layer * 14
            out.append(f'<ellipse cx="{x}" cy="{yy + 10}" rx="128" ry="54" fill="#5a0610"/>')
            out.append(f'<ellipse cx="{x}" cy="{yy}" rx="128" ry="54" fill="url(#chip)" stroke="#fff" stroke-width="7" stroke-dasharray="26 34"/>')
        top = y - (3 if k < 2 else 5) * 14
        out.append(f'<ellipse cx="{x}" cy="{top}" rx="78" ry="32" fill="none" stroke="#fff3c4" stroke-width="4" opacity=".7"/>')
    out.append('<text x="256" y="214" text-anchor="middle" font-family="Georgia, serif" font-weight="700" '
               'font-size="64" fill="#fff3c4" stroke="#6d0712" stroke-width="2">A</text>')
    return f'<g filter="url(#sh)">{"".join(out)}</g>'


def render(svg_text, png, size):
    with tempfile.TemporaryDirectory() as d:
        html = pathlib.Path(d, 'i.html')
        html.write_text(f'<html><body style="margin:0;background:transparent">'
                        f'<div style="width:{size}px;height:{size}px">{svg_text.replace("width=\"512\" height=\"512\"", f"width=\"{size}\" height=\"{size}\"")}</div></body></html>')
        subprocess.run([CHROME, '--headless=new', '--disable-gpu', '--hide-scrollbars', f'--user-data-dir={d}/p',
                        '--default-background-color=00000000', f'--window-size={size},{size}',
                        f'--screenshot={png}', html.as_uri()], check=True, capture_output=True)


def make(folder, inner):
    folder.mkdir(parents=True, exist_ok=True)
    plain, mask = frame(inner, False), frame(inner, True)
    (folder / 'icon.svg').write_text(plain)
    for size in (180, 192, 512):
        render(plain if size != 180 else mask, folder / f'icon-{size}.png', size)
    render(mask, folder / 'icon-maskable-512.png', 512)
    print('ok', folder.relative_to(ROOT))


if __name__ == '__main__':
    make(ROOT / 'roulette' / 'icons', wheel())
    make(ROOT / 'icons', chips())
