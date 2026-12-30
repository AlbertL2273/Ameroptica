# How this map was built

Read this next to the code. Each step says what happens, why, and what to try. The idea to hold on to: **you should be able to take any number on the map and trace it back to the Census.**

```
Census files -> step 1 -> step 2: database -> step 3: profiles -> step 4: small web files -> the map
```

## Step 1. Download the data (`pipeline/step1_download.py`)

The Census API needs a key now, but the same numbers are published as plain files that don't. Each file covers the entire country, so the script reads it line by line and keeps the lines we need.

It finds them by the **GEO_ID**. `0500000US48201` reads as: `050` a county, `48` Texas, `201` Harris. The `48201` part is the **FIPS code**, and it joins everything in this project. Keep FIPS codes as text. As numbers, Alabama's `01` becomes `1` and stops matching.

**Two periods, 2015-2019 and 2020-2024.** They share no survey years, so comparing them is fair. 2018-2022 against 2019-2023 would mostly compare the same answers with themselves.

*Try it:* open `data_raw/B05006_2020-2024.dat` and find the line for your county.

## Step 2. Build the database (`pipeline/step2_build_database.py`)

Census tables are **wide**: one row per county, hundreds of coded columns. Your doc asks for **long** data: one row per county, per country, per period, per source, with its margin of error. That is the `measurements` table:

| area_id | group_id | period | estimate | moe | source |
|---|---|---|---|---|---|
| 48201 | country:India | 2015-2019 | 43518 | 2090 | ACS 5-year B05006 |
| 48201 | country:India | 2020-2024 | 46320 | 3402 | ACS 5-year B05006 |

Three ideas matter here:

- **The primary key** is area + group + period, so the database refuses to store the same fact twice.
- **Countries are matched by name, not column number.** Columns move between years. The 2019 file says "Burma" where 2024 says "Burma (Myanmar)", so there is a small rename list. Miss this and one country's 2019 count gets compared with another's 2024 count, with no error message.
- **Subtotals are skipped.** "Eastern Asia:" already includes Japan. Keeping both would count people twice.

I used **SQLite** instead of PostgreSQL. The SQL is nearly the same, but SQLite is a single file with no server to run. Moving later is mostly loading the same tables.

*Try it:* `sqlite3 data_raw/ameroptica.sqlite` then
```sql
SELECT a.name, m.estimate, m.moe
FROM measurements m JOIN areas a USING (area_id)
WHERE m.group_id = 'country:Vietnam' AND m.period = '2020-2024' AND a.level = 'county'
ORDER BY m.estimate DESC LIMIT 10;
```

### Regions

There are 71. Thirty-eight are large counties on their own, such as Harris, which joins 39 PUMAs. The other 33 are single PUMAs made of whole small counties. This is your "group smaller PUMAs into one county" rule.

For 2020-2024 the Census publishes PUMA totals, so regions use those, which gives a better margin of error than adding counties up. PUMA borders were different in 2015-2019, so there the counties are added.

### Margins of error

Every estimate comes from a survey. `46,320 ± 3,402` means the true number is probably between about 42,900 and 49,700.

- **How shaky is it?** CV = (margin / 1.645) / estimate. Over 30% is drawn as "not enough data".
- **Adding areas:** square the margins, add, take the square root. The errors partly cancel. Ten counties of 40 ± 50 become 400 ± 158, so the CV falls from 76% to 24%.
- **Did it really change?** Only if the change is bigger than its own margin.

## Step 3. A profile of each group (`pipeline/step3_profiles_from_pums.py`)

Search Vietnam, click a county, and the panel describes only people born in Vietnam: their industries, income, education, poverty, arrival and English. No published table has that by area. **PUMS** does, because it is the survey itself: one row per anonymous person. Two rules: add up the weight `PWGTP` instead of counting rows, and get the margin by repeating the sum with 80 spare weights.

The smallest area in PUMS is a PUMA. A small county therefore shows its region's profile, and says so.

This step had a trap. Counting "Spaniard" from the ancestry question gave more than twice the published number, because the published table uses the Hispanic origin question. Each ancestry now uses its own table's question. A group still more than 25% off is left out.

Checking one source against another: PUMS gives 5,285,758 foreign-born Texans and the published table 5,302,466, a difference of 0.3%.

## Step 4. Export for the website (`pipeline/step4_export_for_web.py`)

A web page can't open the database, so this writes three files: `stats.js` (numbers), `profiles.js` (step 3) and `shapes.js` (outlines). Counts under 50 for a country, ancestry or language, and for any answer in a profile, are removed here, so they never reach the website.

**City boundaries are whole counties.** A county belongs to a city if at least a quarter of the city's land is in it, so the outline always follows the map's borders. City counties in the same metro area are joined into one shape, so Dallas, Tarrant and Collin have one outline with no lines between them. Midland and Odessa are different metro areas, so each keeps its own.

The script also stops with an error if any county shape has no matching numbers. That is the most common silent failure in map projects.

## Step 5. The map (`web/js/`)

| File | Its one job |
|---|---|
| `numbers.js` | All arithmetic: sums, margins, shares, change. **Read this one closely.** |
| `colors.js` | Turns a number into a color, and draws the key |
| `map.js` | Draws shapes, stripes and circles, fades regions into counties |
| `panel.js` | The statistics at the side |
| `main.js` | Remembers your choices and redraws |

Everything runs from one object called `state`. Each click changes it, then `draw()` redraws. If something looks wrong, check `state` first: open the browser console and type `state`.

The function `look()` in `main.js` decides how one area appears. The map, the hover box and the table all use it, so they can't disagree. The hover box gets a short sentence (`tip`); the table gets the version with every margin (`text`).

**Why counties used to pop in, and don't now.** The fade happened over a short stretch of zoom, and lines and colors changed together. Now the county lines come in first (1.1x to 2.6x zoom) and the colors change slowly behind them (1.4x to 4.2x). Clicks switch from regions to counties at 2.8x.

**Double-click to go closer.** `focusOn()` in `map.js` takes the box around a shape and works out the zoom that puts it in the middle. A region of several counties opens as far as it fits on screen, so its counties fade in. The two widest regions, in West Texas, stop before the fade is finished.

**Several groups on one map.** Where two or more groups have a reliable number, the area is striped, one color each. The shade of a stripe is that group's share; the width means nothing. A plain color means only one group is reliable there. The others may still live there in numbers too small or uncertain to draw, and the tooltip says so.

**Reading the income histogram.** The Census brackets have different widths, so the **area** of a bar is the share of people, not its height. Otherwise "$100k to $150k" would look big just for being wide.

**Lighter is less, darker is more**, in dark and light mode alike. Dark mode still has its own shades in `RAMPS`: the darkest one has to stand out from a black page.

**Why the two color scales differ.** Texas regions run from 2.8% to 30.5% foreign-born, so the default scale stops at 30%. On 0-100% nearly everything would be the same pale blue. A searched group uses stops at 0, 1, 3, 10, 30 and 100%, where each step is about triple the last.

*Try it:* change `SHARE_MAX` in `colors.js` from `0.30` to `1`, reload, and see your "messy or useless" worry happen.

## Step 6. Check it (`tests/`)

- The 254 counties add up exactly to Texas, for every group in both periods.
- Every region equals the counties inside it.
- Joining Harris's 39 PUMAs gives back Harris County.
- All countries add up to all immigrants.
- Each profile's answers add up to everyone asked, and its size is close to the published count.
- The worked examples above give the same answers in the map's code.

The clicks were also tested in a real browser: search, compare, zoom, box select, nation view and settings.

## What the data showed

- **Regions fix the default map.** All 71 regions have a reliable foreign-born share, against 213 of 254 counties.
- **Regions do not rescue small groups.** Vietnam is reliable in 27 counties and only 26 regions, because its community is concentrated in big counties that already stand alone. Much of the map stays hatched when you search one country. That is the honest picture.
- **Growth is uneven.** Of 71 regions, 28 clearly gained immigrants, 6 clearly lost, and 37 changed too little to tell.

## Known limits

- Hidden counts can sometimes be worked out by subtraction, and the Census publishes them anyway. The rule makes this map a poor tool for targeting small groups; it does not make the numbers secret.
- A combined margin of error is an approximation. It ignores that neighboring estimates can be related.
- Only Texas has regions and counties. Other states show state totals.
