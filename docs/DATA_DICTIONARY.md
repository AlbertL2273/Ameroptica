# Data dictionary

One source is chosen for each number. Sources are never averaged.

| Group | Meaning | Source | Compared with | Watch out for |
|---|---|---|---|---|
| Population | Everyone living there | B01003 | | |
| Foreign-born | Not a US citizen at birth | B05002 | Population | Includes refugees |
| Country | Country of birth, 126 named countries or areas | B05006 | Foreign-born | 22 more rows combine small countries ("Other Eastern Africa") |
| Ancestry | What people say their origin is, 160 groups | B04006, B03001, B02018 | Population | Includes US-born people. One person can be in several groups, so never add them up |
| Arrived | When immigrants came to the US | B05005 | Foreign-born | |
| Industry | Where all civilian workers work | C24030 | All workers | Not only immigrants |
| Jobs by birthplace | Industry of workers born in each country | PUMS 2020-2024 | | Regions and Texas only |
| Language | Spoken at home, ages 5 and over | C16001 | People aged 5+ | Includes US-born people |
| Education | Highest level, ages 25 and over | B06009 | Own group's total | |
| Income | Individual income brackets | B06010 | Own group's total | Brackets add up across areas; a median would not |
| Poverty | Income against the poverty line | B06012 | Own group's total | |

## Rules when sources or numbers disagree

1. **Show the ACS table named above.** PUMS is used only for jobs by birthplace, and as a check.
2. **"Afghan" is in both B04006 and B02018.** Only B02018 is stored.
3. **China, Hong Kong and Taiwan are separate rows.** The combined China row is skipped.
4. **The United Kingdom is one row.** England and Scotland are inside it.
5. **10 countries have no row in the 2015-2019 table**, such as Algeria and Tanzania. With no earlier number, no change is shown.
6. **A region uses the Census's own PUMA figure** when the periods match, otherwise the sum of its counties.

## Special values

| What you see | What it means |
|---|---|
| Hatched, "Not enough data" | CV over 30%, or fewer than 50 people |
| Flat dark, "None counted" | The survey found nobody. In a small county that is not proof there is nobody |
| `-1` in `stats.js` | Some people were counted, but fewer than 50 |
| "at least" | A combined area where one part was hidden |
| "low confidence" | CV over 30%, shown in the panel with its margin |
