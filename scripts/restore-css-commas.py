#!/usr/bin/env python3
# Restore CSS selector/value commas stripped by commit 3b63138c (PR #64).
# For every file that commit touched, any current line that is byte-identical
# to a pre-#64 line with only its commas removed is replaced by the pre-#64 line.
import subprocess
C='3b63138c'
if subprocess.run(['git','cat-file','-e',C+'^'],capture_output=True).returncode:
    raise SystemExit('commit '+C+' or its parent missing; run git fetch --unshallow first')
files=subprocess.run(['git','show','--name-only','--format=',C],capture_output=True,text=True).stdout.split()
tot=0;nf=0
for f in files:
    if not f.endswith(('.html','.css','.js')): continue
    r=subprocess.run(['git','show',f'{C}^:{f}'],capture_output=True,text=True)
    if r.returncode: continue  # file did not exist before #64
    P=r.stdout.splitlines()
    try: raw=open(f,encoding='utf-8',newline='').read()
    except FileNotFoundError: continue
    Pset=set(P); m={}
    for l in P:
        if ',' in l: m.setdefault(l.replace(',',''),l)
    lines=raw.split('\n'); n=0
    for i,l in enumerate(lines):
        cr = l.endswith('\r'); core = l[:-1] if cr else l
        if core in Pset or core not in m or m[core]==core: continue
        lines[i]=m[core]+('\r' if cr else ''); n+=1
    if n:
        open(f,'w',encoding='utf-8',newline='').write('\n'.join(lines)); tot+=n; nf+=1
print(nf,'files',tot,'lines')
