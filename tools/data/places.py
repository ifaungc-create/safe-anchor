import duckdb, json, re, math
con=duckdb.connect()
rows=con.execute("SELECT * FROM 'places_tri.parquet'").fetchdf().to_dict('records')
def clean(s): return re.sub(r'\s+',' ',str(s or '')).strip()
def dist(a,b):
    R=3958.8; la1,lo1,la2,lo2=map(math.radians,[a['lat'],a['lon'],b['lat'],b['lon']])
    return 2*R*math.asin(math.sqrt(math.sin((la2-la1)/2)**2+math.cos(la1)*math.cos(la2)*math.sin((lo2-lo1)/2)**2))
POLICE_OK=re.compile(r"police|sheriff|highway patrol|law enforcement center|public safety", re.I)
POLICE_BAD=re.compile(r"firing range|criminal justice|resource center|alliance|driver licen|weigh station|solucion|security|bail|towing|museum|training|academy|auxiliary|foundation|association|benevolent|union|fop|explorer|records|evidence|impound|abc law|alcohol|irs|marshal|federal|fbi|dea|atf|probation|parole|court|attorney|jail|detention|prison|correction|k-9|k9|canine|motor carrier|weigh", re.I)
FIRE_OK=re.compile(r"fire|rescue", re.I)
FIRE_BAD=re.compile(r"protection|extinguisher|sprinkler|alarm|restoration|equipment|supply|safety training|fireplace|works|insurance|marshal|emergency management|ems station|museum|training|academy|association|auxiliary|foundation|explorer|rescue mission|animal rescue|pet rescue|dog rescue|cat rescue|horse|wildlife|rescue squad thrift|thrift|church|ministr", re.I)
out=[]
for r in rows:
    name=clean(r['name']); st=clean(r['street']); city=clean(r['city']).title() if r['city'] and str(r['city']).isupper() else clean(r['city'])
    if r['operating_status']=='permanently_closed' or not name: continue
    conf=float(r['confidence'] or 0)
    cat=r['cat']
    if cat=='police_station':
        if not POLICE_OK.search(name) or POLICE_BAD.search(name) or conf<0.6: continue
        k='police'
    elif cat=='fire_station':
        if not FIRE_OK.search(name) and not re.search(r'station', name, re.I): continue
        if FIRE_BAD.search(name) or conf<0.6: continue
        k='fire'
    elif cat in ('grocery_store',): k='grocery'
    elif cat in ('pharmacy','drugstore'): k='pharmacy'
    elif cat in ('coffee_shop','cafe'): k='coffee'
    elif cat=='library': k='library'
    else: continue
    if k in ('grocery','pharmacy','coffee','library') and conf<0.75: continue
    if k=='library' and re.search(r'law library|medical library|archive|school library|elementary|middle school|high school|university|college|seminary|little free', name, re.I): continue
    out.append({'k':k,'n':name,'a':st,'c':city,'co':r['county'],'p':clean(r['phone']),'lat':round(r['lat'],6),'lon':round(r['lon'],6),'b':clean(r['brand']),'conf':round(conf,2),'src':'overture'})
# dedupe: same kind within 120 m with similar names, or same kind + same street address
def norm(s): return re.sub(r'[^a-z0-9]','',s.lower())
out.sort(key=lambda x:-x['conf'])
kept=[]
for p in out:
    dup=False
    for q in kept:
        if q['k']!=p['k']: continue
        d=dist(p,q)
        if (p['a'] and norm(p['a'])==norm(q['a']) and d<0.3) or (d<0.07 and (norm(p['n'])[:8]==norm(q['n'])[:8] or p['k'] in ('police','fire'))):
            dup=True; break
    if not dup: kept.append(p)
import collections
print(collections.Counter(p['k'] for p in kept))
json.dump(kept, open('places_clean.json','w'))
for p in kept:
    if p['k']=='police' and p['co'] in ('Durham','Wake'): print(p['co'],'|',p['n'],'|',p['a'],'|',p['c'],'|',p['conf'])
