# Every rule from the Google Docs, and what happened to it

Where the tabs disagreed, the **Specifics** tab won because it was edited last.

## Changes you asked for next

| Older version | Rule now | Good to know |
|---|---|---|
| Brighter meant more in dark mode | Lighter is less, darker is more, in both modes | "None counted" is now light gray, because zero is the least. "Not enough data" keeps its dark hatching, so it is not read as a high number |
| Solid yellow city lines (purple in light mode) | Thin off-white dots | A faint dark line sits under the dots, or they would vanish on pale counties |

## Changes you asked for later on December 29, 2026

| Older version | Rule now | Good to know |
|---|---|---|
| Each city's counties had their own outline | City counties in the same metro area share one outline | Dallas, Tarrant and Collin are now one shape. Midland and Odessa are different metro areas, so they stay separate |
| Hover box with small gray lines | The first mockup's hover box: name, metro area, one sentence, and a dashed line around the metro area | A percentage's own margin moved to the side panel and the table. The count keeps its margin in the box |
| Double-click did nothing | In Nation view it opens a state. In Texas it zooms to a region or county | Only Texas has regions and counties. Other states zoom in and show state totals |

## Changes you asked for on December 29, 2026

These replace the older rules in the Google Docs.

| Older rule or version | Rule now | Good to know |
|---|---|---|
| Neon city boundaries on the real city limits | Not neon, and drawn along whole counties | A county counts if at least a quarter of the city's land is in it, so an outline can be much bigger than the city |
| Up and down arrows on the change map | Color only | "Up" and "Down" stay as words in the text |
| Income as bars | A histogram | Under "Show advanced info" |
| Counties appeared suddenly while zooming | Lines first, then colors, slowly | |
| "Show Texas as" regions or whole state | Also counties | More counties than regions are hatched, because small counts are less certain |
| A search still listed other groups in the panel | Only the searched groups | Small counties show their region's jobs and income. 16 small groups have none, listed in the [data dictionary](DATA_DICTIONARY.md) |
| One map per group, side by side | One map with stripes | Stripes appear only where at least two groups have reliable numbers |

## Conflicts I had to settle

| Conflict | What I did | Easy to change? |
|---|---|---|
| "Don't consider metro line info" vs. "hovering shows the metro area" | Metro is a name in the hover box and panel, plus a dashed outline while hovering, as in the first mockup. No metro statistics. | Yes |
| Several groups in different colors with separate keys vs. "overlapping colors turn muddy, use side-by-side maps" | One map with stripes where more than one group lives, as you asked in round 2. Stripes keep colors apart, so they never blend. Up to 4 groups. | Harder |
| Dragging moves the map vs. dragging selects areas | Drag moves. Shift+drag, or the Select area button, selects. | Yes |
| "Search is countries only" vs. the Ancestry/Country setting | The search bar follows the setting. It never searches counties; the Table button lists places. | Yes |
| 24 planning regions vs. PUMA regions | PUMA regions (71). | Harder |
| Two map choices (percentage, increase/decrease) vs. four in Key Info | All four are in Settings. | Yes |
| "Brighter means more" vs. "white for no change" | You later flipped the first one: lighter is less. White for no change now fits it. | Yes |
| Red and green vs. people who can't tell them apart | Kept red and green. The arrows were removed at your request, so for color-blind readers the tooltip, panel and table say "Up" or "Down" in words. | Yes |

## Map

| Rule | Status |
|---|---|
| Black background, dark mode by default | Done |
| Start with regions, fade into counties while zooming | Done, slowly between 1.1x and 4.2x zoom |
| Log-style scale for searched groups | Done |
| Smooth gradient, 0% left, 100% right | Done. The default map stops at 30%+, as the doc's later note asks |
| Default is foreign-born percentage | Done |
| Data years shown | Done |
| Thin pale borders, only major cities labeled | Done |
| Hatch unreliable areas, "not enough data" has its own look | Done. "None counted" looks different again |

## Mechanics

| Rule | Status |
|---|---|
| Shift+drag to combine areas | Done, plus Shift+click. An area counts if its middle is in the box |
| Click a region or county for its stats | Done, one click |
| Open state / Nation view button | Done. **Only Texas opens**; other states show state totals |
| Hover: name, metro, current value with margin | Done. On a phone, tapping shows the same box and fills the panel |
| Search says "not reported separately" | Done, for example Rwanda |

## Side panel

| Rule | Status |
|---|---|
| Birth country, foreign-born share, population, arrival period | Done |
| Main industries, labeled as everyone's | Done |
| Advanced toggle: language, ancestry, education, income, poverty | Done |
| Industries by country of birth | Done, by region |
| A searched group shows only its own information | Done, for countries and ancestries: industries, arrival, income, education, poverty, English |
| Income as a histogram | Done. Brackets are not equally wide, so the area of a bar shows the share. Education and poverty are columns or bars, because their answers have no width |
| Count and margin beside every percentage | Done. For charts, open "Numbers and margins" or hover |

## Settings, top right

Regions/Counties/Whole state, Dark/Light, City boundaries, Ancestry/Country and Map are all there with your defaults. City boundaries start off. They are off-white dots instead of neon, and follow whole counties.

## Data rules

| Rule | Status |
|---|---|
| One row per place, country, period and source, with margin | Done |
| Growth only between periods that don't overlap | Done |
| Growth shown only when bigger than its margin | Done |
| Refugees counted as immigrants, undocumented ignored | Done, and stated in the panel |
| Hide very small counts | Done at **under 50**. The doc left this number open, so please confirm it |
| Public or private | The repo is public, so these files are too. No website has been turned on |

## Not included

- **Prediction model:** Phase 2 in your doc.
- **County data for other states:** the doc says Texas first.
- **Double-click to select:** one click selects, as Key Info suggests. Double-click zooms in.
- **Tools on the "Claude" tab** (design skills, Figma, Ponytail, Graphify): not installed. Playwright was used for browser testing.
