import duckdb, json, time
keys=[l.strip() for l in open('keys.txt') if l.strip()]
urls=['https://overturemaps-us-west-2.s3.amazonaws.com/'+k for k in keys]
con=duckdb.connect(); con.execute("INSTALL httpfs; LOAD httpfs; INSTALL spatial; LOAD spatial; SET threads=16; SET http_timeout=120000;")
W,S,E,N = -79.6, 35.1, -77.6, 36.6
CATS=['police_station','fire_station','grocery_store','pharmacy','drugstore','coffee_shop','cafe','library']
con.execute(f"""
CREATE TABLE p AS
SELECT id, names."primary" AS name, taxonomy."primary" AS cat, confidence,
  addresses[1].freeform AS street, addresses[1].locality AS city, addresses[1].region AS region, addresses[1].postcode AS zip,
  phones[1] AS phone, websites[1] AS web, brand.names."primary" AS brand, operating_status, geometry
FROM read_parquet({json.dumps(urls)})
WHERE bbox.xmin BETWEEN {W} AND {E} AND bbox.ymin BETWEEN {S} AND {N} AND taxonomy."primary" IN {tuple(CATS)}""")
con.execute("CREATE TABLE c AS SELECT replace(name,' County','') AS county, ST_GeomFromGeoJSON(gj) AS g FROM 'nc_counties.parquet'")
COUNTIES=('Durham','Wake','Orange','Johnston','Chatham','Franklin','Granville','Harnett','Person','Lee','Nash','Vance','Warren')
con.execute(f"""COPY (SELECT p.* EXCLUDE (geometry), ST_X(p.geometry) lon, ST_Y(p.geometry) lat, c.county FROM p JOIN c ON ST_Contains(c.g, p.geometry)
  WHERE c.county IN {COUNTIES}) TO 'places_tri.parquet' (FORMAT parquet)""")
print(con.execute("SELECT county, cat, count(*) FROM 'places_tri.parquet' GROUP BY 1,2 ORDER BY 1,2").fetchall())
print(con.execute("SELECT operating_status, count(*) FROM 'places_tri.parquet' GROUP BY 1").fetchall())
