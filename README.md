# Ameroptica

An interactive map of where immigrants in Texas come from and where they live, using US Census data for all 254 counties.

![The default map: foreign-born share by region](docs/map.png)

Search several groups and the areas they share turn striped:

![Vietnam and India on one map](docs/stripes.png)

**See it:** download this repo (Code > Download ZIP), unzip it, and double-click `web/index.html`. Nothing to install.

**Understand it:** read [docs/WALKTHROUGH.md](docs/WALKTHROUGH.md). It goes through every step, why it was done that way, and what to try yourself.

| Folder | What is in it |
|---|---|
| `web/` | The map: a page, styles, and five short JavaScript files |
| `pipeline/` | Python scripts, run in order, that turn Census files into the map's data |
| `reference/` | Which of the 71 regions each county belongs to |
| `tests/` | Checks that the numbers are right |
| `docs/` | [Walkthrough](docs/WALKTHROUGH.md), [every rule and how it was handled](docs/RULES.md), [data dictionary](docs/DATA_DICTIONARY.md) |

## Rebuild the data yourself

You need Python 3.11 or newer. No Census API key is needed. The download is about 200 MB on disk.

```
pip install -r requirements.txt
python pipeline/step1_download.py
python pipeline/step2_build_database.py
python pipeline/step3_profiles_from_pums.py
python pipeline/step4_export_for_web.py
python tests/test_data.py
node tests/test_numbers.js
```

Data: US Census Bureau, American Community Survey 5-year estimates, 2020-2024 and 2015-2019. This project is not endorsed by the Census Bureau. D3 is included under its ISC license (`web/vendor/d3.LICENSE`).
