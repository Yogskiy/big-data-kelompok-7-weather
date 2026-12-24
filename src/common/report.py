"""Small PostgreSQL result sets for the two Colab notebooks."""


def coverage(db, table):
    with db.transaction():
        return db.frame(f"""
            SELECT substr(time,1,4) AS tahun, COUNT(DISTINCT city) AS kota,
                   MIN(time) AS awal, MAX(time) AS akhir, COUNT(*) AS observasi,
                   COUNT(*) - COUNT(precipitation_probability) AS probabilitas_kosong
            FROM {db.name(table)} GROUP BY 1 ORDER BY 1
        """)


def results(db, lane):
    with db.transaction():
        return db.frame(f"SELECT * FROM {db.name(f'{lane}.city_summary')} ORDER BY city")
