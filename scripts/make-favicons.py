#!/usr/bin/env python3
"""Build favicon / app icons from the TruShine building mark in images/og-image.png.

Crops the mark (above the wordmark), pads it to a square on the logo's navy
background and writes: favicon.ico (16/32/48), favicon-48x48.png,
apple-touch-icon.png (180), icon-192.png, icon-512.png at the site root, plus
refreshed copies of the legacy /images/ favicon files and images/logo.png
(referenced by the homepage JSON-LD but missing). Requires Pillow.
"""
import base64, io
from PIL import Image

im = Image.open('images/og-image.png').convert('RGB')
bg = im.getpixel((5, 5))
W, H = im.size
# bounding box of the mark: non-background pixels in the band above the wordmark
xs, ys = [], []
for y in range(0, 370):
    for x in range(W):
        if sum(abs(a - b) for a, b in zip(im.getpixel((x, y)), bg)) > 60:
            xs.append(x); ys.append(y)
x0, x1, y0, y1 = min(xs), max(xs), min(ys), max(ys)
cx, cy = (x0 + x1) // 2, (y0 + y1) // 2
s = int(max(x1 - x0, y1 - y0) * 1.12)
sq = im.crop((cx - s // 2, cy - s // 2, cx - s // 2 + s, cy - s // 2 + s))

def R(n):
    return sq.resize((n, n), Image.LANCZOS)

R(512).save('icon-512.png', optimize=True)
R(192).save('icon-192.png', optimize=True)
R(180).save('apple-touch-icon.png', optimize=True)
R(48).save('favicon-48x48.png', optimize=True)
R(48).save('favicon.ico', sizes=[(16, 16), (32, 32), (48, 48)])
R(180).save('images/apple-touch-icon.png', optimize=True)
R(32).save('images/favicon-32.png', optimize=True)
R(16).save('images/favicon-16.png', optimize=True)
R(48).save('images/favicon.ico', sizes=[(16, 16), (32, 32), (48, 48)])
R(512).save('images/logo.png', optimize=True)
b = io.BytesIO(); R(128).save(b, 'PNG', optimize=True)
open('images/favicon.svg', 'w').write(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" role="img" aria-label="TruShine">'
    '<image width="128" height="128" href="data:image/png;base64,%s"/></svg>\n' % base64.b64encode(b.getvalue()).decode())
print('icons written, mark bbox', (x0, y0, x1, y1), 'crop', s)
