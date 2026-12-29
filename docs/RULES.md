# Every rule from the Google Docs, and what happened to it

Where the tabs disagreed, the **Specifics** tab won because it was edited last.

## Conflicts I had to settle

| Conflict | What I did | Easy to change? |
|---|---|---|
| "Don't consider metro line info" vs. "hovering shows the metro area" | Metro is a name in the tooltip and panel only. No metro statistics or borders. | Yes |
| Several groups in different colors with separate keys vs. "overlapping colors turn muddy, use side-by-side maps" | Both: side-by-side maps, each with its own color and key, on the same scale. Up to 4. | Harder |
| Dragging moves the map vs. dragging selects areas | Drag moves. Shift+drag, or the Select area button, selects. | Yes |
| "Search is countries only" vs. the Ancestry/Country setting | The search bar follows the setting. It never searches counties; the Table button lists places. | Yes |
| 24 planning regions vs. PUMA regions | PUMA regions (71). | Harder |
| Two map choices (percentage, increase/decrease) vs. four in Key Info | All four are in Settings. | Yes |
| "Brighter means more" vs. "white for no change" | Applies to percentages. The change map runs red, white, green, so white is the middle there. | Yes |
| Red and green vs. people who can't tell them apart | Kept red and green, and added arrows. | Yes |

## Map

| Rule | Status |
|---|---|
| Black background, dark mode by default | Done |
| Start with regions, fade into counties while zooming | Done, between 2x and 3x zoom |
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
| Hover: name, metro, current value with margin | Done. On a phone, tapping opens the panel |
| Search says "not reported separately" | Done, for example Rwanda |

## Side panel

| Rule | Status |
|---|---|
| Birth country, foreign-born share, population, arrival period | Done |
| Main industries, labeled as everyone's | Done |
| Advanced toggle: language, ancestry, education, income, poverty | Done |
| Industries by country of birth | Done, by region |
| Income as a histogram | Done with the Census brackets, which are not equally wide |
| Count and margin beside every percentage | Done. In the income, education and poverty charts the count appears on hover |

## Settings, top right

State/Region, Dark/Light, City boundaries (neon), Ancestry/Country and Map are all there with your defaults. City boundaries start off.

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
- **Double-click to select:** replaced by one click, as Key Info suggests.
- **Tools on the "Claude" tab** (design skills, Figma, Ponytail, Graphify): not installed. Playwright was used for browser testing.
