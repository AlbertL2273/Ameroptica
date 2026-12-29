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

/* Immigrants next to US-born, each as a percentage of its own total. */
function paired(area, key) {
  const list = STATS.lists[key], half = who => list.map((n, i) => [n, i]).filter(([n]) => n.startsWith(who + "|"))
    .map(([n, i]) => ({ name: n.split("|")[1], v: area[key][i] }));
  const them = half("Foreign-born"), us = half("US-born");
  const themAll = sumPairs(them.map(d => d.v)), usAll = sumPairs(us.map(d => d.v));
  if (!themAll[0]) return "<p class='foot'>Nobody counted.</p>";
  const top = d3.max([...them.map(d => d.v[0] / themAll[0]), ...us.map(d => d.v[0] / usAll[0])]);
  const line = (d, all, cls) => {
    const s = share(d.v, all);
    return `<div class="pl ${cls} ${reliable(d.v) ? "" : "faint"}"><i style="width:${s[0] / top * 62}%"></i><em title="${withMoe(d.v)} people">${shareWithMoe(s)}</em></div>`;
  };
  return `<p class="legend"><i class="sw a"></i>Immigrants <i class="sw z"></i>US-born</p>` +
    them.map((d, i) => `<div class="p"><span>${d.name}</span><div>${line(d, themAll, "a")}${line(us[i], usAll, "z")}</div></div>`).join("");
}

function changeText(now, before, what) {
  if (now === HIDDEN || before === HIDDEN || !now || !before) return `Too few ${what} counted to compare with ${STATS.before}.`;
  const c = change(now, before);
  if (!c) return `The counts are too uncertain to compare with ${STATS.before}.`;
  if (!c.clear) return `<b>No clear change</b> since ${STATS.before}. The difference of ${num(Math.abs(c.diff))} is within its margin of ± ${num(c.moe)}.`;
  return `<b class="${c.diff > 0 ? "up" : "down"}">${c.diff > 0 ? "▲ Up" : "▼ Down"} ${pct(c.percent)}</b> (± ${pct(c.percentMoe)}) since ${STATS.before}: ${withMoe(before)} then, ${withMoe(now)} now.`;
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
  return `<section class="group ${group.ramp}"><h3>${groupPhrase(group)}</h3>${body}</section>`;
}

/* Jobs by birthplace exist only for regions and states, so a county borrows its region's. */
function jobsSection(area, groups) {
  if (area.ids.length > 1) return `<p class="foot">Pick a single area to see jobs by country of birth.</p>`;
  const home = area.jobs ? area : AREAS[area.region];
  if (!home?.jobs) return `<p class="foot">Only worked out for Texas so far.</p>`;
  const wanted = groups.filter(g => g.kind === "country").map(g => [String(g.i), "Born in " + g.name]);
  const show = wanted.length ? wanted : [["all", "All immigrants"]];
  return (home !== area ? `<p class="foot">Figures for the whole ${home.name}, because the survey records can't be split by county.</p>` : "") +
    show.map(([key, title]) => {
      const rows = (home.jobs[key] || []).slice(0, 6);
      if (!rows.length) return `<h4>${title}</h4><p class="foot">Not enough survey answers here.</p>`;
      const top = rows[0][1];
      return `<h4>${title}</h4>` + rows.map(([i, e, m]) => `<div class="b"><span>${STATS.lists.industry[i]}</span><em>${withMoe([e, m])}</em>
        <div class="t"><i style="width:${e / top * 100}%"></i></div></div>`).join("");
    }).join("");
}

function panelHtml(area, state) {
  if (!area) return `<h2>United States</h2><p>Click a state to see its numbers. Texas is the only one you can open so far.</p>`;
  const groups = state.groups, tops = ranked(area, "country"), kind = area.level;
  const title = `<h2>${area.name}</h2><p class="sub">${[
    area.members ? area.members.join(", ") : kind === "region" && area.counties.length > 1 ? area.counties.map(c => AREAS[c].name.replace(" County", "")).join(", ") + " counties" : "",
    area.metro ? "Metro area: " + area.metro : "", kind === "county" && area.region && !area.members && AREAS[area.region].name !== area.name ? "Part of the " + AREAS[area.region].name : ""]
    .filter(Boolean).join("<br>")}</p>`;
  const clear = state.selected.length ? `<button class="clear" data-do="clear">Clear</button>` : "";
  const pairs = (list, whole) => list.map((n, i) => ({ name: n, v: area[whole][i] }));
  const work = pairs(STATS.lists.industry, "industry").sort((a, b) => b.v[0] - a.v[0]);
  const arrivals = pairs(STATS.lists.arrived, "arrived");
  const languages = ranked(area, "language").filter(d => d.name !== "Only English");
  const over5 = sumPairs(Object.values(area.language).filter(Array.isArray));
  const all = state.showAll ? tops : tops.slice(0, 5);

  let html = clear + title + groups.map(g => groupSection(area, g)).join("");
  html += `<section><div class="big"><div><b>${shareWithMoe(share(area.fb, area.pop))}</b><span>foreign-born</span></div>
      <div><b>${num(area.fb[0])}</b><span>± ${num(area.fb[1])} immigrants</span></div>
      <div><b>${num(area.pop[0])}</b><span>${area.pop[1] ? "± " + num(area.pop[1]) : ""} residents</span></div></div>
      ${reliable(area.fb) ? "" : `<p>${LOW}: this survey reached too few immigrants here.</p>`}
      ${area.fb_before ? `<p>${changeText(area.fb, area.fb_before, "immigrants")}</p>` : ""}</section>`;
  html += `<section><h3>Largest groups by country of birth</h3><p class="foot">Share of immigrants. The thin line is the margin of error.</p>
      ${bars(all, area.fb) || "<p>No group is large enough to show.</p>"}
      ${tops.length > 5 ? `<button data-do="all">${state.showAll ? "Show top 5" : `Show all ${tops.length}`}</button>` : ""}</section>`;
  if (sumPairs(arrivals.map(d => d.v))[0]) html += `<section><h3>When they arrived</h3>${bars(arrivals, area.fb)}</section>`;
  html += `<section><h3>Main industries</h3><p class="foot">Everyone who works here, not only immigrants.</p>${bars(work.slice(0, 5), sumPairs(work.map(d => d.v)))}</section>`;
  html += `<section><button class="wide" data-do="advanced" aria-expanded="${state.advanced}">${state.advanced ? "Hide" : "Show"} advanced info</button></section>`;
  if (state.advanced) html += `
    <section><h3>Industries by country of birth</h3><p class="foot">Workers. Search a country to see its own list.</p>${jobsSection(area, groups)}</section>
    <section><h3>Income in the past 12 months</h3><p class="foot">Each bar is one bracket. Brackets are not equally wide.</p>${paired(area, "income")}</section>
    <section><h3>Education</h3><p class="foot">People aged 25 and over.</p>${paired(area, "education")}</section>
    <section><h3>Poverty</h3>${paired(area, "poverty")}</section>
    <section><h3>Languages besides English</h3><p class="foot">Spoken at home, share of residents aged 5 and over, including US-born.</p>${bars(languages.slice(0, 6), over5)}</section>
    <section><h3>Ancestry</h3><p class="foot">Share of all residents, including US-born. One person can be in several groups, so these don't add up to 100%.</p>${bars(ranked(area, "ancestry").slice(0, 10), area.pop)}</section>`;
  return html + `<p class="foot">American Community Survey, ${STATS.now} average. Refugees are counted as immigrants. The survey does not record who is undocumented and may miss recent arrivals.</p>`;
}
