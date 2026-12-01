#!/usr/bin/env python3
"""Normalize favicon / app icon tags in every page <head>.

Removes existing rel=icon, shortcut icon, apple-touch-icon and manifest links,
then inserts one standard block with root paths. Safe to re-run.
"""
import re, subprocess

BLOCK = ('<link rel="icon" href="/favicon.ico" sizes="48x48">\n'
         '<link rel="icon" type="image/png" sizes="48x48" href="/favicon-48x48.png">\n'
         '<link rel="icon" type="image/png" sizes="192x192" href="/icon-192.png">\n'
         '<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">\n'
         '<link rel="manifest" href="/site.webmanifest">\n')
ICON_RE = re.compile(r'[ \t]*<link\b[^>]*\brel=["\']?(?:shortcut icon|icon|apple-touch-icon|manifest)["\']?[^>]*>[ \t]*\r?\n?', re.I)
HEAD_RE = re.compile(r'<head\b[^>]*>', re.I)
ANCHOR_RE = re.compile(r'<meta[^>]+name=["\']viewport["\'][^>]*>[ \t]*\r?\n?|<meta[^>]+charset[^>]*>[ \t]*\r?\n?', re.I)

files = subprocess.run(['git', 'ls-files', '*.html'], capture_output=True, text=True).stdout.split()
changed = 0
for f in files:
    s = open(f, encoding='utf-8', newline='').read()
    h = HEAD_RE.search(s)
    if not h:
        continue
    end = s.lower().find('</head>', h.end())
    if end < 0:
        continue
    head = s[h.end():end]
    m = ICON_RE.search(head)
    if m:
        pos = m.start()
        head2 = ICON_RE.sub('', head)
        # keep position of the first removed tag
        new_head = head2[:pos] + BLOCK + head2[pos:]
    else:
        a = ANCHOR_RE.search(head)
        pos = a.end() if a else 0
        pre = head[:pos]
        if pre and not pre.endswith('\n'):
            pre += '\n'
        elif not pre:
            pre = '\n'
        new_head = pre + BLOCK + head[pos:]
    if new_head != head:
        s = s[:h.end()] + new_head + s[end:]
        open(f, 'w', encoding='utf-8', newline='').write(s)
        changed += 1
print(changed, 'files updated')
