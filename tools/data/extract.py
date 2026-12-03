import requests, math, time, concurrent.futures as cf
from pmtiles.tile import zxy_to_tileid, deserialize_header, deserialize_directory, find_tile, TileType, Compression
from pmtiles.writer import Writer
from pmtiles.reader import Reader
URL='https://data.source.coop/protomaps/openstreetmap/v4.pmtiles'
S=requests.Session(); ad=requests.adapters.HTTPAdapter(pool_connections=32,pool_maxsize=32); S.mount('https://',ad)
def get_bytes(o,l):
    for i in range(5):
        try:
            r=S.get(URL, headers={'Range': f'bytes={o}-{o+l-1}'}, timeout=60)
            if r.status_code==206: return r.content
        except Exception as e: pass
        time.sleep(1+i)
    raise RuntimeError('fetch failed')
rd=Reader(get_bytes); h=rd.header(); meta=rd.metadata()
W,Sb,E,N = -79.7, 35.05, -77.5, 36.65
MAXZ=14
cache={}
def entry_for(tid):
    off=h['root_offset']; ln=h['root_length']
    for _ in range(4):
        k=(off,ln)
        if k not in cache: cache[k]=deserialize_directory(get_bytes(off,ln))
        r=find_tile(cache[k],tid)
        if r is None: return None
        if r.run_length==0: off=h['leaf_directory_offset']+r.offset; ln=r.length
        else: return h['tile_data_offset']+r.offset, r.length
def ty(lat,n):
    r=math.radians(lat); return int((1-math.log(math.tan(r)+1/math.cos(r))/math.pi)/2*n)
jobs=[]
for z in range(0,MAXZ+1):
    n=2**z
    for x in range(int((W+180)/360*n), int((E+180)/360*n)+1):
        for y in range(ty(N,n), ty(Sb,n)+1):
            e=entry_for(zxy_to_tileid(z,x,y))
            if e: jobs.append((zxy_to_tileid(z,x,y),z,x,y,e))
print('tiles',len(jobs),'bytes',sum(j[4][1] for j in jobs), flush=True)
data={}
t=time.time()
with cf.ThreadPoolExecutor(24) as ex:
    futs={ex.submit(get_bytes,*j[4]):j for j in jobs}
    for i,f in enumerate(cf.as_completed(futs)):
        data[futs[f][0]]=f.result()
        if i%1000==0: print(i, round(time.time()-t), flush=True)
jobs.sort()
with open('triangle.pmtiles','wb') as fo:
    w=Writer(fo)
    for j in jobs: w.write_tile(j[0], data[j[0]])
    hdr={'tile_type':TileType.MVT,'tile_compression':Compression.GZIP,'min_zoom':0,'max_zoom':MAXZ,
         'min_lon_e7':int(W*1e7),'min_lat_e7':int(Sb*1e7),'max_lon_e7':int(E*1e7),'max_lat_e7':int(N*1e7),
         'center_zoom':11,'center_lon_e7':int(-78.9*1e7),'center_lat_e7':int(35.99*1e7)}
    m=dict(meta); m['attribution']='© OpenStreetMap contributors · Protomaps'
    w.finalize(hdr, m)
print('done', round(time.time()-t))
