"""STEP 3: which industries do people born in each country work in?

No published ACS table answers that by county. PUMS can: it is the survey itself, one row per
anonymous person. The smallest place in it is a PUMA, so the answers exist for our 71 regions
and for Texas, never for a small county on its own.

Two rules when using PUMS:
  * Each person stands for many people. Add up the weight PWGTP; never count rows.
  * The margin of error comes from repeating the sum with 80 alternative weights.

Run:  python pipeline/step3_jobs_from_pums.py
"""
import csv
import sqlite3
import zipfile

import numpy as np
import pandas as pd

from config import DB, MAX_CV, MIN_COUNT, NOW, RAW, REFERENCE, Z90

WEIGHTS = ["PWGTP"] + [f"PWGTP{i}" for i in range(1, 81)]

# PUMS spells a few countries differently from table B05006
SAME_COUNTRY = {"Myanmar": "Burma (Myanmar)", "China": "China (mainland)",
                "Democratic Republic of the Congo": "DR Congo", "Congo": "Republic of the Congo",
                "Macedonia": "North Macedonia", "Czech Republic": "Czech Republic and Slovakia",
                "Slovakia": "Czech Republic and Slovakia", "England": "United Kingdom", "Scotland": "United Kingdom",
                "Northern Ireland": "United Kingdom", "United Kingdom, Not Specified": "United Kingdom",
                "Azores Islands": "Portugal"}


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


def summarise(people, keys):
    """Weighted total and 90% margin for each combination of keys."""
    sums = people.groupby(keys)[WEIGHTS].sum()
    total = sums["PWGTP"].to_numpy(float)
    copies = sums[WEIGHTS[1:]].to_numpy(float)
    error = np.sqrt(4 / 80 * ((copies - total[:, None]) ** 2).sum(axis=1))
    return pd.DataFrame({"estimate": total.round().astype(int), "moe": Z90 * error}, index=sums.index).reset_index()


if __name__ == "__main__":
    codes = {c: industry(c, l) for c, l in dictionary("INDP").items() if c.isdigit()}
    born = {c: SAME_COUNTRY.get(n, n) for c, n in dictionary("POBP").items() if c.isdigit()}
    counties = pd.read_csv(REFERENCE / "texas_county_to_puma_area.csv", dtype=str)
    region = {p[-5:]: "R" + r.area_id[1:] for r in counties.itertuples() for p in r.pumas_touching_county.split()}

    text = {c: str for c in ("PUMA", "POBP", "INDP", "ESR", "NATIVITY")}
    parts = []
    with zipfile.ZipFile(RAW / "pums_texas.zip").open("psam_p48.csv") as f:
        for part in pd.read_csv(f, usecols=[*text, *WEIGHTS], chunksize=200_000,
                                dtype={**text, **{w: "int32" for w in WEIGHTS}}):
            parts.append(part[part.NATIVITY == "2"])         # 2 = foreign-born
    people = pd.concat(parts)
    people["region"] = people.PUMA.map(region)
    people["country"] = people.POBP.map(born)
    people["industry"] = people.INDP.map(codes)
    assert people.region.notna().all(), "a PUMA is missing from the region table"
    workers = people[people.ESR.isin(["1", "2"]) & people.industry.notna()]   # civilians with a job

    results = []
    for where in ("region", "state"):
        base = workers.assign(area=workers.region if where == "region" else "48")
        for who in ("All immigrants", "country"):
            data = base.assign(who=base.country if who == "country" else who)
            results.append(summarise(data, ["area", "who", "industry"]))
    jobs = pd.concat(results)
    reliable = (jobs.moe / Z90 / jobs.estimate <= MAX_CV) & (jobs.estimate >= MIN_COUNT)
    print(f"{len(jobs):,} combinations, {reliable.sum():,} reliable enough to keep")

    db = sqlite3.connect(DB)
    known = {r[0] for r in db.execute("SELECT name FROM groups WHERE category='country'")} | {"All immigrants"}
    jobs = jobs[reliable & jobs.who.isin(known)].assign(period=NOW, source="ACS 5-year PUMS")
    jobs.to_sql("jobs_by_birthplace", db, if_exists="replace", index=False)

    # Check against the published table: the two should be close, not identical
    ours = people.PWGTP.sum()
    theirs = db.execute("SELECT estimate FROM measurements WHERE area_id='48' AND group_id='total:Foreign-born' AND period=?",
                        (NOW,)).fetchone()[0]
    print(f"Foreign-born Texans: PUMS {ours:,}  published {theirs:,}  difference {ours / theirs - 1:+.2%}")
    db.commit()
