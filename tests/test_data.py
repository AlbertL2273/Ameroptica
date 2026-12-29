"""Checks on the database and on the files the website reads. Run: python tests/test_data.py"""
import json
import sqlite3
import sys
from pathlib import Path

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "pipeline"))
from config import BEFORE, DB, MIN_COUNT, NOW, RAW, REFERENCE, WEB_DATA

db = sqlite3.connect(DB)
one = lambda sql, *args: db.execute(sql, args).fetchone()[0]


def test_every_county_has_every_group():
    assert one("SELECT COUNT(*) FROM areas WHERE level='county'") == 254
    assert one("SELECT COUNT(DISTINCT region_id) FROM county_region") == 71
    worst = db.execute("""SELECT MIN(n), MAX(n) FROM (SELECT COUNT(*) n FROM measurements JOIN areas USING (area_id)
                          WHERE level='county' GROUP BY area_id)""").fetchone()
    assert worst[0] == worst[1], "some county is missing rows"


def test_counties_add_up_to_texas():
    """Both periods, every group: nothing lost or doubled in a merge."""
    off = one("""SELECT COUNT(*) FROM (
        SELECT group_id, period, SUM(estimate) s FROM measurements JOIN areas USING (area_id) WHERE level='county' GROUP BY 1, 2) c
        JOIN measurements t ON t.area_id='48' AND t.group_id=c.group_id AND t.period=c.period WHERE t.estimate != c.s""")
    assert off == 0, f"{off} groups do not add up"


def test_regions_equal_their_counties():
    """Regions use the Census's own PUMA numbers. They must equal the counties inside, or the region table is wrong."""
    off = one("""SELECT COUNT(*) FROM (
        SELECT region_id, group_id, period, SUM(estimate) s FROM measurements JOIN county_region ON county_id=area_id GROUP BY 1, 2, 3) c
        JOIN measurements r ON r.area_id=c.region_id AND r.group_id=c.group_id AND r.period=c.period WHERE r.estimate != c.s""")
    assert off == 0


def test_pumas_equal_the_big_counties():
    """Harris is 39 PUMAs, Dallas 22, and so on. Joining them must give the county back."""
    table = pd.read_csv(REFERENCE / "texas_county_to_puma_area.csv", dtype=str)
    for row in table[table.area_type == "single county"].itertuples():
        pumas = ["P" + p[-5:] for p in row.pumas_touching_county.split()]
        marks = ",".join("?" * len(pumas))
        total = one(f"SELECT SUM(estimate) FROM measurements WHERE group_id='total:Population' AND period=? AND area_id IN ({marks})", NOW, *pumas)
        county = one("SELECT estimate FROM measurements WHERE group_id='total:Population' AND period=? AND area_id=?", NOW, row.county_fips)
        assert total == county, row.county_name


def test_countries_add_up_to_all_immigrants():
    """Exact everywhere in Texas. (Some other states differ by up to 183 people, because the
    birthplace table leaves out people born at sea.)"""
    for period in (NOW, BEFORE):
        off = one("""SELECT COUNT(*) FROM (SELECT area_id, SUM(estimate) s FROM measurements WHERE group_id LIKE 'country:%' AND period=?1 GROUP BY 1) c
                     JOIN measurements t ON t.area_id=c.area_id AND t.period=?1 AND t.group_id='total:Foreign-born' WHERE t.estimate != c.s
                     AND (length(c.area_id) > 2 OR c.area_id = '48')""", period)
        assert off == 0


def test_country_names_match_the_right_column():
    """Look three numbers up by hand in the raw files, using each year's own column code."""
    for period, table_column, country in ((NOW, "B05006_E077", "Vietnam"), (NOW, "B05006_E060", "India"), (NOW, "B05006_E160", "Mexico")):
        raw = pd.read_csv(RAW / f"B05006_{period}.dat", sep="|").set_index("GEO_ID")
        assert raw.loc["0500000US48201", table_column] == one(
            "SELECT estimate FROM measurements WHERE area_id='48201' AND period=? AND group_id=?", period, "country:" + country)


def web_file(name):
    text = (WEB_DATA / name).read_text(encoding="utf-8")
    return json.loads(text[text.index("{"):].rstrip().rstrip(";"))


def test_small_counts_never_reach_the_website():
    stats = web_file("stats.js")
    for area in stats["areas"].values():
        for key in ("country", "ancestry", "language", "country_before"):
            for value in area.get(key, {}).values():
                assert value == -1 or value[0] >= MIN_COUNT
    for groups in web_file("profiles.js")["areas"].values():
        for profile in groups.values():
            for everyone, answers in profile.values():
                for value in [everyone, *answers]:
                    assert value in (0, -1) or value[0] >= MIN_COUNT


def test_profiles_match_the_published_counts():
    """The survey records are a sample of the published survey, so a group's size should come out close, not equal."""
    rows = db.execute("""SELECT p.group_id, p.estimate, m.estimate FROM profiles p JOIN measurements m USING (area_id, group_id)
                         WHERE p.area_id='48' AND p.topic='size' AND p.answer='All' AND m.period=?""", (NOW,)).fetchall()
    assert len(rows) > 200
    for group, ours, published in rows:
        assert abs(ours - published) <= 0.25 * published, group


def test_profile_answers_add_up():
    """Every person gives exactly one answer per topic, so the answers must add up to everyone asked."""
    off = one("""SELECT COUNT(*) FROM (SELECT SUM(CASE WHEN answer='All' THEN estimate ELSE 0 END) whole,
                 SUM(CASE WHEN answer='All' THEN 0 ELSE estimate END) parts FROM profiles WHERE topic != 'size'
                 GROUP BY area_id, group_id, topic) WHERE whole != parts""")
    assert off == 0


if __name__ == "__main__":
    for name, test in list(globals().items()):
        if name.startswith("test_"):
            test()
            print("ok ", name)
