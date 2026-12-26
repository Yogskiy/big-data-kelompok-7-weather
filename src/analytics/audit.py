"""Read-only preflight. Print aggregate information only, never the connection URL."""

import json
import os

from src.common.database import connect


def inspect(db):
    with db.conn:
        db.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY")
        db.execute("SET LOCAL TIME ZONE 'Asia/Jakarta'")
        schemas = dict(db.execute("""
            SELECT n.nspname, count(c.oid)
            FROM pg_namespace n LEFT JOIN pg_class c ON c.relnamespace = n.oid
            WHERE n.nspname IN ('dw','mart','meta','raw')
            GROUP BY n.nspname
        """).fetchall())
        base = {}
        for key in (db.raw_table, "etl.weather_hourly", "elt.weather_hourly"):
            name = db.name(key)
            rows, first, last, size = db.execute(f"""
                SELECT count(*), min(time)::text, max(time)::text,
                       pg_total_relation_size(?::regclass) FROM {name}
            """, (name,)).fetchone()
            base[key] = dict(rows=rows, first=first, last=last, size_mb=round(size/1e6, 2))
        return dict(postgres=db.conn.server_version, schemas=schemas,
                    create_schema=db.scalar("SELECT has_database_privilege(current_database(), 'CREATE')"),
                    database_mb=round(db.scalar("SELECT pg_database_size(current_database())") / 1e6, 2),
                    timeout=db.scalar("SHOW statement_timeout"), operational=base)


def main():
    with connect(dsn=os.environ["WEATHER_DATABASE_URL"]) as db:
        print("Analytics preflight", json.dumps(inspect(db), sort_keys=True))


if __name__ == "__main__":
    main()
