import json, re, unicodedata, math, sys, collections
reg=json.load(open(sys.argv[1])); gn=sys.argv[2]; osm=json.load(open(sys.argv[3]))

def norm(s):
    s=unicodedata.normalize('NFD',s); s=''.join(c for c in s if not unicodedata.combining(c)).upper()
    return re.sub(r'[^A-Z0-9 ]+',' ',s).strip()
def key(s): return norm(s).replace(' ','')
def base(s): return re.sub(r'( (\d+|I{1,3}|IV|V|VI))+$','',norm(s)).replace(' ','')
def phon(s):
    k=base(s)
    for a,b in (('OU','U'),('W','U'),('DJ','J'),('DY','J'),('GH','G'),('KH','K'),('TH','T'),('PH','F'),('Y','I'),('Q','K'),('C','K')): k=k.replace(a,b)
    return re.sub(r'(.)\1+',r'\1',k)

places=[]
for line in open(gn,encoding='utf-8'):
    f=line.split('\t')
    if f[6]!='P': continue
    places.append((float(f[4]),float(f[5]),[f[1],f[2]]+[a for a in f[3].split(',') if a and a.isascii()]))
n_gn=len(places)
for e in osm['elements']:
    t=e.get('tags',{})
    names=[v for k,v in t.items() if k in ('name','name:fr','alt_name','old_name','official_name','loc_name')]
    places.append((e['lat'],e['lon'],[x for n in names for x in n.split(';')]))
print('points GeoNames',n_gn,'| OpenStreetMap',len(places)-n_gn)

idx={f:collections.defaultdict(list) for f in ('key','base','phon')}
fn={'key':key,'base':base,'phon':phon}
for i,(la,lo,names) in enumerate(places):
    for kind,f in fn.items():
        for k in {f(n) for n in names}:
            if len(k)>=3: idx[kind][k].append(i)

def km(a,b):
    la1,lo1,la2,lo2=map(math.radians,(a[0],a[1],b[0],b[1]))
    h=math.sin((la2-la1)/2)**2+math.cos(la1)*math.cos(la2)*math.sin((lo2-lo1)/2)**2
    return 12742*math.asin(math.sqrt(h))
def med(pts):
    xs=sorted(p[0] for p in pts); ys=sorted(p[1] for p in pts); return (xs[len(xs)//2],ys[len(ys)//2])

groups=collections.defaultdict(list)
for i,r in enumerate(reg): groups[(r['r'],r['c'],r['m'])].append(i)
count=collections.Counter(key(r['name']) for r in reg)

# 1) Amorces : noms uniques au Mali, dans le répertoire comme dans les cartes
seeds={}
for g,ids in groups.items():
    pts=[]
    for i in ids:
        k=key(reg[i]['name']); c=idx['key'].get(k,[])
        if count[k]==1 and c and all(km(places[c[0]],places[j])<5 for j in c): pts.append(places[c[0]][:2])
    seeds[g]=pts

def centre(pts, need):
    if len(pts)<need: return None
    for limit in (60,35):
        m=med(pts); keep=[p for p in pts if km(m,p)<=limit]
        if len(keep)<need: return None
        pts=keep
    m=med(pts); d=sorted(km(m,p) for p in pts)
    return m, max(20,min(60,1.6*d[int(.9*(len(d)-1))]))

communes={}
for g in groups: communes[g]=centre(seeds[g],3)
cercles=collections.defaultdict(list)
for g,pts in seeds.items(): cercles[g[:2]]+=pts
cercle_c={k:centre(v,3) for k,v in cercles.items()}

out=[None]*len(reg); how=collections.Counter()
for g,ids in groups.items():
    ref=communes[g]; wide=False
    if not ref:
        ref=cercle_c.get(g[:2])
        if ref: ref=(ref[0],min(60,ref[1]*1.3)); wide=True
    if not ref: how['commune sans repère']+=len(ids); continue
    m,radius=ref
    for i in ids:
        for kind in ('key','base','phon'):
            if kind=='phon' and wide: continue
            c=[j for j in idx[kind].get(fn[kind](reg[i]['name']),[]) if km(m,places[j])<=radius]
            if c:
                j=min(c,key=lambda j:km(m,places[j])); out[i]=places[j][:2]; how[{'key':'nom exact','base':'nom sans numéro','phon':'orthographe voisine'}[kind]]+=1; break
        else: how['non placé']+=1

# Centre de commune : villages placés, sinon amorces, sinon rien
com=[]; cindex={}
for g,ids in groups.items():
    pts=[out[i] for i in ids if out[i]]
    c=med(pts) if len(pts)>=2 else (communes[g][0] if communes[g] else (pts[0] if pts else None))
    cindex[g]=len(com); com.append([g[2],g[1],g[0]]+([round(c[0],4),round(c[1],4)] if c else []))
loc=[]
for i,r in enumerate(reg):
    row=[r['name'],cindex[(r['r'],r['c'],r['m'])]]
    if out[i]: row+=[round(out[i][0],4),round(out[i][1],4)]
    loc.append(row)
json.dump({'communes':com,'localities':loc},open(sys.argv[4],'w'),ensure_ascii=False,separators=(',',':'))
located=sum(1 for o in out if o)
print(dict(how)); print(f'placées : {located}/{len(reg)} ({100*located/len(reg):.0f} %)')
print('communes avec un centre :',sum(1 for c in com if len(c)==5),'/',len(com))
byreg=collections.defaultdict(lambda:[0,0])
for r,o in zip(reg,out): byreg[r['r']][0]+=bool(o); byreg[r['r']][1]+=1
print(' | '.join(f'{k} {100*a/b:.0f}%' for k,(a,b) in byreg.items()))
d=sorted(km((com[cindex[(r['r'],r['c'],r['m'])]][3],com[cindex[(r['r'],r['c'],r['m'])]][4]),o) for r,o in zip(reg,out) if o and len(com[cindex[(r['r'],r['c'],r['m'])]])==5)
print('distance village → centre de sa commune (km) : médiane %.0f, 95%% %.0f, max %.0f'%(d[len(d)//2],d[int(.95*len(d))],d[-1]))
for name in ['SIKASSO','KALABANCORO','KOUTIALA','SEGOU','KIDAL','BAFOULABE','NIONO','BOUGOUNI']:
    hits=[(r,o) for r,o in zip(reg,out) if key(r['name'])==name][:1]
    for r,o in hits: print('  contrôle',name,'→',r['m'],r['r'],o and (round(o[0],2),round(o[1],2)))
