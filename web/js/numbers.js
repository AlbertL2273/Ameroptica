/* NUMBERS: every calculation the map shows. No drawing happens in this file.
   A number is always a pair [estimate, margin of error]. */

const STATS = window.AMEROPTICA_STATS;
const AREAS = STATS.areas;
const TEXAS = "48";
const HIDDEN = -1;                     // under 50 people: removed before the data reached this page
const LISTS_WITH_NAMES = new Set(["country", "ancestry", "language", "country_before"]);

/* Margin of error of a sum. Squares are added, then square-rooted, because random errors
   partly cancel. For zero estimates only the largest margin is used once (Census advice). */
function sumPairs(pairs) {
  let total = 0, squares = 0, zero = 0;
  for (const [e, m] of pairs) {
    total += e;
    if (e === 0) zero = Math.max(zero, m); else squares += m * m;
  }
  return [total, Math.sqrt(squares + zero * zero)];
}

/* CV = standard error / estimate. The rule in the doc: over 30% is "not enough data". */
const cv = ([e, m]) => (e ? m / 1.645 / e : Infinity);
const reliable = pair => Array.isArray(pair) && cv(pair) <= STATS.maxCv;

/* A share and its margin. The first formula is the Census one for a part of a whole;
   when it has no answer, the handbook says to add instead of subtract. */
function share([e, m], [whole, wholeMoe]) {
  if (!whole) return null;
  const p = e / whole, inside = m * m - p * p * wholeMoe * wholeMoe;
  return [p, Math.sqrt(inside >= 0 ? inside : m * m + p * p * wholeMoe * wholeMoe) / whole];
}

/* Growth between two periods that do not overlap.
   clear = the change is bigger than its own margin of error, so it is probably real. */
function change(now, before) {
  if (!reliable(now) || !reliable(before)) return null;
  const diff = now[0] - before[0], moe = Math.hypot(now[1], before[1]);
  const ratio = now[0] / before[0];
  return { diff, moe, percent: ratio - 1, percentMoe: Math.hypot(now[1], ratio * before[1]) / before[0],
           clear: Math.abs(diff) > moe };
}

/* Join any number of areas into one. Counts add up; percentages are recalculated from the
   totals later, never averaged. */
function combine(ids) {
  if (ids.length === 1) return { id: ids[0], ids, ...AREAS[ids[0]] };
  const parts = ids.map(id => AREAS[id]);
  const out = { ids, name: `${ids.length} ${parts[0].level === "county" ? "counties" : parts[0].level + "s"} combined`,
                level: parts[0].level, members: parts.map(p => p.name), partial: new Set() };
  for (const key of ["pop", "fb", "pop_before", "fb_before"])
    if (parts.every(p => p[key])) out[key] = sumPairs(parts.map(p => p[key]));
  for (const key of ["country", "ancestry", "language", "country_before"]) {
    out[key] = {};
    for (const i of new Set(parts.flatMap(p => Object.keys(p[key] || {})))) {
      const found = parts.map(p => (p[key] || {})[i]).filter(v => v !== undefined);
      const known = found.filter(Array.isArray);
      if (known.length < found.length) out.partial.add(key + i);    // some counts were hidden
      out[key][i] = known.length ? sumPairs(known) : HIDDEN;
    }
  }
  for (const key of ["arrived", "industry", "education", "income", "poverty"])
    if (parts.every(p => p[key])) out[key] = parts[0][key].map((_, i) => sumPairs(parts.map(p => p[key][i])));
  return out;
}

/* One group in one area: a pair, HIDDEN, or undefined when nobody was counted. */
const groupCount = (area, group) => (area[group.kind] || {})[group.i];

/* Country of birth is compared with all immigrants. Ancestry includes people born in the US,
   so it is compared with everyone who lives there. */
const wholeFor = (area, group) => (group.kind === "country" ? area.fb : area.pop);

/* Countries from biggest to smallest, leaving out combined rows such as "Other Eastern Africa". */
const isCombinedRow = name => /^Other |n\.e\.c\.$/.test(name);
function ranked(area, kind) {
  return Object.entries(area[kind] || {})
    .filter(([i, v]) => Array.isArray(v) && !isCombinedRow(STATS.lists[kind][i]))
    .map(([i, v]) => ({ i: +i, name: STATS.lists[kind][i], v }))
    .sort((a, b) => b.v[0] - a.v[0]);
}

/* Largest group besides Mexico, plus the runner-up when the two can't be told apart. */
function leader(area) {
  const [first, second] = ranked(area, "country").filter(g => g.name !== "Mexico");
  if (!first || !reliable(first.v)) return null;
  const tied = second && first.v[0] - second.v[0] <= Math.hypot(first.v[1], second.v[1]);
  return { ...first, tied: tied ? second.name : null };
}

const num = d3.format(",.0f");
const pct = (p, digits = 1) => (Math.abs(p) * 100).toFixed(digits) + "%";
const withMoe = ([e, m]) => `${num(e)} ± ${num(m)}`;
/* The share and its margin always show the same number of decimals; tiny shares get one more. */
const shareWithMoe = s => (s ? `${pct(s[0], s[0] < 0.01 ? 2 : 1)} ± ${pct(s[1], s[0] < 0.01 ? 2 : 1)}` : "");
if (typeof module !== "undefined") module.exports = { sumPairs, cv, reliable, share, change, combine, leader, ranked, AREAS, STATS };
