import requests, math, gzip, io, sys, time
from pmtiles.reader import Reader
from pmtiles.tile import zxy_to_tileid, deserialize_header, deserialize_directory, find_tile
URL='https://data.source.coop/protomaps/openstreetmap/v4.pmtiles'
S=requests.Session()
cache={}
def get_bytes(offset, length):
    r=S.get(URL, headers={'Range': f'bytes={offset}-{offset+length-1}'}, timeout=60)
    assert r.status_code==206, r.status_code
    return r.content
W,Sb,E,N = -79.6, 35.15, -77.6, 36.6
def tiles(z):
    n=2**z
    x0=int((W+180)/360*n); x1=int((E+180)/360*n)
    def y(lat): 
        r=math.radians(lat); return int((1-math.log(math.tan(r)+1/math.cos(r))/math.pi)/2*n)
    y0=y(N); y1=y(Sb)
    for x in range(x0,x1+1):
        for yy in range(y0,y1+1): yield x,yy
rd=Reader(get_bytes)
h=rd.header()
print({k:h[k] for k in ['min_zoom','max_zoom','tile_compression','tile_type']})
# use reader internal to find entries; Reader.get(z,x,y) downloads tile. We want lengths only -> replicate lookup
from pmtiles.reader import Reader as R
import pmtiles.reader as pr
def entry_for(tid):
    dir_offset=h['root_offset']; dir_length=h['root_length']
    for depth in range(4):
        key=(dir_offset,dir_length)
        if key not in cache:
            cache[key]=deserialize_directory(get_bytes(dir_offset,dir_length))
        d=cache[key]
        res=find_tile(d,tid)
        if res is None: return None
        if res.run_length==0:
            dir_offset=h['leaf_directory_offset']+res.offset; dir_length=res.length
        else:
            return h['tile_data_offset']+res.offset, res.length
for maxz in [12,13,14,15]:
    pass
tot={}
t=time.time()
for z in range(0,16):
    s=0;c=0
    for x,y in tiles(z):
        e=entry_for(zxy_to_tileid(z,x,y))
        if e: s+=e[1]; c+=1
    tot[z]=(c,s)
    print(z,c,round(s/1e6,1),'MB', round(time.time()-t),'s', flush=True)
