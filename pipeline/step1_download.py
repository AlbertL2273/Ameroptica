"""STEP 1: download the raw Census files.

The Census API now needs a key, but the same ACS numbers are also published as plain
files with no key. Each file covers the whole country, so we read it line by line
and keep only the lines we need: US states, Texas counties and Texas PUMAs.

Run:  python pipeline/step1_download.py
"""
import re
import urllib.request

from config import BEFORE, NOW, RAW, STATE, TABLES_BEFORE, TABLES_NOW

SITE = "https://www2.census.gov/"
ACS = SITE + "programs-surveys/acs/summary_file/"
FOLDER = {
    NOW: ACS + "2024/table-based-SF/data/5YRData/acsdt5y2024-{}.dat",
    BEFORE: ACS + "2019/prototype/5YRData/acsdt5y2019-{}.dat",
}

# A GEO_ID looks like 0500000US48201 = [050 county][00 all of it][00]US[48 Texas][201 Harris]
KEEP = re.compile(
    r"^(0400000US\d{2}"              # 040 = a state
    rf"|0500000US{STATE}\d{{3}}"     # 050 = a county, only in Texas
    rf"|795....US{STATE}\d{{5}})\|"  # 795 = a PUMA, only in Texas
)

OTHER_FILES = {
    "shells_2024.txt": ACS + "2024/table-based-SF/documentation/ACS20245YR_Table_Shells.txt",
    "shells_2019.csv": ACS + "2019/prototype/ACS2019_Table_Shells.csv",
    "metros_2023.xlsx": SITE + "programs-surveys/metro-micro/geographies/reference-files/2023/delineation-files/list1_2023.xlsx",
    "counties.zip": SITE + "geo/tiger/GENZ2024/shp/cb_2024_us_county_5m.zip",
    "states.zip": SITE + "geo/tiger/GENZ2024/shp/cb_2024_us_state_20m.zip",
    "cities.zip": SITE + "geo/tiger/GENZ2024/shp/cb_2024_48_place_500k.zip",
    "pums_texas.zip": SITE + "programs-surveys/acs/data/pums/2024/5-Year/csv_ptx.zip",
    "pums_dictionary.csv": SITE + "programs-surveys/acs/tech_docs/pums/data_dict/PUMS_Data_Dictionary_2020-2024.csv",
}


def save(url, path, keep=None):
    if path.exists():
        print("already have", path.name)
        return
    partial = path.with_suffix(path.suffix + ".partial")
    with urllib.request.urlopen(url, timeout=120) as response, open(partial, "wb") as out:
        if keep is None:
            while chunk := response.read(1 << 20):
                out.write(chunk)
        else:
            out.write(response.readline())                      # the header line
            for line in response:
                if keep.match(line.decode("utf-8", "replace")):
                    out.write(line)
    partial.rename(path)                                         # only a finished file gets its real name
    print("saved", path.name, f"{path.stat().st_size / 1e6:.1f} MB")


if __name__ == "__main__":
    RAW.mkdir(exist_ok=True)
    for name, url in OTHER_FILES.items():
        save(url, RAW / name)
    for period, tables in ((NOW, TABLES_NOW), (BEFORE, TABLES_BEFORE)):
        for table in tables:
            save(FOLDER[period].format(table.lower()), RAW / f"{table}_{period}.dat", KEEP)
