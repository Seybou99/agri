import re, json, sys
rows=[]; region=cercle=commune=None; odd=[]; communes=[]; pending=None
start=False
tail=re.compile(r'^(?P<head>.*?\S)\s+(?P<rm>\d{1,4},\d|-|\d{2,3})\s+(?P<n>\d{1,5})(?:\s+(?P<ur>[UR]))?\s*$')
for line in open(sys.argv[1], encoding='utf-8'):
    line=line.rstrip('\n').replace('\x0c','')
    s=line.strip()
    m=re.match(r'^(REGION|DISTRICT) DE (.+?)(\s{2,}.*)?$', s)
    if m and '....' not in s:
        if s.startswith('REGION DE KAYES'): start=True
        if start: region=m.group(2).strip(); cercle=commune=None
        continue
    if not start or not s or re.match(r'^(Population|UNITES|Masculin|REGIONS|NOMBRE|RM \(|\d+$)', s): continue
    m=tail.match(line)
    if not m:
        if commune and not re.search(r'\d{2,}', s) and len(s)<40: pending=s
        odd.append(s); continue
    # nom coupé : la ligne de chiffres suit le nom seul
    if pending and re.match(r'^[\d ]+$', re.split(r'\s{2,}', m['head'].strip())[0]):
        rows.append({'name':pending,'r':region,'c':cercle,'m':commune}); communes[-1]['found']+=1; pending=None; continue
    pending=None
    name=re.split(r'\s{2,}(?=\d)', m['head'].strip())[0]
    name=re.sub(r'\s+\d{1,3}(?: \d{3})+$','',name).strip()
    if name.startswith(('REGION','DISTRICT','ENSEMBLE')): continue
    if name.startswith('CERC.'):
        cercle=name[5:].strip(); commune=None
    elif re.match(r'^(COM\.|ARRONDISSEMENT)', name):
        commune=re.sub(r'^COM\.\s*','',name).strip()
        if name.startswith('ARRONDISSEMENT'): cercle='BAMAKO'
        communes.append({'r':region,'c':cercle,'m':commune,'n':int(m['n']),'found':0})
    else:
        if not commune: odd.append('sans commune: '+s); continue
        rows.append({'name':name,'r':region,'c':cercle,'m':commune}); communes[-1]['found']+=1
bad=[c for c in communes if c['n']!=c['found']]
print('localités',len(rows),'| communes',len(communes),'| régions',len({r['r'] for r in rows}))
print('communes dont le compte ne correspond pas:',len(bad), 'total annoncé', sum(c['n'] for c in communes))
for c in bad[:8]: print('  ',c)
print('lignes non comprises:',len(odd)); print('\n'.join('   '+o[:110] for o in odd[:20]))
json.dump(rows, open(sys.argv[2],'w'), ensure_ascii=False)
