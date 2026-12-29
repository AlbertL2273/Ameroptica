"""Every setting that shapes the data lives here, so there is one place to look."""
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data_raw"            # downloaded Census files (not saved in git: they are large)
DB = RAW / "ameroptica.sqlite"     # the database (not saved in git: step 2 rebuilds it)
REFERENCE = ROOT / "reference"     # small hand-checked tables (saved in git)
WEB_DATA = ROOT / "web" / "data"   # what the map reads (saved in git)

STATE = "48"                       # Texas. FIPS codes are TEXT: "01" is Alabama, 1 is nothing.

# Two 5-year periods that do NOT overlap, so they can be compared.
NOW, BEFORE = "2020-2024", "2015-2019"

# ACS table -> what it is for
TABLES_NOW = {
    "B01003": "Total population",
    "B05002": "Foreign-born and US-born",
    "B05006": "Country of birth",
    "B05005": "When they arrived",
    "C24030": "Industry of all workers",
    "C16001": "Language spoken at home",
    "B04006": "Ancestry (European, Arab, African, Caribbean...)",
    "B03001": "Ancestry (Hispanic origins)",
    "B02018": "Ancestry (Asian groups)",
    "B06009": "Education by birthplace",
    "B06010": "Income by birthplace",
    "B06012": "Poverty by birthplace",
}
TABLES_BEFORE = ["B01003", "B05002", "B05006"]   # only what Increase/Decrease needs

# Rules from the "Ameroptica" docs
MAX_CV = 0.30      # above this an estimate is "not enough data"
MIN_COUNT = 50     # nationality, ancestry and language counts below this are never exported
Z90 = 1.645        # ACS margins of error are 90% margins: standard error = MOE / 1.645
