#!/usr/bin/env python3
"""Sitewide performance, Kitchen Risk Check links, and Shine chat contract."""
from __future__ import annotations

import os
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

GTM_RE = re.compile(
    r"<script>\(function\(w,d,s,l,i\)\{w\[l\]=w\[l\]\|\|\[\];w\[l\]\.push\(\{'gtm\.start':"
    r"new Date\(\)\.getTime\(\),event:'gtm\.js'\}\);var f=d\.getElementsByTagName\(s\)\[0\],"
    r"j=d\.createElement\(s\),dl=l!='dataLayer'\?'&l='\+l:'';j\.async=true;j\.src="
    r"'https://www\.googletagmanager\.com/gtm\.js\?id='\+i\+dl;f\.parentNode\.insertBefore\(j,f\);"
    r"\}\)\(window,document,'script','dataLayer','GTM-NQMGW4B'\);</script>"
)
GTM_REPL = '<script src="/js/ts-defer.js" defer></script>'

FONT_LINK_RE = re.compile(
    r"<link[^>]+href=\"https://fonts\.googleapis\.com/css2\?[^\"]+\"[^>]*>",
    re.I,
)
FONT_PRECONNECT_RE = re.compile(
    r"<link[^>]+href=\"https://fonts\.(?:googleapis|gstatic)\.com\"[^>]*>",
    re.I,
)
FONT_IMPORT_RE = re.compile(
    r"@import url\('https://fonts\.googleapis\.com/css2\?[^']+'\);"
)

CHAT_RE = re.compile(
    r"<script src=\"https://beta\.leadconnectorhq\.com/loader\.js\"([^>]*)></script>"
)
TRACK_RE = re.compile(
    r"<script src=\"https://link\.msgsndr\.com/js/external-tracking\.js\"([^>]*)></script>"
)

SHINE_VARS = 'var isOpen=false,loading=false,leadSent=false,showQA=true;'
SHINE_VARS_NEW = 'var isOpen=false,loading=false,leadSent=false,showQA=true,shConv="";'
SHINE_INPUT = 'id="sh-input" placeholder='
SHINE_INPUT_NEW = 'id="sh-input" maxlength="1000" placeholder='
SHINE_BODY = "body:JSON.stringify({messages:msgs.map(function(m){return{role:m.role,content:m.content};})})"
SHINE_BODY_NEW = 'body:JSON.stringify({message:text.trim(),conversation:shConv})'
SHINE_REPLY = (
    'var reply=(data.content||[]).filter(function(b){return b.type==="text";})'
    '.map(function(b){return b.text;}).join("\\n")||"Connection issue. Call us at (678) 751-8871!";'
)
SHINE_REPLY_NEW = (
    'if(data.conversation)shConv=data.conversation;else if(data.error)shConv="";'
    'var reply=data.reply||"Connection issue. Call us at (678) 751-8871!";'
)
SHINE_CATCH = (
    'msgs.push({role:"assistant",content:"Connection issue. Call us at (678) 751-8871. We\\\'ll call you back to schedule."});'
)
SHINE_CATCH_NEW = (
    'shConv="";msgs.push({role:"assistant",content:"Connection issue. Call us at (678) 751-8871. We\\\'ll call you back to schedule."});'
)


def chat_repl(match: re.Match) -> str:
    attrs = match.group(1)
    widget = re.search(r'data-widget-id="([^"]+)"', attrs)
    resources = re.search(r'data-resources-url="([^"]+)"', attrs)
    bits = ['<script data-ts-defer-chat="1"']
    if resources:
        bits.append(f'data-resources-url="{resources.group(1)}"')
    if widget:
        bits.append(f'data-widget-id="{widget.group(1)}"')
    return " ".join(bits) + "></script>"


def track_repl(match: re.Match) -> str:
    attrs = match.group(1)
    tracking = re.search(r'data-tracking-id="([^"]+)"', attrs)
    bits = ['<script data-ts-defer-tracking="1"']
    if tracking:
        bits.append(f'data-tracking-id="{tracking.group(1)}"')
    return " ".join(bits) + "></script>"


def add_krc_links(text: str, path: Path) -> str:
    if "kitchen-risk-check" in path.name:
        return text
    es = "/es/" in str(path).replace("\\", "/") or path.name.startswith("es/")
    href = "/es/kitchen-risk-check" if es or 'lang="es"' in text[:200] else "/kitchen-risk-check"
    label = "Revisión de cocina" if href.startswith("/es/") else "Kitchen Risk Check"
    link = f'<a href="{href}">{label}</a>'

    if href not in text:
        if 'class="nav-links"' in text and link not in text:
            text = text.replace(
                '<a href="#bottom-form">Contact</a>',
                f'{link}<a href="#bottom-form">Contact</a>',
                1,
            )
            if href not in text:
                text = text.replace(
                    '<div class="nav-links">',
                    f'<div class="nav-links">{link}',
                    1,
                )
        if href not in text and 'class="nv-l"' in text:
            text = text.replace(
                '<a href="#bottom-form">Contact</a>',
                f'{link}<a href="#bottom-form">Contact</a>',
                1,
            )
        if href not in text and 'class="nav-r"' in text:
            text = text.replace(
                '<div class="nav-r">',
                f'<div class="nav-r">{link}',
                1,
            )
        if href not in text and "<footer" in text:
            text = text.replace("</footer>", f'<div class="ts-krc-foot">{link}</div></footer>', 1)
        if href not in text and 'class="foot"' in text:
            text = text.replace("</footer>", f'<div>{link}</div></footer>', 1)
    return text


def transform(path: Path) -> bool:
    original = path.read_text(encoding="utf-8")
    text = original
    text = GTM_RE.sub(GTM_REPL, text)
    if "fonts.googleapis.com" in text:
        text = FONT_PRECONNECT_RE.sub("", text)
        if "/css/fonts.css" not in text:
            text = FONT_LINK_RE.sub(
                '<link rel="preload" href="/fonts/DMSans-400.woff2" as="font" type="font/woff2" crossorigin>'
                '<link rel="stylesheet" href="/css/fonts.css">',
                text,
                count=1,
            )
            text = FONT_LINK_RE.sub("", text)
        else:
            text = FONT_LINK_RE.sub("", text)
        text = FONT_IMPORT_RE.sub('@import url("/css/fonts.css");', text)
    text = CHAT_RE.sub(chat_repl, text)
    text = TRACK_RE.sub(track_repl, text)
    if SHINE_BODY in text:
        text = text.replace(SHINE_VARS, SHINE_VARS_NEW)
        text = text.replace(SHINE_INPUT, SHINE_INPUT_NEW)
        text = text.replace(SHINE_BODY, SHINE_BODY_NEW)
        text = text.replace(SHINE_REPLY, SHINE_REPLY_NEW)
        text = text.replace(SHINE_CATCH, SHINE_CATCH_NEW)
    text = add_krc_links(text, path)
    if 'src="/images/hero-team.jpg"' in text:
        text = text.replace('src="/images/hero-team.jpg"', 'src="/images/hero-team.webp"')
    if 'src="/images/hood-clean-after.jpg"' in text:
        text = text.replace('src="/images/hood-clean-after.jpg"', 'src="/images/hood-clean-after.webp"')
    if text != original:
        path.write_text(text, encoding="utf-8")
        return True
    return False


def main() -> None:
    changed = 0
    scanned = 0
    for dirpath, dirnames, filenames in os.walk(ROOT):
        dirnames[:] = [d for d in dirnames if d not in {".git", "node_modules"}]
        for name in filenames:
            if not name.endswith(".html"):
                continue
            scanned += 1
            if transform(Path(dirpath) / name):
                changed += 1
    print(f"scanned {scanned} html files, updated {changed}")


if __name__ == "__main__":
    main()
