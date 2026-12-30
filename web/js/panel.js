/* PANEL: the statistics at the side. It only turns numbers into HTML. */

const LOW = `<span class="low" title="Coefficient of variation over 30%">low confidence</span>`;
const hiddenText = `fewer than ${STATS.minCount}, not shown`;

function bars(items, whole, { limit = 1, ramp = "" } = {}) {
  const top = d3.max(items, d => (d.v[0] + d.v[1]) / whole[0]) || limit;
  return items.map(d => {
    const s = share(d.v, whole), x = v => Math.max(0, Math.min(100, v / top * 100));
    return `<div class="b ${reliable(d.v) ? "" : "faint"} ${ramp}"><span>${d.name}</span><em>${shareWithMoe(s)}</em>
      <div class="t"><i style="width:${x(s[0])}%"></i><u style="left:${x(s[0] - s[1])}%;width:${x(s[0] + s[1]) - x(s[0] - s[1])}%"></u></div>
      <small>${withMoe(d.v)} people${reliable(d.v) ? "" : ", " + LOW}</small></div>`;
  }).join("");
}

function changeText(now, before, what) {
  if (now === HIDDEN || before === HIDDEN || !now || !before) return `Too few ${what} counted to compare with ${STATS.before}.`;
  const c = change(now, before);
  if (!c) return `The counts are too uncertain to compare with ${STATS.before}.`;
  if (!c.clear) return `<b>No clear change</b> since ${STATS.before}. The difference of ${num(Math.abs(c.diff))} is within its margin of ± ${num(c.moe)}.`;
  return `<b class="${c.diff > 0 ? "up" : "down"}">${c.diff > 0 ? "Up" : "Down"} ${pct(c.percent)}</b> (± ${pct(c.percentMoe)}) since ${STATS.before}: ${withMoe(before)} then, ${withMoe(now)} now.`;
}

function groupSection(area, group) {
  const v = groupCount(area, group), partial = area.partial?.has(group.kind + group.i);
  let body;
  if (v === undefined) body = `<p>Nobody counted in the survey. In a small place that does not prove there is nobody.</p>`;
  else if (v === HIDDEN) body = `<p>Some people counted, but ${hiddenText}.</p>`;
  else {
    body = `<p class="huge">${shareWithMoe(share(v, wholeFor(area, group)))}</p>
      <p>of ${group.kind === "country" ? "immigrants" : "all residents"}. That is ${partial ? "at least " : ""}${withMoe(v)} people. ${reliable(v) ? "" : LOW}</p>`;
    if (group.kind === "country") body += `<p>${STATS.newCountries.includes(group.i)
      ? `The Census did not list ${group.name} separately in ${STATS.before}, so there is nothing to compare.`
      : changeText(v, (area.country_before || {})[group.i], "people")}</p>`;
  }
  return `<section class="group"><h3>${groupPhrase(group)}</h3>${body}</section>`;
}

/* A histogram: the width of a bar is its income range and its AREA is the share of people, so a wide
   bracket can't look important only because it is wide. `ends` are the bracket edges in $1,000s. */
function histogram(ends, sets) {
  const w = 330, h = 150, top = 8, last = ends[ends.length - 1], x = v => v / last * w;
  const density = (set, i) => (Array.isArray(set.v[i]) ? set.v[i][0] / set.all[0] / (ends[i + 1] - ends[i]) : 0);
  const max = d3.max(sets, set => d3.max(set.v, (_, i) => density(set, i))) || 1, y = d => top + (h - top) * (1 - d / max);
  const [main, other] = sets;
  const blocks = main.v.map((v, i) => `<g class="bin"><rect class="${reliable(v) ? "" : "faint"}" x="${x(ends[i]) + 0.7}" width="${x(ends[i + 1] - ends[i]) - 1.4}" y="${y(density(main, i))}" height="${h - y(density(main, i))}"/>
    <rect class="hit" x="${x(ends[i])}" width="${x(ends[i + 1] - ends[i])}" y="0" height="${h}"/><title>${main.names[i]}\n${sets.map(s => `${s.label}: ${cell(s.v[i], s.all)}`).join("\n")}</title></g>`).join("");
  const outline = other ? `<path class="outline" d="M0,${h}${other.v.map((_, i) => `V${y(density(other, i))}H${x(ends[i + 1])}`).join("")}V${h}"/>` : "";
  const marks = [0, 25, 50, 75, 100, 150].filter(v => v < last);
  return `<svg class="hist" viewBox="0 0 ${w} ${h + 18}" role="img" aria-label="Income histogram. The numbers are listed below it.">${blocks}${outline}
    <path class="axis" d="M0,${h}H${w}"/>${marks.map(v => `<text x="${x(v)}" y="${h + 14}" text-anchor="${v ? "middle" : "start"}">${v ? `$${v}k` : "$0"}</text>`).join("")}</svg>`;
}
const cell = (v, all) => (v === HIDDEN ? hiddenText : v ? `${shareWithMoe(share(v, all))} (${withMoe(v)} people)` : "nobody counted");

/* Upright columns for answers that have an order but no width, such as education. */
function columns(sets) {
  const max = d3.max(sets, s => d3.max(s.v, v => (Array.isArray(v) ? v[0] / s.all[0] : 0))) || 1;
  return `<div class="cols">${sets[0].names.map((n, i) => `<div><div class="pair">${sets.map((s, j) => `<i class="${j ? "z" : "a"} ${reliable(s.v[i]) ? "" : "faint"}"
    style="height:${Array.isArray(s.v[i]) ? s.v[i][0] / s.all[0] / max * 100 : 0}%" title="${s.label}: ${cell(s.v[i], s.all)}"></i>`).join("")}</div><span>${n}</span></div>`).join("")}</div>`;
}

/* The exact numbers behind a chart, each with its margin and count. */
const numbers = sets => `<details><summary>Numbers and margins</summary>${sets.map(s => (sets.length > 1 ? `<h4>${s.label}</h4>` : "") +
  s.names.map((n, i) => `<div class="n"><span>${n}</span><em>${cell(s.v[i], s.all)}</em></div>`).join("")).join("")}</details>`;
const legend = sets => (sets.length > 1 ? `<p class="legend"><i class="sw a"></i>${sets[0].label} <i class="sw z"></i>${sets[1].label}</p>` : "");

function incomeChart(sets, open) {
  const starts = { "Under $10k": 0 }, names = sets[0].names.slice(1);
  const ends = names.map(n => starts[n] ?? +n.match(/\d+/)[0]).concat(open);
  const none = sets.map(s => `${s.label.toLowerCase().startsWith("us") ? s.label : s.label.toLowerCase()} ${cell(s.v[0], s.all)}`);
  return `<section><h3>Income in the past 12 months</h3>${legend(sets)}
    ${histogram(ends, sets.map(s => ({ ...s, names, v: s.v.slice(1) })))}
    <p class="foot">People aged 15 and over. The bigger the area of a bar, the more people. The last bar has no upper limit and is drawn as if it ended at $${open}k.</p>
    <p class="foot">Not in the chart, because they had no income: ${sets.length > 1 ? none.join("; ") : cell(sets[0].v[0], sets[0].all)}.</p>${numbers(sets)}</section>`;
}

/* Two sets, immigrants and US-born, from a published table. */
const pairOf = (area, key) => ["Foreign-born", "US-born"].map(who => {
  const rows = STATS.lists[key].map((n, i) => [n, area[key][i]]).filter(([n]) => n.startsWith(who + "|"));
  return { label: who === "US-born" ? who : "Immigrants", names: rows.map(([n]) => n.split("|")[1]), v: rows.map(([, v]) => v), all: sumPairs(rows.map(([, v]) => v)) };
}).filter(s => s.all[0]);

/* ---- Profiles of one nationality or ancestry. They exist for regions and Texas, so a county borrows its region's. ---- */
const PROFILES = window.AMEROPTICA_PROFILES;
const profileOf = (id, group) => (PROFILES.areas[id] || {})[group];
function findProfile(area, group) {
  const homes = area.ids.map(id => (AREAS[id].level === "county" ? AREAS[id].region : id));
  if (homes.length === 1) return { profile: profileOf(homes[0], group), home: AREAS[homes[0]], borrowed: AREAS[homes[0]].name !== area.name };
  if (area.level === "county") return { why: "Pick one county, or combine whole regions, to see jobs and income." };
  const found = homes.map(id => profileOf(id, group)).filter(Boolean), profile = {};
  for (const topic of Object.keys(PROFILES.topics)) {
    const parts = found.map(p => p[topic]).filter(p => p && Array.isArray(p[0]));
    if (parts.length) profile[topic] = [sumPairs(parts.map(p => p[0])), PROFILES.topics[topic].map((_, i) => {
      const known = parts.map(p => p[1][i]).filter(Array.isArray);
      return known.length ? sumPairs(known) : parts.some(p => p[1][i] === HIDDEN) ? HIDDEN : 0;
    })];
  }
  return { profile: found.length ? profile : null, home: area, note: `Covers ${found.length} of the ${homes.length} areas you picked. The others had too few survey answers. Hidden counts are left out.` };
}
const setOf = (profile, topic, label) => (profile[topic] && reliable(profile[topic][0]) ? { label, names: PROFILES.topics[topic], v: profile[topic][1], all: profile[topic][0] } : null);

function industryBars(set, ramp) {
  const rows = set.names.map((name, i) => ({ name, v: set.v[i] })).filter(d => Array.isArray(d.v)).sort((a, b) => b.v[0] - a.v[0]).slice(0, 6);
  return rows.length ? bars(rows, set.all, { ramp }) : `<p class="foot">Every industry had ${hiddenText}.</p>`;
}

function profileSections(area, group, state) {
  const { profile, home, borrowed, note, why } = findProfile(area, group.kind + ":" + group.name);
  if (why) return `<p class="foot">${why}</p>`;
  if (!PROFILES.areas[home.id ?? area.ids[0]] && home.level === "state" && area.ids[0] !== TEXAS) return `<p class="foot">Jobs and income are only worked out for Texas so far.</p>`;
  if (!profile) return `<p class="foot">Too few survey answers ${borrowed ? `in the ${home.name}` : "here"} to describe this group's jobs or income.</p>`;
  const label = group.kind === "country" ? "Born in " + group.name : group.name, set = topic => setOf(profile, topic, label);
  const section = (title, topic, draw, foot = "") => { const s = set(topic); return s ? `<section><h3>${title}</h3>${foot && `<p class="foot">${foot}</p>`}${draw(s)}</section>` : ""; };
  const listed = s => bars(s.names.map((name, i) => ({ name, v: s.v[i] })).filter(d => Array.isArray(d.v)), s.all, { ramp: group.ramp });
  const income = set("income");
  return (borrowed ? `<p class="note">Everything below describes this group in the whole <b>${home.name}</b>. The survey records can't be split by county.</p>` : "") +
    (note ? `<p class="note">${note}</p>` : "") +
    section("Industries they work in", "industry", s => industryBars(s, group.ramp), "Share of this group's workers.") +
    section("When they arrived", "arrived", listed, group.kind === "ancestry" ? "Only those born abroad." : "") +
    (state.advanced ? (income ? incomeChart([income], 200) : "") +
      section("Education", "education", s => columns([s]) + numbers([s]), "People aged 25 and over.") +
      section("Poverty", "poverty", listed) +
      section("English", "english", listed, "People aged 5 and over.") : "");
}

const advancedButton = state => `<section><button class="wide" data-do="advanced" aria-expanded="${state.advanced}">${state.advanced ? "Hide" : "Show"} advanced info</button></section>`;
const source = `<p class="foot end">American Community Survey, ${STATS.now} average. Refugees are counted as immigrants. The survey does not record who is undocumented and may miss recent arrivals.</p>`;

function panelHtml(area, state) {
  if (!area) return `<h2>United States</h2><p>Click a state to see its numbers, or double-click to go to it. Texas is the only one with regions and counties so far.</p>`;
  const groups = state.groups, tops = ranked(area, "country"), kind = area.level;
  const title = `<h2>${area.name}</h2><p class="sub">${[
    area.members ? area.members.join(", ") : kind === "region" && area.counties.length > 1 ? area.counties.map(c => AREAS[c].name.replace(" County", "")).join(", ") + " counties" : "",
    area.metro ? "Metro area: " + area.metro : "", kind === "county" && area.region && !area.members && AREAS[area.region].name !== area.name ? "Part of the " + AREAS[area.region].name : ""]
    .filter(Boolean).join("<br>")}</p>`;
  const closed = kind === "state" && !area.ids.includes(TEXAS) ? `<p class="note">Only Texas has regions and counties so far, so this shows state totals.</p>` : "";
  const clear = state.selected.length ? `<button class="clear" data-do="clear">Clear</button>` : "";
  /* A search is on: show the searched groups and nothing about anybody else. */
  if (groups.length) return clear + title + closed + groups.map(g => `<div class="about ${g.ramp}">${groupSection(area, g)}${profileSections(area, g, state)}</div>`).join("") + advancedButton(state) + source;

  const pairs = (list, whole) => list.map((n, i) => ({ name: n, v: area[whole][i] }));
  const work = pairs(STATS.lists.industry, "industry").sort((a, b) => b.v[0] - a.v[0]);
  const arrivals = pairs(STATS.lists.arrived, "arrived");
  const languages = ranked(area, "language").filter(d => d.name !== "Only English");
  const over5 = sumPairs(Object.values(area.language).filter(Array.isArray));
  const all = state.showAll ? tops : tops.slice(0, 5);

  let html = clear + title + closed + `<section><div class="big"><div><b>${shareWithMoe(share(area.fb, area.pop))}</b><span>foreign-born</span></div>
      <div><b>${num(area.fb[0])}</b><span>± ${num(area.fb[1])} immigrants</span></div>
      <div><b>${num(area.pop[0])}</b><span>${area.pop[1] ? "± " + num(area.pop[1]) : ""} residents</span></div></div>
      ${reliable(area.fb) ? "" : `<p>${LOW}: this survey reached too few immigrants here.</p>`}
      ${area.fb_before ? `<p>${changeText(area.fb, area.fb_before, "immigrants")}</p>` : ""}</section>`;
  html += `<section><h3>Largest groups by country of birth</h3><p class="foot">Share of immigrants. The thin line is the margin of error.</p>
      ${bars(all, area.fb) || "<p>No group is large enough to show.</p>"}
      ${tops.length > 5 ? `<button data-do="all">${state.showAll ? "Show top 5" : `Show all ${tops.length}`}</button>` : ""}</section>`;
  if (sumPairs(arrivals.map(d => d.v))[0]) html += `<section><h3>When they arrived</h3>${bars(arrivals, area.fb)}</section>`;
  html += `<section><h3>Main industries</h3><p class="foot">Everyone who works here, not only immigrants.</p>${bars(work.slice(0, 5), sumPairs(work.map(d => d.v)))}</section>`;
  html += advancedButton(state);
  if (state.advanced) {
    const jobs = findProfile(area, "total:Foreign-born"), work2 = jobs.profile && setOf(jobs.profile, "industry", "Immigrants");
    const income = pairOf(area, "income"), school = pairOf(area, "education"), poor = pairOf(area, "poverty");
    html += work2 ? `<section><h3>Industries immigrants work in</h3><p class="foot">${jobs.borrowed ? `For the whole ${jobs.home.name}. ` : ""}Search a country to see its own list.</p>${industryBars(work2, "")}</section>` : "";
    html += income.length ? incomeChart(income, 150) : "";
    html += school.length ? `<section><h3>Education</h3><p class="foot">People aged 25 and over.</p>${legend(school)}${columns(school)}${numbers(school)}</section>` : "";
    html += poor.length ? `<section><h3>Poverty</h3>${legend(poor)}${columns(poor)}${numbers(poor)}</section>` : "";
    html += `<section><h3>Languages besides English</h3><p class="foot">Spoken at home, share of residents aged 5 and over, including US-born.</p>${bars(languages.slice(0, 6), over5)}</section>
    <section><h3>Ancestry</h3><p class="foot">Share of all residents, including US-born. One person can be in several groups, so these don't add up to 100%.</p>${bars(ranked(area, "ancestry").slice(0, 10), area.pop)}</section>`;
  }
  return html + source;
}
