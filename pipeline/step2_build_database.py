"""STEP 2: turn the raw files into one tidy SQLite database.

ACS files are WIDE: one row per place and hundreds of coded columns (B05006_E077...).
The Ameroptica doc asks for LONG data: one row per place, per group, per period, with its
source and margin of error. That is the `measurements` table.

    areas         one row per place (state, region, county, PUMA)
    county_region which region each county belongs to
    groups        one row per thing counted (country:Vietnam, ancestry:Kenyan, ...)
    measurements  one row per place + group + period  ->  estimate, moe, source, method

Run:  python pipeline/step2_build_database.py
"""
import csv
import sqlite3

import pandas as pd

from config import BEFORE, DB, NOW, RAW, REFERENCE, STATE, TABLES_BEFORE, TABLES_NOW

EXACT = -555555555   # Census code meaning "this is a controlled total, it has no sampling error"

SCHEMA = """
CREATE TABLE areas (
    area_id TEXT PRIMARY KEY,      -- state 48, county 48201, region R48201, PUMA P04601
    level   TEXT NOT NULL,         -- state, region, county or puma
    name    TEXT NOT NULL,
    metro   TEXT                   -- a label only: no metro statistics are used
);
CREATE TABLE county_region (
    county_id TEXT PRIMARY KEY REFERENCES areas(area_id),
    region_id TEXT NOT NULL    REFERENCES areas(area_id)
);
CREATE TABLE groups (
    group_id TEXT PRIMARY KEY,     -- category:name
    category TEXT NOT NULL,
    name     TEXT NOT NULL,
    sort     INTEGER NOT NULL
);
CREATE TABLE measurements (
    area_id  TEXT NOT NULL REFERENCES areas(area_id),
    group_id TEXT NOT NULL REFERENCES groups(group_id),
    period   TEXT NOT NULL,        -- 2015-2019 or 2020-2024
    estimate INTEGER NOT NULL,
    moe      REAL NOT NULL,        -- 90% margin of error
    source   TEXT NOT NULL,        -- which Census table
    method   TEXT NOT NULL,        -- published by the Census, or summed by us
    PRIMARY KEY (area_id, group_id, period)   -- the same fact can never be stored twice
);
"""

# 2019 labels that were renamed later. Match countries by NAME, never by column number:
# column 40 of B05006 is Russia in one year and Poland in another.
RENAMED = {
    "Burma": "Burma (Myanmar)",
    "United Kingdom (inc. Crown Dependencies)": "United Kingdom",
    "Czechoslovakia (includes Czech Republic and Slovakia)": "Czech Republic and Slovakia",
    "Democratic Republic of Congo (Zaire)": "DR Congo",
    "Congo": "Republic of the Congo",
    "China, excluding Hong Kong and Taiwan": "China (mainland)",
    "North Macedonia (Macedonia)": "North Macedonia",
}
PARTS_OF_A_COUNTRY = {"England", "Scotland", "United Kingdom, excluding England and Scotland", "Azores Islands"}

INDUSTRIES = {   # C24030 line for men -> name. Women are the same list 27 lines later.
    4: "Agriculture", 5: "Mining, oil and gas", 6: "Construction", 7: "Manufacturing",
    8: "Wholesale trade", 9: "Retail trade", 11: "Transportation and warehousing", 12: "Utilities",
    13: "Information", 15: "Finance and insurance", 16: "Real estate and rentals",
    18: "Professional and technical", 19: "Company management", 20: "Office support, cleaning, landscaping",
    22: "Education", 23: "Health care and social assistance", 25: "Arts and recreation",
    26: "Restaurants and hotels", 27: "Other services", 28: "Public administration",
}
EDUCATION = ["Less than high school", "High school graduate", "Some college", "Bachelor's degree", "Graduate degree"]
INCOME = ["No income", "Under $10k", "$10k-15k", "$15k-25k", "$25k-35k", "$35k-50k", "$50k-65k", "$65k-75k", "$75k or more"]
POVERTY = ["Below the poverty line", "100-149% of the line", "150% of the line or more"]


def read_shells(period):
    """Return {table: [(line number, label), ...]}: what every coded column means."""
    labels = {}
    if period == NOW:
        for row in csv.reader(open(RAW / "shells_2024.txt", encoding="utf-8"), delimiter="|"):
            if len(row) > 4 and "_" in row[3]:
                labels.setdefault(row[0], []).append((int(row[3][-3:]), row[4].strip()))
    else:
        for row in csv.reader(open(RAW / "shells_2019.csv", encoding="latin-1")):
            if len(row) > 3 and "_" in row[2] and row[2][-3:].isdigit():   # skip heading lines
                labels.setdefault(row[0], []).append((int(row[2][-3:]), row[3].strip()))
    return labels


def columns_wanted(table, labels):
    """Return [(category, name, [lines to add up])] for one ACS table."""
    lines = labels[table]
    if table == "B01003":
        return [("total", "Population", [1])]
    if table == "B05002":
        return [("total", "Foreign-born", [13])]
    if table == "B05006":
        out = []
        for line, label in lines:
            plain = label.rstrip(":")
            name = RENAMED.get(plain, plain)
            is_subtotal = label.endswith(":") and name != "United Kingdom" and plain != "Portugal"
            if is_subtotal or plain in PARTS_OF_A_COUNTRY:
                continue
            out.append(("country", name.replace("Asia,n.e.c.", "Asia, n.e.c."), [line]))
        return out
    if table in ("B04006", "B03001", "B02018"):
        # Subtotals end in ":". "Afghan" is in two tables; one source per number, so keep B02018.
        skip = {"Not Hispanic or Latino", "Other groups", "Unclassified or not reported"}
        return [("ancestry", label, [line]) for line, label in lines
                if not label.endswith(":") and label not in skip and not (table == "B04006" and label == "Afghan")]
    if table == "C16001":
        return [("language", "Only English" if line == 2 else label.rstrip(":"), [line])
                for line, label in lines if line == 2 or (line > 2 and label.endswith(":"))]
    if table == "B05005":
        return [("arrived", "2010 or later", [4]), ("arrived", "2000 to 2009", [9]),
                ("arrived", "1990 to 1999", [14]), ("arrived", "Before 1990", [19])]
    if table == "C24030":
        return [("industry", name, [line, line + 27]) for line, name in INDUSTRIES.items()]
    # Birthplace tables: a foreign-born block, and three US-born blocks that we add together
    us, them = "US-born", "Foreign-born"
    if table == "B06009":
        return [("education", f"{who}|{name}", [start + i for start in starts])
                for who, starts in ((them, [26]), (us, [8, 14, 20])) for i, name in enumerate(EDUCATION)]
    if table == "B06010":   # "No income" is one line, then "With income:" is skipped
        steps = [0] + list(range(2, 10))
        return [("income", f"{who}|{name}", [start + i for start in starts])
                for who, starts in ((them, [46]), (us, [13, 24, 35])) for i, name in zip(steps, INCOME)]
    if table == "B06012":
        return [("poverty", f"{who}|{name}", [start + i for start in starts])
                for who, starts in ((them, [18]), (us, [6, 10, 14])) for i, name in enumerate(POVERTY)]
    raise ValueError(table)


def combined_moe(estimates, moes):
    """Margin of error of a sum: square the margins, add them, take the square root.

    When an estimate is 0 the Census still gives a margin. Its handbook says to use only the
    largest of those once, because adding all of them would inflate the answer.
    """
    zero = [m for e, m in zip(estimates, moes) if e == 0]
    rest = sum(m * m for e, m in zip(estimates, moes) if e != 0)
    return (rest + (max(zero) ** 2 if zero else 0)) ** 0.5


def area_id(geo_id):
    level, code = geo_id[:3], geo_id.split("US")[1]
    return {"040": code, "050": code, "795": "P" + code[-5:]}[level]


def load_areas(db):
    names = {}
    counties = pd.read_csv(REFERENCE / "texas_county_to_puma_area.csv", dtype=str)   # text keeps leading zeros
    metros = pd.read_excel(RAW / "metros_2023.xlsx", header=2, dtype=str)
    metros = metros[metros["Metropolitan/Micropolitan Statistical Area"] == "Metropolitan Statistical Area"]
    metro_of = dict(zip(metros["FIPS State Code"] + metros["FIPS County Code"], metros["CBSA Title"]))

    population = pd.read_csv(RAW / f"B01003_{NOW}.dat", sep="|", dtype={"GEO_ID": str})
    population = dict(zip(population.GEO_ID.map(area_id), population.B01003_E001))

    import geopandas as gpd
    states = gpd.read_file(RAW / "states.zip")
    for code, name in zip(states.STATEFP, states.NAME):
        if code != "72":                      # Puerto Rico is not drawn on this map
            names[code] = ("state", name, None)
    for row in counties.itertuples():
        names[row.county_fips] = ("county", row.county_name, metro_of.get(row.county_fips))
    for area, members in counties.groupby("area_id"):
        biggest = members.loc[members.county_fips.map(population).idxmax()]
        short = biggest.county_name.removesuffix(" County")
        name = biggest.county_name if len(members) == 1 else f"{short} region ({len(members)} counties)"
        inside = sorted({metro_of[c] for c in members.county_fips if c in metro_of})
        names["R" + area[1:]] = ("region", name, "; ".join(inside) or None)
    for puma in (a for a in population if a.startswith("P")):
        names[puma] = ("puma", "PUMA " + puma[1:], None)
    db.executemany("INSERT INTO areas VALUES (?,?,?,?)", [(k, *v) for k, v in names.items()])
    db.executemany("INSERT INTO county_region VALUES (?,?)",
                   [(r.county_fips, "R" + r.area_id[1:]) for r in counties.itertuples()])
    return counties


def load_table(db, table, period, labels, known):
    data = pd.read_csv(RAW / f"{table}_{period}.dat", sep="|", dtype={"GEO_ID": str})
    data.index = data.GEO_ID.map(area_id)
    data = data[data.index.isin(known)]
    rows, groups = [], []
    for sort, (category, name, lines) in enumerate(columns_wanted(table, labels)):
        group = f"{category}:{name}"
        groups.append((group, category, name, sort))
        estimates = data[[f"{table}_E{n:03d}" for n in lines]].to_numpy()
        moes = data[[f"{table}_M{n:03d}" for n in lines]].replace(EXACT, 0).to_numpy()
        assert (estimates >= 0).all() and (moes >= 0).all(), f"unexpected Census code in {table} {name}"
        method = "published" if len(lines) == 1 else "summed"
        for area, e, m in zip(data.index, estimates, moes):
            moe = float(m[0]) if len(lines) == 1 else combined_moe(e, m)
            rows.append((area, group, period, int(e.sum()), moe, f"ACS 5-year {table}", method))
    db.executemany("INSERT OR IGNORE INTO groups VALUES (?,?,?,?)", groups)
    db.executemany("INSERT INTO measurements VALUES (?,?,?,?,?,?,?)", rows)


def add_regions(db, counties):
    """Give each of the 71 regions its numbers.

    A single-county region copies the county. A group of counties is exactly one PUMA in
    2020-2024, so we copy the Census's own PUMA figure, which is better than adding counties up.
    PUMA borders were different in 2015-2019, so there we do add up the counties.
    """
    for area, members in counties.groupby("area_id"):
        region = "R" + area[1:]
        ids = list(members.county_fips)
        twin = ids[0] if len(ids) == 1 else "P" + members.pumas_touching_county.iloc[0][-5:]
        for period in (NOW, BEFORE):
            if period == NOW or len(ids) == 1:
                db.execute("""INSERT INTO measurements
                              SELECT ?, group_id, period, estimate, moe, source, method
                              FROM measurements WHERE area_id = ? AND period = ?""", (region, twin, period))
                continue
            marks = ",".join("?" * len(ids))
            found = pd.read_sql(f"SELECT * FROM measurements WHERE period = ? AND area_id IN ({marks})",
                                db, params=[period, *ids])
            db.executemany("INSERT INTO measurements VALUES (?,?,?,?,?,?,?)", [
                (region, g, period, int(d.estimate.sum()), combined_moe(d.estimate, d.moe), d.source.iloc[0], "summed")
                for g, d in found.groupby("group_id")])


if __name__ == "__main__":
    DB.unlink(missing_ok=True)
    db = sqlite3.connect(DB)
    db.executescript(SCHEMA)
    counties = load_areas(db)
    known = {row[0] for row in db.execute("SELECT area_id FROM areas")}
    for period, tables in ((NOW, TABLES_NOW), (BEFORE, TABLES_BEFORE)):
        labels = read_shells(period)
        for table in tables:
            load_table(db, table, period, labels, known)
    add_regions(db, counties)
    db.commit()
    for level, areas, rows in db.execute("""SELECT level, COUNT(DISTINCT area_id), COUNT(*)
                                            FROM measurements JOIN areas USING (area_id) GROUP BY level"""):
        print(f"{level:7} {areas:4} areas {rows:8,} rows")
