#!/usr/bin/env python3
"""Idea 9 cleanup (TruShine site). Deterministic: run from anywhere inside the repo with
    python3 tools/tw-ideas/apply_d.py
Rewrites tracked *.html files in place (UTF-8, LF preserved). Base: main @ 910e3cd.
Expected result: 822 files changed, 1240 insertions(+), 1556 deletions(-),
digest printed below must equal EXPECTED_DIGEST. See tools/tw-ideas/D_HANDOFF.md.
"""
import re,subprocess,json,collections,sys,os,hashlib
EXPECTED_DIGEST="a082c9d8e4f9c50784aa60ad4fc121919d6bb8f5a88eb073ca8c8820c529589f"
EXPECTED_FILES=822
root=subprocess.check_output(['git','rev-parse','--show-toplevel']).decode().strip()
os.chdir(root)
files=sorted(f for f in subprocess.check_output(['git','ls-files','-z','*.html']).decode().split('\0') if f and not f.startswith('tools/'))
CITY=r'([A-Z][A-Za-z\.\'\- ]+?)'
RULES=[
 ('zero-hero', re.compile(r'Service in 48–72h · <b>zero incidents across 7 states</b>'), 'Service in 48 to 72 hours.'),
 ('zero-trust', re.compile(r'<span class="trust-i">Multiple Events · Same Night · Zero Incidents</span>'), ''),
 ('zero-sentence', re.compile(r', the same process we run at major commercial venues, multiple events the same night with zero incidents\.'), ', the same documented process we use on every job.'),
 ('zero-stat1', re.compile(r'<div class="num">\$0</div><div class="lbl">TruShine client violations: 2026</div>'), '<div class="num">NFPA 96</div><div class="lbl">Compliant cleaning on every visit</div>'),
 ('zero-stat2', re.compile(r'<div class="num">\$0</div><div class="lbl">Client violations: 2026</div>'), '<div class="num">Photos</div><div class="lbl">Before and after, every visit</div>'),
 ('zero-stat3', re.compile(r'<div class="stat-num">\$0</div><div class="stat-lbl">Fire [Cc]ode [Vv]iolations</div>'), '<div class="stat-num">Photo</div><div class="stat-lbl">Report every visit</div>'),
 ('price-faq-hood', re.compile(r'Small hoods \(1-9 ft\): \$475\. Medium \(10-18 ft\): \$600\. Large \(19-28 ft\): \$850\. XL \(28\+ ft\): \$1,100\. Fans \$150 each\. All pricing includes full NFPA 96 compliant cleaning with digital documentation\. Installation and repair available at \$165/hr\.'),
    'Cost depends on hood length, the number of exhaust fans, and roof access. Every quote includes full NFPA 96 compliant cleaning with digital documentation, and installation and repair are quoted on site. The assessment is free.'),
 ('price-city-a', re.compile(r'Hood cleaning in '+CITY+r' ranges from \$475 to \$1,100 depending on hood size, number of fans, and system condition\. Additional story: \+\$125/floor\. Emergency service: 1\.5x standard rate\. Neglected systems: 1\.5x\. Free assessment included\.'),
    r'Hood cleaning cost in \1 depends on hood size, number of fans, roof access, and system condition. The assessment is free, and you get a written quote before any work starts.'),
 ('price-city-b', re.compile(r'Hood cleaning in '+CITY+r' ranges from \$475 for small hoods \(1-9 ft\) to \$1,100 for extra-large systems \(28\+ ft\)\. Medium hoods are \$600 and large hoods are \$850\. All pricing includes'),
    r'Hood cleaning cost in \1 depends on hood length, number of fans, and roof access. Every quote includes'),
 ('price-city-c', re.compile(r'Hood cleaning in '+CITY+r' ranges from \$475 to \$1,100 depending on hood size, number of fans, and system condition\.'),
    r'Hood cleaning cost in \1 depends on hood size, number of fans, and system condition.'),
 ('price-repair', re.compile(r' Repair at \$165/hr\.'), ''),
 ('price-fire', re.compile(r'Single-hood standard system: \$295\. Multi-hood or complex system: \$475\+\. Full agent recharge after discharge: market rate\. Emergency inspection available 24/7\.'),
    'Inspection cost depends on the system, the number of hoods and nozzles, and the brand. Inspections are performed by our licensed fire protection partner.'),
 ('price-deep', re.compile(r'Single-station deep clean: \$650\. Full kitchen \(under 1,500 sq ft\): \$1,200-\$1,800\. Large commercial kitchen or institutional facility: \$2,500-\$3,500\+\.'),
    'Cost depends on kitchen size, how many stations and rooms are in scope, and the condition of the equipment.'),
 ('price-range-sentence', re.compile(r' \$\d[\d,]*\+?(?:-|–)\$\d[\d,]*\+?\.(?=\s*(?:</p>|</div>|<|"|$))'), ''),
 # chat widget: pest, pressure, janitor
 ('chat-welcome', re.compile(r'var WELCOME="Hey! I\'m Shine \\u2728 TruShine offers 8 services\. TruShine commercial pest control is coming soon\.[^"]*?(\\n\\n\\u00bfHabla)'),
    r"var WELCOME="+'"'+r"Hey! I'm Shine \\u2728 Ask me about hood cleaning, grease trap service, kitchen deep cleaning, fire suppression through our licensed fire protection partner, or book a free kitchen assessment.\1"),
 ('chat-qa-pest', re.compile(r'\n\{l:"\\ud83d\\udc1b Pest control(?: \(Coming Soon\))?",m:"[^"]*"\},'), ''),
 ('chat-svc-pest', re.compile(r'"pest":"Pest Control \(Coming Soon\)",'), ''),
 ('chat-svc-pj', re.compile(r',"pressure":"Pressure Washing","janitor":"Janitorial"'), ''),
 ('chat-pest-guard', re.compile(r'\nif\(service==="Pest Control \(Coming Soon\)"\)\{leadSent=true;return;\}'), ''),
 # schema
 ('schema-rating', re.compile(r',\s*"aggregateRating"\s*:\s*\{[^{}]*\}'), ''),
 ('schema-pricerange-a', re.compile(r'"priceRange"\s*:\s*"\$+"\s*,\s*'), ''),
 ('schema-pricerange-b', re.compile(r',\s*"priceRange"\s*:\s*"\$+"'), ''),
]
def ld_blocks(s): return re.findall(r'<script type="application/ld\+json">(.*?)</script>',s,re.S)
stats=collections.Counter(); touched=[]; jsonbad=[]
for f in files:
    s=open(f,encoding='utf-8',newline='').read(); o=s
    before_valid=[]
    for b in ld_blocks(s):
        try: json.loads(b); before_valid.append(True)
        except Exception: before_valid.append(False)
    for name,rx,rep in RULES:
        s,n=rx.subn(rep,s)
        if n: stats[name]+=n
    if s!=o:
        for i,b in enumerate(ld_blocks(s)):
            try: json.loads(b)
            except Exception:
                if i<len(before_valid) and before_valid[i]: jsonbad.append(f)
        open(f,'w',encoding='utf-8',newline='').write(s); touched.append(f)
h=hashlib.sha256()
for f in sorted(touched):
    h.update(f.encode()+b'\0'+hashlib.sha256(open(f,'rb').read()).hexdigest().encode()+b'\n')
digest=h.hexdigest()
for k in sorted(stats): print(f'{k}: {stats[k]}')
print('touched',len(touched)); print('json broken',jsonbad); print('digest',digest)
ok=len(touched)==EXPECTED_FILES and digest==EXPECTED_DIGEST and not jsonbad
print('REPRODUCED OK' if ok else 'MISMATCH: compare with D_HANDOFF.md (was the base main @ 910e3cd? was it run twice?)')
sys.exit(0 if ok else 1)
