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
| Profile of one nationality or ancestry | Its industries, income, education, poverty, arrival and English | PUMS 2020-2024 | That group's own total | Regions and Texas only |
| Language | Spoken at home, ages 5 and over | C16001 | People aged 5+ | Includes US-born people |
| Education | Highest level, ages 25 and over | B06009 | Own group's total | |
| Income | Individual income brackets | B06010 | Own group's total | Brackets add up across areas; a median would not |
| Poverty | Income against the poverty line | B06012 | Own group's total | |

## Rules when sources or numbers disagree

1. **Show the ACS table named above.** PUMS is used only for the profile of one nationality or ancestry, and as a check.
2. **"Afghan" is in both B04006 and B02018.** Only B02018 is stored.
3. **China, Hong Kong and Taiwan are separate rows.** The combined China row is skipped.
4. **The United Kingdom is one row.** England and Scotland are inside it.
5. **10 countries have no row in the 2015-2019 table**, such as Algeria and Tanzania. With no earlier number, no change is shown.
6. **A region uses the Census's own PUMA figure** when the periods match, otherwise the sum of its counties.

7. **A profile is left out when PUMS and the published table disagree by more than 25%** on how many people the group has in Texas. That removes 16 small groups: people born in Bhutan, Denmark, Grenada, Micronesia and "West Indies", and the Assyrian/Chaldean/Syriac, Bhutanese, British West Indian, Kazakh, Malaysian, New Zealander, Other Arab, Other Subsaharan African, Other West Indian, Taiwanese and Yugoslavian ancestries. They still show on the map.
8. **Each ancestry is found with the question its published table uses**: the Hispanic origin question, the race question or the ancestry question. Mixing them gave wrong sizes, for example more than twice as many Spaniards.

## What each profile topic counts

| Topic | Who is included |
|---|---|
| Industry | People with a civilian job |
| Income | Ages 15 and over. The last bracket is $150k and up |
| Education | Ages 25 and over |
| Poverty | Everyone the Census can work it out for, which leaves out people in dorms and prisons |
| Arrived | Only people born abroad |
| English | Ages 5 and over |

## Special values

| What you see | What it means |
|---|---|
| Hatched, "Not enough data" | CV over 30%, or fewer than 50 people |
| Flat light gray, "None counted" | The survey found nobody. In a small county that is not proof there is nobody |
| `-1` in `stats.js` and `profiles.js` | Some people were counted, but fewer than 50 |
| "at least" | A combined area where one part was hidden |
| "low confidence" | CV over 30%, shown in the panel with its margin |
