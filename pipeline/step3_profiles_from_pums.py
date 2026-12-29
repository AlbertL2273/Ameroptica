"""STEP 3: a profile of each nationality and ancestry: jobs, income, education and more.

No published ACS table says what Vietnamese-born people in one part of Texas earn or do for work.
PUMS can: it is the survey itself, one row per anonymous person. The smallest place in it is a
PUMA, so these profiles exist for our 71 regions and for Texas, never for a small county alone.

Two rules when using PUMS:
  * Each person stands for many people. Add up the weight PWGTP; never count rows.
  * The margin of error comes from repeating the sum with 80 alternative weights.

Run:  python pipeline/step3_profiles_from_pums.py
"""
import csv
import sqlite3
import zipfile

import numpy as np
import pandas as pd

from config import DB, MAX_CV, MIN_COUNT, NOW, RAW, REFERENCE, Z90

MAX_GAP = 0.25     # a group whose size in PUMS is further than this from the published one is dropped
WEIGHTS = ["PWGTP"] + [f"PWGTP{i}" for i in range(1, 81)]
TEXT = ["PUMA", "POBP", "INDP", "ESR", "NATIVITY", "ENG", "SCHL", "ANC1P", "ANC2P", "HISP", "RAC2P19", "RAC2P24"]
NUMBERS = ["AGEP", "PINCP", "ADJINC", "POVPIP", "YOEP"]

# PUMS spells some names differently from the published tables
SAME_COUNTRY = {"Myanmar": "Burma (Myanmar)", "China": "China (mainland)",
                "Democratic Republic of the Congo": "DR Congo", "Congo": "Republic of the Congo",
                "Macedonia": "North Macedonia", "Czech Republic": "Czech Republic and Slovakia",
                "Slovakia": "Czech Republic and Slovakia", "England": "United Kingdom", "Scotland": "United Kingdom",
                "Northern Ireland": "United Kingdom", "United Kingdom, Not Specified": "United Kingdom",
                "Azores Islands": "Portugal"}
SAME_ANCESTRY = {"French": "French (except Basque)", "Scotch Irish": "Scotch-Irish", "Arabic": "Arab",
                 "Trinidadian Tobagonian": "Trinidadian and Tobagonian", "Assyrian": "Assyrian/Chaldean/Syriac",
                 "Chaldean": "Assyrian/Chaldean/Syriac", "Nepali": "Nepalese", "Uzbeg": "Uzbek",
                 "Chinese": "Chinese, except Taiwanese", "Cantonese": "Chinese, except Taiwanese",
                 "Dominican": "Dominican (Dominican Republic)",
                 "All Other Spanish/Hispanic/Latino": "All other Hispanic or Latino"}

INCOME = [(0, "Under $10k"), (10, "$10k-15k"), (15, "$15k-25k"), (25, "$25k-35k"), (35, "$35k-50k"), (50, "$50k-65k"),
          (65, "$65k-75k"), (75, "$75k-100k"), (100, "$100k-150k"), (150, "$150k or more")]
TOPICS = {
    "industry": None,      # filled with the 20 industry names in step 4
    "income": ["No income"] + [name for _, name in INCOME],
    "education": ["Less than high school", "High school graduate", "Some college", "Bachelor's degree", "Graduate degree"],
    "poverty": ["Below the poverty line", "100-149% of the line", "150% of the line or more"],
    "arrived": ["2010 or later", "2000 to 2009", "1990 to 1999", "Before 1990"],
    "english": ["Speaks only English", "Speaks English very well", "Speaks English less than very well"],
}


def dictionary(variable):
    with open(RAW / "pums_dictionary.csv", encoding="utf-8", errors="replace") as f:
        return {r[4]: r[6] for r in csv.reader(f) if len(r) > 6 and r[0] == "VAL" and r[1] == variable}


def industry(code, label):
    """Fold about 270 detailed industries into the same 20 names step 2 uses."""
    n, start = int(code), label[:3]
    if start == "FIN":
        return "Finance and insurance" if n < 7071 else "Real estate and rentals"
    if start == "PRF":
        return ("Professional and technical" if n < 7570 else "Company management" if n == 7570
                else "Office support, cleaning, landscaping")
    if start == "ENT":
        return "Arts and recreation" if n < 8660 else "Restaurants and hotels"
    return {"AGR": "Agriculture", "EXT": "Mining, oil and gas", "CON": "Construction", "MFG": "Manufacturing",
            "WHL": "Wholesale trade", "RET": "Retail trade", "TRN": "Transportation and warehousing",
            "UTL": "Utilities", "INF": "Information", "EDU": "Education", "MED": "Health care and social assistance",
            "SCA": "Health care and social assistance", "SRV": "Other services", "ADM": "Public administration"}.get(start)


def read_people():
    parts = []
    with zipfile.ZipFile(RAW / "pums_texas.zip").open("psam_p48.csv") as f:
        for part in pd.read_csv(f, usecols=TEXT + NUMBERS + WEIGHTS, chunksize=200_000,
                                dtype={**{c: str for c in TEXT}, **{w: "int32" for w in WEIGHTS}}):
            parts.append(part)
    return pd.concat(parts, ignore_index=True)


def answers(p):
    """One column per topic. A person outside a topic's universe (a child has no income) gets a blank."""
    out = pd.DataFrame(index=p.index)
    codes = {c: industry(c, l) for c, l in dictionary("INDP").items() if c.isdigit()}
    out["industry"] = p.INDP.map(codes).where(p.ESR.isin(["1", "2"]))              # civilians with a job
    dollars = p.PINCP * p.ADJINC / 1e6                                             # all in 2024 dollars
    # Losses go in the lowest bracket, the same way table B06010 does it
    bracket = pd.cut(dollars.clip(lower=0), [k * 1000 for k, _ in INCOME] + [np.inf], right=False,
                     labels=[n for _, n in INCOME]).astype(object)
    out["income"] = bracket.where(p.PINCP != 0, "No income").where(p.PINCP.notna())
    school = pd.to_numeric(p.SCHL, errors="coerce")
    out["education"] = pd.cut(school, [0, 15, 17, 20, 21, 24], labels=TOPICS["education"]).astype(object).where(p.AGEP >= 25)
    out["poverty"] = pd.cut(p.POVPIP, [-1, 99, 149, 501], labels=TOPICS["poverty"]).astype(object)
    out["arrived"] = pd.cut(p.YOEP, [0, 1989, 1999, 2009, 2100], labels=TOPICS["arrived"][::-1]).astype(object).where(p.NATIVITY == "2")
    out["english"] = (p.ENG.map({"1": TOPICS["english"][1], "2": TOPICS["english"][2], "3": TOPICS["english"][2],
                                 "4": TOPICS["english"][2]}).fillna(TOPICS["english"][0])).where(p.AGEP >= 5)
    return out


def memberships(p, known):
    """Rows of (person, group). One person can have several ancestries, so they appear several times.

    `known` says which table each published group comes from, and each table asks a different question:
    B03001 uses the Hispanic origin question, B04006 the ancestry question, B02018 the race question.
    PUMS shows detailed Asian race only for people with one race, so ancestry fills in the rest there.
    """
    rename = lambda labels, same: {c: same.get(n, n) for c, n in labels.items()}
    born = p.POBP.map(rename(dictionary("POBP"), SAME_COUNTRY)).where(p.NATIVITY == "2")
    ancestry = rename(dictionary("ANC1P"), SAME_ANCESTRY)
    race = {}
    for column in ("RAC2P19", "RAC2P24"):
        race[column] = rename({c: n.removesuffix(" alone") for c, n in dictionary(column).items() if n.endswith(" alone")}, SAME_ANCESTRY)
    allowed = {"HISP": {"B03001"}, "ANC": {"B04006", "B02018"}, "RACE": {"B02018"}}
    parts = [pd.DataFrame({"person": p.index[p.NATIVITY == "2"], "group": "total:Foreign-born"}),
             pd.DataFrame({"person": born.dropna().index, "group": "country:" + born.dropna()})]
    for question, names in (("ANC", p.ANC1P.map(ancestry)), ("ANC", p.ANC2P.map(ancestry)),
                            ("HISP", p.HISP.map(rename(dictionary("HISP"), SAME_ANCESTRY))),
                            ("RACE", p.RAC2P19.map(race["RAC2P19"])), ("RACE", p.RAC2P24.map(race["RAC2P24"]))):
        groups = "ancestry:" + names.dropna()
        groups = groups[groups.map(known).isin(allowed[question])]
        parts.append(pd.DataFrame({"person": groups.index, "group": groups}))
    rows = pd.concat(parts, ignore_index=True)
    return rows[rows.group.isin(known)].drop_duplicates()        # the same ancestry reported twice counts once


def summarise(people, keys):
    """Weighted total and 90% margin for each combination of keys."""
    sums = people.groupby(keys)[WEIGHTS].sum()
    total = sums["PWGTP"].to_numpy(float)
    copies = sums[WEIGHTS[1:]].to_numpy(float)
    error = np.sqrt(4 / 80 * ((copies - total[:, None]) ** 2).sum(axis=1))
    return pd.DataFrame({"estimate": total.round().astype(int), "moe": Z90 * error}, index=sums.index).reset_index()


if __name__ == "__main__":
    db = sqlite3.connect(DB)
    known = {g: source.split()[-1] for g, source in db.execute("SELECT DISTINCT group_id, source FROM measurements")}
    counties = pd.read_csv(REFERENCE / "texas_county_to_puma_area.csv", dtype=str)
    region = {p[-5:]: "R" + r.area_id[1:] for r in counties.itertuples() for p in r.pumas_touching_county.split()}

    people = read_people()
    people["area"] = people.PUMA.map(region)
    assert people.area.notna().all(), "a PUMA is missing from the region table"
    rows = memberships(people, known).merge(pd.concat([people[["area", *WEIGHTS]], answers(people)], axis=1),
                                            left_on="person", right_index=True)
    del people

    results = []
    for area in ("region", "state"):
        data = rows if area == "region" else rows.assign(area="48")
        size = summarise(data, ["area", "group"])
        size = size[(size.estimate >= MIN_COUNT) & (size.moe / Z90 / size.estimate <= MAX_CV)]   # too few answers: no profile
        results.append(size.assign(topic="size", answer="All"))
        data = data.merge(size[["area", "group"]], on=["area", "group"])
        for topic in TOPICS:
            asked = data[data[topic].notna()]
            results.append(summarise(asked, ["area", "group"]).assign(topic=topic, answer="All"))
            results.append(summarise(asked, ["area", "group", topic]).rename(columns={topic: "answer"}).assign(topic=topic))
    profiles = pd.concat(results).rename(columns={"area": "area_id", "group": "group_id"}).assign(period=NOW, source="ACS 5-year PUMS")

    # Check against the published tables. Close is fine; far off means PUMS defines the group
    # differently, so its profile would describe the wrong people and is dropped.
    published = pd.read_sql("SELECT group_id, estimate published FROM measurements WHERE area_id = '48' AND period = ?", db, params=[NOW])
    check = profiles[(profiles.area_id == "48") & (profiles.topic == "size")].merge(published, on="group_id")
    check["off"] = check.estimate / check.published - 1
    good = check[check.off.abs() <= MAX_GAP]
    print("Dropped:", ", ".join(sorted(set(check.group_id) - set(good.group_id))))
    for start in ("total", "country", "ancestry"):
        some = good[good.group_id.str.startswith(start)]
        print(f"{start}: {len(some)} groups kept, typical difference {some.off.abs().median():.1%}")
    profiles = profiles[profiles.group_id.isin(good.group_id)]
    profiles.to_sql("profiles", db, if_exists="replace", index=False)
    db.execute("DROP TABLE IF EXISTS jobs_by_birthplace")
    db.commit()
    print(f"{len(profiles):,} rows, {(profiles.topic == 'size').sum():,} profiles")
