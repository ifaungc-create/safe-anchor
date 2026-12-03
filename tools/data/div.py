import duckdb, json, time
keys=[l.strip() for l in open('divkeys.txt') if l.strip()]
urls=['https://overturemaps-us-west-2.s3.amazonaws.com/'+k for k in keys]
con=duckdb.connect(); con.execute("INSTALL httpfs; LOAD httpfs; INSTALL spatial; LOAD spatial; SET threads=16;")
print(con.execute(f"DESCRIBE SELECT * FROM read_parquet('{urls[0]}')").fetchall()[:25])
