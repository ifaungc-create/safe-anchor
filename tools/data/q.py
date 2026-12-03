import duckdb, time, json
keys=[l.strip() for l in open('keys.txt') if l.strip()]
urls=['https://overturemaps-us-west-2.s3.amazonaws.com/'+k for k in keys]
con=duckdb.connect(); con.execute("INSTALL httpfs; LOAD httpfs; INSTALL spatial; LOAD spatial; SET threads=16; SET http_timeout=120000;")
W,S,E,N = -79.56, 35.18, -77.90, 36.55
t=time.time()
con.execute(f"""
COPY (
SELECT id, names."primary" AS name, taxonomy."primary" AS cat, taxonomy.hierarchy AS hier, basic_category AS basic, confidence,
  addresses[1].freeform AS street, addresses[1].locality AS city, addresses[1].region AS region, addresses[1].postcode AS zip,
  phones[1] AS phone, websites[1] AS web, brand.names."primary" AS brand, operating_status,
  ST_X(geometry) AS lon, ST_Y(geometry) AS lat
FROM read_parquet({json.dumps(urls)})
WHERE bbox.xmin BETWEEN {W} AND {E} AND bbox.ymin BETWEEN {S} AND {N}
) TO 'tri_all.parquet' (FORMAT parquet)""")
print('secs', round(time.time()-t))
print(con.execute("SELECT count(*) FROM 'tri_all.parquet'").fetchall())
print(con.execute("""SELECT cat, basic, count(*) n FROM 'tri_all.parquet'
 WHERE cat ILIKE '%police%' OR cat ILIKE '%fire%' OR cat ILIKE '%sheriff%' OR cat ILIKE '%law%enforce%' OR cat ILIKE '%grocery%' OR cat ILIKE '%supermarket%'
 OR cat ILIKE '%pharmac%' OR cat ILIKE '%drug%' OR cat ILIKE '%coffee%' OR cat ILIKE '%cafe%' OR cat ILIKE '%library%' OR basic ILIKE '%police%' OR basic ILIKE '%fire%'
 GROUP BY 1,2 ORDER BY n DESC LIMIT 60""").fetchall())
