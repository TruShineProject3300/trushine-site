#!/usr/bin/env python3
"""One-pass claims, NAP, form lazy-load, draft retirement, and hub links.

Safe to re-run: replacements are phrase-based and draft deletion is guarded.
Does not edit the Duluth template pages or the seven hood pages on PR #87.
"""
from __future__ import annotations

import json
import os
import re
import shutil

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

DRAFT_DIRS = [
    "city-pages-seo-v2",
    "kitchen-compliance-2026-seo-pages",
    "sep1-city-pages",
    "week-aug25-31",
    "trushine-content",
    "full-week",
    "sep1-blog",
]

SKIP = {
    "hood-cleaning-duluth-ga.html",
    "es/limpieza-de-campanas-duluth-ga.html",
    "hood-cleaning-chamblee-ga.html",
    "hood-cleaning-dunwoody-ga.html",
    "hood-cleaning-johns-creek-ga.html",
    "hood-cleaning-norcross-ga.html",
    "hood-cleaning-peachtree-corners-ga.html",
    "hood-cleaning-sandy-springs-ga.html",
    "hood-cleaning-tucker-ga.html",
}

PHONE_PARTS = {
    "6787518871": ("678", "751", "8871"),
    "7049707290": ("704", "970", "7290"),
    "8435026442": ("843", "502", "6442"),
    "4234075077": ("423", "407", "5077"),
    "8046046971": ("804", "604", "6971"),
}
STATE_PHONE = {
    "ga": "6787518871",
    "al": "6787518871",
    "nc": "7049707290",
    "sc": "8435026442",
    "tn": "4234075077",
    "va": "8046046971",
}
STATE_ABBR = {"ga": "GA", "al": "AL", "nc": "NC", "sc": "SC", "tn": "TN", "va": "VA"}
SERVICE_AREA = {"tn", "al", "sc", "va"}
NORCROSS = "6500 McDonough Dr, Suite A-4, Norcross, GA 30093"
WINSTON = "1136 Louise Rd, Ste 115, Winston-Salem, NC 27107"

SERVICE_PREFIXES = [
    ("hood-cleaning", "Hood cleaning"),
    ("grease-trap", "Grease trap"),
    ("deep-cleaning", "Deep cleaning"),
    ("fire-suppression", "Fire suppression"),
    ("uco-management", "Used cooking oil"),
    ("drain-jetting", "Drain jetting"),
    ("janitorial", "Janitorial"),
    ("pest-control", "Pest control"),
]

# Draft URLs linked from live pages. 301 these. Everything else under the
# draft folders returns 410. Florida draft URLs already 301 in vercel.json.
DRAFT_301 = {
    "/week-aug25-31/blog/proof-before-we-leave": "/blog",
    "/trushine-content/blog/one-vendor-kitchen-compliance": "/services",
    "/sep1-blog/standard-every-market-2026": "/blog",
    "/full-week/blogs/blog2_field_report": "/blog",
    "/full-week/blogs/blog3_two_inspectors": "/blog",
    "/full-week/blogs/blog4_uco_esg": "/solutions/uco-management",
}

CONFIRMED_TOKENS = ("nashville", "knoxville", "huntsville", "charleston", "richmond")


def is_draft(rel: str) -> bool:
    return rel.startswith(tuple(d + "/" for d in DRAFT_DIRS))


def iter_html():
    for dirpath, dirnames, filenames in os.walk(ROOT):
        dirnames[:] = [d for d in dirnames if d not in (".git", "node_modules")]
        for name in filenames:
            if not name.endswith(".html"):
                continue
            full = os.path.join(dirpath, name)
            rel = os.path.relpath(full, ROOT)
            if is_draft(rel) or rel in SKIP:
                continue
            yield rel


def city_title(slug: str) -> str:
    return " ".join(part.capitalize() for part in slug.split("-"))


def build_city_state():
    city_state = {}
    pat = re.compile(
        r"^(?:hood-cleaning|grease-trap|deep-cleaning|fire-suppression|"
        r"uco-management|drain-jetting|janitorial|pest-control|pressure-washing)-"
        r"([a-z0-9-]+)-(ga|nc|sc|tn|va|al)\.html$"
    )
    for dirpath, dirnames, filenames in os.walk(ROOT):
        dirnames[:] = [d for d in dirnames if d != ".git"]
        for name in filenames:
            m = pat.match(name)
            if m:
                city_state[m.group(1)] = m.group(2)
    return city_state


def page_state(rel: str, city_state: dict):
    base = os.path.basename(rel)[:-5]
    m = re.search(r"-(ga|nc|sc|tn|va|al)$", base)
    if m and base not in ("kitchen-risk-check",):
        # service or blog file ending in a state code
        if re.search(r"-(ga|nc|sc|tn|va|al)$", base):
            # root city pages are just the city slug, which is also in city_state
            pass
    if base in city_state:
        return city_state[base]
    m = re.search(r"-(ga|nc|sc|tn|va|al)$", base)
    if m:
        return m.group(1)
    return None


def page_city(rel: str, city_state: dict):
    base = os.path.basename(rel)[:-5]
    if base in city_state:
        return city_title(base)
    m = re.match(
        r"(?:hood-cleaning|grease-trap|deep-cleaning|fire-suppression|"
        r"uco-management|drain-jetting|janitorial|pest-control|pressure-washing)-"
        r"([a-z0-9-]+)-(?:ga|nc|sc|tn|va|al)$",
        base,
    )
    if m:
        return city_title(m.group(1))
    return None


def phones_found(text: str):
    found = set()
    for digits, parts in PHONE_PARTS.items():
        a, b, c = parts
        if (
            digits in text
            or f"({a}) {b}-{c}" in text
            or f"{a}-{b}-{c}" in text
            or f"+1-{a}-{b}-{c}" in text
        ):
            found.add(digits)
    return found


def replace_phones(text: str, new_digits: str) -> str:
    new = PHONE_PARTS[new_digits]
    new_paren = f"({new[0]}) {new[1]}-{new[2]}"
    new_dash = f"{new[0]}-{new[1]}-{new[2]}"
    new_plus = f"+1-{new[0]}-{new[1]}-{new[2]}"
    for old, parts in PHONE_PARTS.items():
        if old == new_digits:
            continue
        a, b, c = parts
        text = text.replace(f"+1-{a}-{b}-{c}", new_plus)
        text = text.replace(f"({a}) {b}-{c}", new_paren)
        text = text.replace(f"({a}){b}-{c}", new_paren)
        text = text.replace(f"{a}-{b}-{c}", new_dash)
        text = text.replace(old, new_digits)
    return text


def display_phone(state: str) -> str:
    a, b, c = PHONE_PARTS[STATE_PHONE[state]]
    return f"({a}) {b}-{c}"


def rewrite_claims(text: str) -> str:
    pairs = [
        (
            "Response guaranteed the same business day. Emergency compliance support available 24/7.",
            "Request a free assessment. We'll call you back to schedule.",
        ),
        (
            "Your Kitchen Could Be Inspection-Ready Within 48 Hours.",
            "Schedule a Kitchen Assessment.",
        ),
        (
            "Most programs launch within 48 hours of contract signature. Emergency service available same-day. ",
            "Programs are scheduled after the assessment. ",
        ),
        (
            "Emergency service available same-day. ",
            "",
        ),
        (
            "We respond the same business day. Service typically within 48–72 hours.",
            "Request a free assessment. We'll call you back to schedule.",
        ),
        (
            "We respond the same business day. Service typically within 48-72 hours.",
            "Request a free assessment. We'll call you back to schedule.",
        ),
        (
            "We respond the same business day. Service in 48 to 72 hours.",
            "Request a free assessment. We'll call you back to schedule.",
        ),
        (
            "Takes 30 seconds. We respond the same business day. No obligation.",
            "Request a free assessment. We'll call you back to schedule.",
        ),
        (
            "Takes 30 seconds. We respond the same business day.",
            "Request a free assessment. We'll call you back to schedule.",
        ),
        (
            "Info captured. We respond the same business day.",
            "Info captured. We'll call you back to schedule.",
        ),
        (
            "We respond the same business day. Available 7 days",
            "We'll call you back to schedule.",
        ),
        (
            "We'll contact you the same business day.",
            "We'll call you back to schedule.",
        ),
        (
            "Free walkthrough · No obligation · same-business-day response · Night & weekend service",
            "Free walkthrough. No obligation. We'll call you back to schedule.",
        ),
        (
            "Free walkthrough · No obligation · same-business-day response",
            "Free walkthrough. No obligation. We'll call you back to schedule.",
        ),
        (
            "We Respond the Same Business Day",
            "We'll Call You Back to Schedule",
        ),
        (
            "Tell us how many locations and concepts. We respond the same business day.",
            "Tell us how many locations and concepts. We'll call you back to schedule.",
        ),
        (
            "Tell us how many locations. We respond the same business day.",
            "Tell us how many locations. We'll call you back to schedule.",
        ),
        (
            "A TruShine account executive responds the same business day. Confidential.",
            "A TruShine account executive will call you back to schedule. Confidential.",
        ),
        (
            "Covers every kitchen in your property. We respond the same business day.",
            "Covers every kitchen in your property. We'll call you back to schedule.",
        ),
        (
            "One Vendor. Total Kitchen Compliance.",
            "Total Kitchen Compliance.",
        ),
        (
            "Seven Services. One Vendor. Total Kitchen Protection",
            "Seven Services. Total Kitchen Protection",
        ),
        (
            "One vendor, one standard, one record. ",
            "",
        ),
        (
            "One Vendor. Every Kitchen. Total Compliance.",
            "Every Kitchen. Total Compliance.",
        ),
        (
            "All 7 services under one contract. One vendor. One invoice. One compliance dashboard. Total kitchen protection.",
            "All 7 services under one contract. One compliance record for the kitchen.",
        ),
        (
            "All 7 services under one contract. One vendor. One invoice. One compliance dashboard. The complete kitchen protection",
            "All 7 services under one contract. One compliance record for the kitchen. The complete kitchen protection",
        ),
        (
            "All 7 services under one contract. One vendor. One compliance dashboard. Total kitchen protection.",
            "All 7 services under one contract. One compliance record for the kitchen.",
        ),
        (
            "All 7 services. One contract. One invoice. Total protection.",
            "All 7 services. One contract. Total kitchen protection.",
        ),
        (
            "One Contract. One Invoice.",
            "One Compliance Program.",
        ),
        (
            "Vendor, One Invoice",
            "Service Record",
        ),
        (
            "One vendor. One invoice. One compliance dashboard.",
            "One compliance record.",
        ),
        (
            "One vendor. One invoice.",
            "",
        ),
        (
            "one vendor, one invoice, many locations",
            "many locations",
        ),
        (
            "one vendor, one invoice,",
            "",
        ),
        (
            "One vendor and one invoice.",
            "",
        ),
        (
            "one vendor, one invoice",
            "one compliance program",
        ),
        (
            "One invoice. One compliance dashboard.",
            "One compliance record.",
        ),
        (
            "One contract. One invoice. One compliance dashboard.",
            "One compliance record.",
        ),
        (
            "one contract, one invoice, one point of accountability",
            "one point of contact for the kitchen",
        ),
        (
            "one contract, one invoice, one compliance dashboard",
            "one compliance record for the group",
        ),
        (
            "One invoice for all locations.",
            "One account for all locations.",
        ),
        (
            "One invoice covers every location.",
            "Each location is on the same account.",
        ),
        (
            "centralized billing with one invoice",
            "centralized billing",
        ),
        (
            "one dashboard and one invoice",
            "one compliance record",
        ),
        (
            "One compliance dashboard. One invoice.",
            "One compliance record.",
        ),
        (
            '<span class="trust-item">One Invoice</span>',
            '<span class="trust-item">Service Record</span>',
        ),
        (
            '<span class="trust-item">Same-Day Emergency</span>',
            '<span class="trust-item">Scheduled Service</span>',
        ),
        (
            '<span class="trust-item">24/7 Emergency Response</span>',
            '<span class="trust-item">Scheduled Service</span>',
        ),
        (
            ", available 24/7 for emergencies!",
            ". We'll call you back to schedule.",
        ),
        (
            "24/7 Emergency Response",
            "Scheduled Service",
        ),
        (
            "24/7 emergency response",
            "scheduled service",
        ),
        (
            "<strong>24/7</strong> Emergency Response",
            "<strong>Scheduled</strong> Service",
        ),
        (
            "Emergency and scheduled service available.",
            "Scheduled service available.",
        ),
        (
            "Emergency and next-day service is available.",
            "Service is scheduled ahead of the visit.",
        ),
        (
            "Emergency and after-hours available for event scheduling.",
            "Visits can be scheduled around events.",
        ),
        (
            "We mobilize within hours, not days.",
            "Call us and we will schedule a visit.",
        ),
        (
            "we respond the same hour.",
            "call us and we will schedule a visit.",
        ),
        (
            "Emergency response is included in your compliance program, no separate emergency fees for contracted venues.",
            "Call us and we will schedule a visit.",
        ),
        (
            "Emergency service is included in your program, no separate fees.",
            "Call us and we will schedule a visit.",
        ),
        (
            "Emergency service included in your compliance program.",
            "Call us and we will schedule a visit.",
        ),
        (
            "Same day response on business days.",
            "We'll call you back to schedule.",
        ),
        (
            "Same-day service. No travel charges.",
            "Scheduled service from the Norcross shop.",
        ),
        (
            "Compliance documentation updated same day",
            "Compliance documentation with each visit",
        ),
        (
            "signed compliance certificate, same day.",
            "signed compliance certificate with the visit.",
        ),
        (
            "delivers documentation the same day as service",
            "delivers documentation with the service visit",
        ),
        (
            "file it the same day",
            "file it after the visit",
        ),
        (
            "File every service report at the kitchen the same day",
            "File every service report at the kitchen after the visit",
        ),
        (
            "common same-day stops",
            "common stops on the route",
        ),
        (
            "same-day stops",
            "stops on the route",
        ),
        (
            "UCO Management &amp; Fry360 Oil Filtration",
            "UCO Management",
        ),
        (
            "UCO Management & Fry360 Oil Filtration",
            "UCO Management",
        ),
        (
            "UCO Management &amp; Fry360",
            "UCO Management",
        ),
        (
            "UCO Management & Fry360",
            "UCO Management",
        ),
        (
            "♻️ UCO Management & Fry360",
            "UCO Management",
        ),
        (
            "Oil Filtration: Fry360°",
            "Oil Filtration",
        ),
        (
            "Oil Filtration: Fry360",
            "Oil Filtration",
        ),
        (
            "oil filtration (Fry360)",
            "oil filtration",
        ),
        (
            "Fry360 oil filtration extends oil life 60%, cutting costs across every fryer in your chain.",
            "Used cooking oil collection and filtration.",
        ),
        (
            "Fry360 oil filtration extends oil life 60%.",
            "Used cooking oil collection and filtration.",
        ),
        (
            "Fry360 filtration extends oil life 60%.",
            "Used cooking oil collection and filtration.",
        ),
        (
            "Fry360 oil filtration service extends oil life by 60%,",
            "Used cooking oil filtration",
        ),
        (
            "Fry360 oil filtration at the fryer.",
            "Used cooking oil filtration at the fryer.",
        ),
        (
            "with Fry360 oil filtration",
            "with used cooking oil filtration",
        ),
        (
            "Fry360 oil filtration",
            "oil filtration",
        ),
        (
            "Fry360 filtration",
            "oil filtration",
        ),
        (
            "Fry360°",
            "oil filtration",
        ),
        (
            "Used cooking oil and Fry360",
            "Used cooking oil",
        ),
        (
            "Aceite de cocina usado y Fry360",
            "Aceite de cocina usado",
        ),
        (
            "extending oil life by up to 50%",
            "for fryer oil",
        ),
        (
            "extends oil life up to 50%",
            "",
        ),
        (
            "extends oil life by up to 50%",
            "",
        ),
        (
            " · EPA Compliant",
            "",
        ),
        (
            "EPA Compliant · ",
            "",
        ),
        (
            "EPA Compliant",
            "",
        ),
        (
            "EPA compliant",
            "",
        ),
        (
            "EPA licensed",
            "",
        ),
        (
            "EPA Licensed",
            "",
        ),
        (
            "compliance sticker",
            "dated hood label",
        ),
        (
            "Compliance sticker",
            "Dated hood label",
        ),
        (
            "Ansul, Amerex, Badger, Pyrochem, Buckeye, and Captive Aire, ",
            "",
        ),
        (
            "Ansul, Amerex, Badger, Pyrochem, Buckeye, and Captive Aire",
            "",
        ),
        (
            "Ansul, Amerex, Badger, Pyrochem, Buckeye, Captive Aire.",
            "",
        ),
        (
            "Ansul, Amerex, Badger, Pyrochem, Buckeye, Captive Aire",
            "",
        ),
        (
            "overflows trigger $500–$5,000 fines",
            "overflows can lead to municipal fines",
        ),
        (
            "overflows trigger $500-$5,000 fines",
            "overflows can lead to municipal fines",
        ),
        (
            "Emergency? Call",
            "Call",
        ),
        (
            "Drain Jetting: Emergency &amp; scheduled",
            "Drain jetting: scheduled service",
        ),
        (
            "Drain Jetting: Emergency & scheduled",
            "Drain jetting: scheduled service",
        ),
        (
            "High-Pressure Hydro · Emergency & Scheduled",
            "High-Pressure Hydro · Scheduled Service",
        ),
        (
            "High-Pressure Hydro · Emergency &amp; Scheduled",
            "High-Pressure Hydro · Scheduled Service",
        ),
    ]
    for old, new in pairs:
        if old in text:
            text = text.replace(old, new)
    text = text.replace("Fry360", "oil filtration")
    text = text.replace("fry360", "oil filtration")
    text = re.sub(r"\boil filtration oil filtration\b", "oil filtration", text)
    text = re.sub(
        r"We respond the same business day",
        "We'll call you back to schedule",
        text,
    )
    text = re.sub(
        r"we respond the same business day",
        "we'll call you back to schedule",
        text,
    )
    text = re.sub(r"same-business-day", "scheduled", text, flags=re.I)
    text = re.sub(r"same business day", "after you ask", text, flags=re.I)
    text = re.sub(r"\b[Oo]ne vendor\b\.?\s*", "", text)
    def _invoice(match: re.Match) -> str:
        return "One account" if match.group(0)[0].isupper() else "one account"

    text = re.sub(r"\bone invoice\b", _invoice, text, flags=re.I)
    text = re.sub(r"\s*·\s*24/7\b", "", text)
    text = re.sub(r"\b24\s*/\s*7\b", "", text)
    text = re.sub(r"\b24-7\b", "", text)
    text = re.sub(r"inspection\.\s+through", "inspection through", text)
    text = text.replace(
        "We'll call you back to schedule. We'll call you back to schedule.",
        "We'll call you back to schedule.",
    )
    return text


def fix_confirmed_market(text: str, rel: str, state: str) -> str:
    base = os.path.basename(rel).lower()
    al_page = base.endswith("-al.html") or (state == "al")
    named = any(token in base for token in CONFIRMED_TOKENS)
    if not (al_page or named):
        return text
    if "do not currently serve" not in text.lower() and "outside our current service area" not in text.lower():
        return text
    phone = display_phone(state) if state in STATE_PHONE else display_phone("ga")
    text = re.sub(
        r"We do not currently serve this area\.\s*Call \([^)]+\) [\d-]+ with coverage questions\.",
        f"Request a free assessment. Call {phone}.",
        text,
    )
    text = re.sub(
        r"We do not currently serve [^.]{0,180}\.",
        "This market is in our service area.",
        text,
    )
    text = text.replace(
        "Online quotes for this market are turned off.",
        "Request a free assessment and we will call you back to schedule.",
    )
    text = text.replace(
        "Online quote requests for this market are turned off.",
        "Request a free assessment and we will call you back to schedule.",
    )
    text = text.replace("Outside our current service area", "Request a free assessment")
    text = re.sub(
        r"For coverage questions in Georgia or Alabama, call \([^)]+\) [\d-]+\.?",
        f"Call {phone} to schedule an assessment.",
        text,
    )
    text = re.sub(
        r"We serve commercial kitchens within about a 3-hour drive of our Norcross, GA and Winston-Salem, NC offices\.\s*",
        "",
        text,
    )
    text = re.sub(
        r"Call \([^)]+\) with coverage questions for Georgia or Alabama\.",
        f"Call {phone} to schedule an assessment.",
        text,
    )
    return text


def fix_addresses(text: str, state: str, city: str | None, flags: list) -> str:
    if state == "nc" and "6500 McDonough" in text:
        text = text.replace(NORCROSS, WINSTON)
        text = text.replace("6500 McDonough Dr, Suite A-4", "1136 Louise Rd, Ste 115")
        text = text.replace('"addressLocality":"Norcross"', '"addressLocality":"Winston-Salem"')
        text = text.replace('"addressLocality": "Norcross"', '"addressLocality": "Winston-Salem"')
        text = text.replace('"postalCode":"30093"', '"postalCode":"27107"')
        text = text.replace('"postalCode": "30093"', '"postalCode": "27107"')
        flags.append("nc-norcross-switched-to-winston-salem")
        return text
    if state not in SERVICE_AREA:
        return text
    original = text
    text = text.replace(" · " + NORCROSS, "")
    text = text.replace(NORCROSS, "")
    text = text.replace("6500 McDonough Dr, Suite A-4", "")
    if state in {"va", "tn", "al"}:
        text = text.replace(" · " + WINSTON, "")
        text = text.replace(WINSTON, "")
        text = re.sub(
            r'"streetAddress"\s*:\s*"1136 Louise Rd, Ste 115"\s*,?\s*',
            "",
            text,
        )
        text = re.sub(r'"postalCode"\s*:\s*"27107"\s*,?\s*', "", text)
    text = re.sub(
        r'"streetAddress"\s*:\s*"6500 McDonough Dr, Suite A-4"\s*,?\s*',
        "",
        text,
    )
    text = re.sub(r'"postalCode"\s*:\s*"30093"\s*,?\s*', "", text)
    if "McDonough" in original or '"addressLocality":"Norcross"' in original or '"addressLocality": "Norcross"' in original:
        locality = city or STATE_ABBR[state]
        text = text.replace('"addressLocality":"Norcross"', f'"addressLocality":"{locality}"')
        text = text.replace('"addressLocality": "Norcross"', f'"addressLocality": "{locality}"')
        text = text.replace('"addressRegion":"GA"', f'"addressRegion":"{STATE_ABBR[state]}"')
        text = text.replace('"addressRegion": "GA"', f'"addressRegion": "{STATE_ABBR[state]}"')
    text = text.replace("· ·", "·")
    text = re.sub(r"\s+·\s+·", " ·", text)
    return text


def standardize_schema_name(text: str) -> str:
    return re.sub(
        r'("name"\s*:\s*")TruShine Services:[^"]*"',
        r'\1TruShine Services"',
        text,
    )


def lazy_forms(text: str) -> str:
    if "api.leadconnectorhq.com/widget/form/" not in text:
        return text
    text = re.sub(
        r'(<iframe\b[^>]*?)\ssrc="(https://api\.leadconnectorhq\.com/widget/form/[^"]+)"',
        r'\1 data-ts-lazy-src="\2"',
        text,
        flags=re.I,
    )
    text = re.sub(
        r'\s*<script\s+src="https://link\.msgsndr\.com/js/form_embed\.js"\s*>\s*</script>',
        "",
        text,
        flags=re.I,
    )
    if "data-ts-lazy-src" in text and "lazy-lead-form.js" not in text:
        snippet = (
            '<noscript><p><a href="/assessment">Request an assessment</a></p></noscript>\n'
            '<script src="/js/lazy-lead-form.js" defer></script>\n'
        )
        text = text.replace("</body>", snippet + "</body>")
    return text


def fix_redirect_hrefs(text: str, redirect_map: dict) -> str:
    for src, dest in redirect_map.items():
        text = text.replace(f'href="{src}"', f'href="{dest}"')
        text = text.replace(f'href="{src}/"', f'href="{dest}"')
        text = text.replace(
            f'href="https://trushineservice.com{src}"',
            f'href="https://trushineservice.com{dest}"',
        )
        text = text.replace(
            f'href="https://trushineservice.com{src}/"',
            f'href="https://trushineservice.com{dest}"',
        )
    return text


def load_location_redirects():
    vercel = json.load(open(os.path.join(ROOT, "vercel.json"), encoding="utf-8"))
    mapping = {}
    for route in vercel.get("routes", []):
        src = route.get("src", "")
        loc = (route.get("headers") or {}).get("Location")
        if not loc:
            continue
        m = re.match(r"\^/locations/([a-z0-9-]+)/\?\(\?:\\\\\.html\)\?/\?\$", src)
        if not m:
            m = re.match(r"\^/locations/([a-z0-9-]+)", src)
        if m and "/?" not in m.group(1):
            mapping["/locations/" + m.group(1)] = loc
    for route in vercel.get("redirects", []):
        source = route.get("source", "")
        dest = route.get("destination")
        m = re.match(r"^/locations/([a-z0-9-]+)/?$", source)
        if m and dest:
            mapping["/locations/" + m.group(1)] = dest
    return mapping


def redirect_sources():
    vercel = json.load(open(os.path.join(ROOT, "vercel.json"), encoding="utf-8"))
    sources = set()
    for route in vercel.get("redirects", []):
        source = route.get("source") or ""
        if source:
            sources.add(source.rstrip("/"))
    for route in vercel.get("routes", []):
        loc = (route.get("headers") or {}).get("Location")
        src = route.get("src") or ""
        if not loc:
            continue
        m = re.match(r"\^/([a-z0-9\-/]+)", src)
        if m:
            sources.add("/" + m.group(1).rstrip("/"))
    return sources


def build_hub(redirected: set) -> str:
    by_state = {code: {prefix: [] for prefix, _ in SERVICE_PREFIXES} for code in ("ga", "nc", "sc", "tn", "va", "al")}
    labels = {
        "ga": "Georgia",
        "nc": "North Carolina",
        "sc": "South Carolina",
        "tn": "Tennessee",
        "va": "Virginia",
        "al": "Alabama",
    }
    pat = re.compile(
        r"^(" + "|".join(re.escape(p) for p, _ in SERVICE_PREFIXES) + r")-([a-z0-9-]+)-(ga|nc|sc|tn|va|al)\.html$"
    )
    for name in os.listdir(ROOT):
        m = pat.match(name)
        if not m:
            continue
        prefix, slug, state = m.group(1), m.group(2), m.group(3)
        url = "/" + name[:-5]
        if url in redirected:
            continue
        by_state[state][prefix].append((city_title(slug), url))
    chunks = ['<section class="group" id="service-cities">']
    chunks.append("<h2>Service pages by area</h2>")
    chunks.append(
        '<p class="count">City pages for each service. Open a city to see that service.</p>'
    )
    for code in ("ga", "nc", "sc", "tn", "va", "al"):
        chunks.append(f"<h2>Areas we serve in {labels[code]}</h2>")
        for prefix, label in SERVICE_PREFIXES:
            rows = sorted(by_state[code][prefix], key=lambda item: item[0])
            if not rows:
                continue
            links = " · ".join(f'<a href="{url}">{name}</a>' for name, url in rows)
            chunks.append(f"<h3>{label}</h3>")
            chunks.append(f'<p style="font-size:14px;line-height:1.7">{links}</p>')
    chunks.append("</section>")
    return "\n".join(chunks)


def remove_draft_links(text: str) -> str:
    text = re.sub(
        r'\n<a class="card" href="/(?:week-aug25-31|trushine-content|sep1-blog|full-week|sep1-city-pages|city-pages-seo-v2|kitchen-compliance-2026-seo-pages)[^"]*">.*?</a>',
        "",
        text,
        flags=re.S,
    )
    text = re.sub(
        r'\n\s*<a href="https://trushineservice\.com/(?:full-week|sep1-blog|week-aug25-31|trushine-content|sep1-city-pages|city-pages-seo-v2|kitchen-compliance-2026-seo-pages)/[^"]*" class="blog-link">.*?</a>',
        "",
        text,
        flags=re.S,
    )
    return text


def insert_vercel_routes():
    path = os.path.join(ROOT, "vercel.json")
    raw = open(path, encoding="utf-8").read()
    marker = '    {\n      "src": "^/(?!google309bb75b72291029\\\\.html$)(.*)\\\\.html/?$",'
    if marker not in raw:
        raise SystemExit("vercel.json catch-all marker not found")
    if "api/gone" in raw:
        return
    blocks = []
    for src, dest in DRAFT_301.items():
        blocks.append(
            "    {\n"
            f'      "src": "^{re.escape(src).replace(chr(92)+"-", "-")}(?:\\\\.html)?/?$",\n'
            '      "headers": {\n'
            f'        "Location": "{dest}"\n'
            "      },\n"
            '      "status": 301\n'
            "    }"
        )
    folder = "|".join(re.escape(d).replace("\\-", "-") for d in DRAFT_DIRS)
    blocks.append(
        "    {\n"
        f'      "src": "^/(?:{folder})(?:/.*)?$",\n'
        '      "dest": "/api/gone"\n'
        "    }"
    )
    raw = raw.replace(marker, ",\n".join(blocks) + ",\n" + marker, 1)
    # redirects array: insert 301s after the opening bracket
    redir_marker = '  "redirects": [\n'
    redir_blocks = []
    for src, dest in DRAFT_301.items():
        redir_blocks.append(
            "    {\n"
            f'      "source": "{src}",\n'
            f'      "destination": "{dest}",\n'
            '      "permanent": true\n'
            "    }"
        )
    raw = raw.replace(redir_marker, redir_marker + ",\n".join(redir_blocks) + ",\n", 1)
    open(path, "w", encoding="utf-8").write(raw)


def patch_kitchen_risk():
    path = os.path.join(ROOT, "js", "kitchen-risk-form.js")
    text = open(path, encoding="utf-8").read()
    if "IntersectionObserver" in text:
        return
    text = text.replace(
        """  mount.className = "kr-embed";
  mount.textContent = "";
  mount.appendChild(iframe);
  script = document.createElement("script");
  script.src = "https://link.msgsndr.com/js/form_embed.js";
  mount.appendChild(script);
})();
""",
        """  function mountForm() {
    mount.className = "kr-embed";
    mount.textContent = "";
    mount.appendChild(iframe);
    script = document.createElement("script");
    script.src = "https://link.msgsndr.com/js/form_embed.js";
    mount.appendChild(script);
  }
  if (!("IntersectionObserver" in window)) {
    mountForm();
    return;
  }
  var observer = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (!entry.isIntersecting) return;
      mountForm();
      observer.disconnect();
    });
  }, { rootMargin: "600px 0px" });
  observer.observe(mount);
})();
""",
    )
    open(path, "w", encoding="utf-8").write(text)


def patch_organization():
    index = os.path.join(ROOT, "index.html")
    text = open(index, encoding="utf-8").read()
    old = '"@type":"Organization","name":"TruShine Services","legalName":"TruShine Services, LLC","url":"https://trushineservice.com","telephone"'
    new = '"@type":"Organization","name":"TruShine Services","legalName":"TruShine Services, LLC","url":"https://trushineservice.com","logo":"https://trushineservice.com/images/logo.png","telephone"'
    if old in text:
        text = text.replace(old, new, 1)
        open(index, "w", encoding="utf-8").write(text)
    about = os.path.join(ROOT, "about.html")
    about_text = open(about, encoding="utf-8").read()
    if "facebook.com/TruShineServices" not in about_text:
        about_text = about_text.replace(
            '"telephone": "+16787518871",',
            '"telephone": "+1-678-751-8871",\n'
            '  "sameAs": [\n'
            '    "https://www.facebook.com/TruShineServices",\n'
            '    "https://www.instagram.com/trushineservices",\n'
            '    "https://www.linkedin.com/company/trushine-services"\n'
            "  ],",
            1,
        )
        open(about, "w", encoding="utf-8").write(about_text)


def main():
    os.chdir(ROOT)
    city_state = build_city_state()
    redirect_map = load_location_redirects()
    # only rewrite links that currently redirect
    redirect_map = {src: dest for src, dest in redirect_map.items() if dest and dest.rstrip("/") != src.rstrip("/")}
    redirected = redirect_sources()
    stats = {
        "claims": 0,
        "phones": 0,
        "phones_skipped_multi": [],
        "addresses": 0,
        "confirmed_markets": 0,
        "forms": 0,
        "redirect_links": 0,
        "schema_names": 0,
        "nc_address_flags": [],
    }
    for rel in list(iter_html()):
        path = os.path.join(ROOT, rel)
        original = open(path, encoding="utf-8", errors="replace").read()
        text = original
        state = page_state(rel, city_state)
        city = page_city(rel, city_state)
        claims = rewrite_claims(text)
        if claims != text:
            stats["claims"] += 1
        text = claims
        if state and "do not currently serve" in text.lower():
            updated = fix_confirmed_market(text, rel, state)
            if updated != text:
                stats["confirmed_markets"] += 1
            text = updated
        elif state:
            updated = fix_confirmed_market(text, rel, state)
            if updated != text:
                stats["confirmed_markets"] += 1
            text = updated
        flags = []
        addressed = fix_addresses(text, state, city, flags)
        if addressed != text:
            stats["addresses"] += 1
        text = addressed
        if flags:
            stats["nc_address_flags"].append(rel)
        named = standardize_schema_name(text)
        if named != text:
            stats["schema_names"] += 1
        text = named
        if state in STATE_PHONE:
            found = phones_found(text)
            correct = STATE_PHONE[state]
            others = found - {correct}
            if others and found != {correct}:
                if len(found) > 1:
                    stats["phones_skipped_multi"].append({"file": rel, "phones": sorted(found), "state": state})
                else:
                    text = replace_phones(text, correct)
                    stats["phones"] += 1
            elif others:
                text = replace_phones(text, correct)
                stats["phones"] += 1
        formed = lazy_forms(text)
        if formed != text:
            stats["forms"] += 1
        text = formed
        linked = fix_redirect_hrefs(text, redirect_map)
        if linked != text:
            stats["redirect_links"] += 1
        text = remove_draft_links(linked)
        # Virginia line on multi-state posters that still show the NC number
        text = text.replace(
            'tel:+17049707290">704-970-7290</a></div><div class="se">va@',
            'tel:+18046046971">804-604-6971</a></div><div class="se">va@',
        )
        text = text.replace(
            'tel:+17049707290">704-970-7290</a></div><div class="se">va@trushineservice.com',
            'tel:+18046046971">804-604-6971</a></div><div class="se">va@trushineservice.com',
        )
        if text != original:
            open(path, "w", encoding="utf-8").write(text)

    # hub on the locations index
    loc = os.path.join(ROOT, "locations", "index.html")
    loc_text = open(loc, encoding="utf-8").read()
    if 'id="service-cities"' not in loc_text:
        hub = build_hub(redirected)
        loc_text = loc_text.replace(
            '  <p class="note">Request a free assessment',
            "  " + hub + '\n  <p class="note">Request a free assessment',
            1,
        )
        loc_text = re.sub(
            r'<section class="group"><h2>Florida</h2><p class="count">3 pages</p><div class="grid">\s*</div></section>\n',
            "",
            loc_text,
        )
        open(loc, "w", encoding="utf-8").write(loc_text)

    patch_kitchen_risk()
    patch_organization()
    insert_vercel_routes()

    removed = []
    for folder in DRAFT_DIRS:
        path = os.path.join(ROOT, folder)
        if os.path.isdir(path):
            count = sum(len(files) for _, _, files in os.walk(path))
            shutil.rmtree(path)
            removed.append({"folder": folder, "files": count})

    report = {
        "stats": stats,
        "drafts_removed": removed,
        "draft_301": DRAFT_301,
        "redirect_hrefs": redirect_map,
    }
    out = os.path.join(ROOT, "scripts", "cleanup-report.json")
    json.dump(report, open(out, "w", encoding="utf-8"), indent=2)
    print(json.dumps({"stats": stats, "drafts_removed": removed}, indent=2))


if __name__ == "__main__":
    main()
