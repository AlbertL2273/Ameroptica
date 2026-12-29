"""STEP 4: write the small files the map reads.

A web page can't open our database, so we export exactly what the map needs:
    web/data/stats.js    numbers for every state, region and county
    web/data/shapes.js   outlines (GeoJSON) for states, regions, counties and big cities

This is also where the privacy rule is applied: a count of people from one country, ancestry
or language that is under MIN_COUNT never reaches the website. It is written as -1, "too few to show".

Run:  python pipeline/step4_export_for_web.py
"""
import json
import sqlite3

import geopandas as gpd
import pandas as pd
from shapely import set_precision
from shapely.geometry import MultiPolygon, Polygon
from shapely.geometry.polygon import orient

from config import BEFORE, DB, MAX_CV, MIN_COUNT, NOW, RAW, STATE, WEB_DATA

CITIES = ["Houston", "San Antonio", "Dallas", "Austin", "Fort Worth", "El Paso", "Arlington", "Corpus Christi",
          "Plano", "Lubbock", "Laredo", "Irving", "Amarillo", "Brownsville", "McAllen", "Midland", "Odessa",
          "Waco", "Tyler", "Beaumont", "Abilene", "San Angelo", "Wichita Falls", "College Station", "Killeen", "Victoria"]
LISTS = ["country", "ancestry", "language", "arrived", "industry", "education", "income", "poverty"]
SENSITIVE = {"country", "ancestry", "language"}


def write(name, variable, value):
    path = WEB_DATA / name
    path.write_text(f"window.{variable} = " + json.dumps(value, ensure_ascii=False, separators=(",", ":")) + ";\n",
                    encoding="utf-8")
    print(name, f"{path.stat().st_size / 1e6:.2f} MB")


def export_stats(db):
    groups = pd.read_sql("SELECT * FROM groups ORDER BY sort", db)
    names = {c: groups[groups.category == c].name.tolist() for c in LISTS}
    # B04006, B03001 and B02018 share one ancestry list, so put it in A-Z order
    names["ancestry"].sort()
    index = {f"{c}:{n}": i for c in LISTS for i, n in enumerate(names[c])}

    areas = {}
    for r in pd.read_sql("SELECT * FROM areas WHERE level != 'puma'", db).itertuples():
        areas[r.area_id] = {"level": r.level, "name": r.name, **({"metro": r.metro} if r.metro else {})}
    for county, region in db.execute("SELECT * FROM county_region"):
        areas[county]["region"] = region
        areas[region].setdefault("counties", []).append(county)

    sources = {}
    rows = db.execute("""SELECT area_id, group_id, category, period, estimate, moe, source
                         FROM measurements JOIN groups USING (group_id) JOIN areas USING (area_id)
                         WHERE level != 'puma'""")
    for area, group, category, period, estimate, moe, source in rows:
        sources[group] = source.split()[-1]
        moe = round(moe)
        slot = category if period == NOW else category + "_before"
        if category == "total":
            key = {"Population": "pop", "Foreign-born": "fb"}[group.split(":")[1]]
            areas[area][key if period == NOW else key + "_before"] = [estimate, moe]
        elif category in SENSITIVE:
            if estimate == 0:
                continue                                    # not listed = nobody counted in the survey
            store = areas[area].setdefault(slot, {})
            store[index[group]] = [estimate, moe] if estimate >= MIN_COUNT else -1
        else:
            areas[area].setdefault(slot, [None] * len(names[category]))[index[group]] = [estimate, moe]

    for area, who, industry, estimate, moe in db.execute(
            "SELECT area, who, industry, estimate, moe FROM jobs_by_birthplace ORDER BY estimate DESC"):
        key = "all" if who == "All immigrants" else str(index["country:" + who])
        areas[area].setdefault("jobs", {}).setdefault(key, []).append([index["industry:" + industry], estimate, round(moe)])

    write("stats.js", "AMEROPTICA_STATS", {
        "now": NOW, "before": BEFORE, "maxCv": MAX_CV, "minCount": MIN_COUNT, "lists": names,
        "ancestrySource": [sources["ancestry:" + n] for n in names["ancestry"]],
        "newCountries": sorted({index[g] for g, in db.execute(
            """SELECT group_id FROM measurements WHERE group_id LIKE 'country:%' GROUP BY group_id
               HAVING SUM(period = ?) = 0""", (BEFORE,))}),
        "areas": areas})


def tidy(shape, grid):
    """Round coordinates and wind every ring clockwise, which is the direction D3 expects."""
    shape = set_precision(shape, grid)
    parts = shape.geoms if hasattr(shape, "geoms") else [shape]
    return MultiPolygon([orient(p, -1.0) for p in parts if isinstance(p, Polygon) and not p.is_empty])


def features(frame, ids, grid=0.001):
    return [{"type": "Feature", "id": i, "geometry": json.loads(gpd.GeoSeries([tidy(g, grid)]).to_json())["features"][0]["geometry"]}
            for i, g in zip(ids, frame.geometry)]


def export_shapes(db):
    counties = gpd.read_file(RAW / "counties.zip").query("STATEFP == @STATE").reset_index(drop=True)
    region_of = dict(db.execute("SELECT * FROM county_region"))
    # The join that matters most: every shape must find its numbers through the FIPS code.
    assert set(counties.GEOID) == set(region_of), "county shapes and county numbers do not match"
    regions = counties.assign(region=counties.GEOID.map(region_of)).dissolve("region")
    states = gpd.read_file(RAW / "states.zip").query("STATEFP != '72'")
    texas = counties.dissolve()
    cities = gpd.read_file(RAW / "cities.zip")
    cities = cities[cities.NAME.isin(CITIES) & (cities.LSAD == "25")].copy()      # 25 = city
    assert len(cities) == len(CITIES), sorted(set(CITIES) - set(cities.NAME))
    cities.geometry = cities.geometry.simplify(0.002)
    cities["order"] = cities.NAME.map(CITIES.index)
    cities = cities.sort_values("order")
    write("shapes.js", "AMEROPTICA_SHAPES", {
        "state": features(states[states.STATEFP != STATE], states.STATEFP[states.STATEFP != STATE], 0.01) + features(texas, [STATE]),
        "region": features(regions, regions.index),
        "county": features(counties, counties.GEOID),
        "city": features(cities, cities.NAME),
    })


if __name__ == "__main__":
    WEB_DATA.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(DB)
    export_stats(connection)
    export_shapes(connection)
