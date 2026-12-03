import duckdb, json
keys=[l.strip() for l in open('divkeys.txt') if l.strip()]
urls=['https://overturemaps-us-west-2.s3.amazonaws.com/'+k for k in keys]
con=duckdb.connect(); con.execute("INSTALL httpfs; LOAD httpfs; INSTALL spatial; LOAD spatial; SET threads=16;")
COUNTIES=['Durham','Wake','Orange','Johnston','Chatham','Franklin','Granville','Harnett','Person','Lee','Nash','Vance','Warren']
con.execute(f"""COPY (SELECT names."primary" AS name, subtype, class, is_land, ST_AsGeoJSON(geometry) AS gj, bbox
 FROM read_parquet({json.dumps(urls)}) WHERE region='US-NC' AND subtype='county' AND bbox.xmin > -80 AND bbox.xmax < -77
) TO 'nc_counties.parquet' (FORMAT parquet)""")
rows=con.execute("SELECT name, class, is_land, length(gj) FROM 'nc_counties.parquet' ORDER BY name").fetchall()
print(len(rows)); print([r for r in rows if any(r[0].startswith(c) for c in COUNTIES)])
