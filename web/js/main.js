/* MAIN: remembers what the person chose, and tells the other files to redraw. */

const $ = id => document.getElementById(id);
const state = {
  view: "texas",        // texas | nation
  split: "region",      // region | county | state   (Settings)
  map: "share",         // share | change | total | leader   (Settings)
  kind: "country",      // country | ancestry   (Settings: what the search bar finds)
  scale: "share",       // share | count   (only when a group is searched)
  cities: false, advanced: false, showAll: false, lasso: false,
  groups: [],           // up to four searched groups, each with its own color
  selected: [],         // ids of the chosen areas, always all from one level
};
let map, zoomNow = d3.zoomIdentity;

const currentLevel = () => state.view === "nation" || state.split === "state" ? "state"
  : state.split === "county" || zoomNow.k >= SWITCH ? "county" : "region";

/* Every area a person can pick right now. */
const shapesInView = () => (currentLevel() === "state" && state.view === "texas" ? DRAWN.state.filter(s => s.id === TEXAS) : DRAWN[currentLevel()]);

/* What kind of picture the settings add up to. Change over time exists for countries, not ancestries. */
function currentView() {
  if (state.map === "change" && (!state.groups.length || state.kind === "country"))
    return { kind: "change", limit: state.groups.length ? 1 : 0.5 };
  if (state.groups.length ? state.scale === "count" : state.map === "total") return { kind: "circles", biggest: biggestCircle(currentLevel()) };
  return { kind: state.groups.length ? "group" : state.map };
}

/* THE rule book: how one area looks, and what its table row (`text`) and hover box (`tip`) say.
   The hover box is a short sentence. The table and the side panel also give each percentage its margin.
   `fill` is a color, `stripes` a list of colors, `circles` a list of circles, `word` a label. */
function look(id) {
  const area = AREAS[id], view = currentView(), groups = state.groups;
  if (view.kind === "change") return lookChange(area, view, groups);
  if (view.kind === "leader") {
    const best = leader(area);
    if (!best) return { fill: NOT_ENOUGH, value: null, text: "Not enough data to name one", tip: "Not enough data to name one" };
    return { fill: leaderColor(best.name), word: best.name.replace(" (mainland)", ""), value: best.v[0],
             text: `${best.name}: ${withMoe(best.v)}${best.tied ? `. Too close to call against ${best.tied}` : ""}`,
             tip: `${best.name}: ${withMoe(best.v)} people${best.tied ? `<br>Too close to call against ${best.tied}` : ""}` };
  }
  if (view.kind === "circles") {
    const list = groups.length ? groups.map(g => [groupCount(area, g), solid(g.ramp)]) : [[area.fb, solid("blue")]];
    const circles = list.filter(([v]) => Array.isArray(v) && v[0]).map(([v, color]) => ({ color, unsure: !reliable(v), size: Math.sqrt(v[0] / view.biggest) * (list.length > 1 ? 30 : 46) }));
    let x = -d3.sum(circles, c => c.size);                   // several groups: circles stand side by side
    for (const c of circles) { c.shift = x + c.size; x += 2 * c.size; }
    return { fill: plainColor(), circles, value: d3.sum(list, ([v]) => (Array.isArray(v) ? v[0] : 0)),
             text: groups.length ? groupLines(area, groups) : `${withMoe(area.fb)} immigrants${reliable(area.fb) ? "" : " (uncertain)"}`,
             tip: groups.length ? groupTip(area, groups) : `${withMoe(area.fb)} immigrants${doubt(area.fb)}` };
  }
  if (view.kind === "group") {
    const counts = groups.map(g => ({ g, v: groupCount(area, g) })), sure = counts.filter(({ v }) => reliable(v));
    const colors = sure.map(({ g, v }) => groupColor(share(v, wholeFor(area, g))[0], g.ramp, groups.length > 1));
    const text = groupLines(area, groups), tip = groupTip(area, groups), value = d3.sum(sure, ({ g, v }) => share(v, wholeFor(area, g))[0]);
    if (colors.length > 1) return { stripes: colors, value, text, tip };
    if (colors.length) return { fill: colors[0], value, text, tip };
    return counts.every(({ v }) => v === undefined) ? { fill: noneColor(), value: 0, text, tip } : { fill: NOT_ENOUGH, value: null, text, tip };
  }
  const s = share(area.fb, area.pop), text = `${shareWithMoe(s)} foreign-born (${withMoe(area.fb)} people)`;
  const tip = s ? `${short(s[0])} foreign-born (${withMoe(area.fb)})${doubt(area.fb)}` : "Nobody counted";
  if (!reliable(area.fb)) return { fill: area.fb[0] ? NOT_ENOUGH : noneColor(), value: null, text: text + ", not enough data", tip };
  return { fill: shareColor(s[0]), value: s[0], text, tip };
}

/* ---- Words for the hover box ---- */
const short = p => pct(p, p < 0.01 ? 2 : p < 0.1 ? 1 : 0);             // 0.63%, 6.1%, 27%
const doubt = v => (reliable(v) ? "" : "<br>Too uncertain to trust");
const groupTip = (area, groups) => groups.map(g => {
  const v = groupCount(area, g), who = g.kind === "country" ? `born in ${g.name}` : `of ${g.name} ancestry`;
  const s = Array.isArray(v) && share(v, wholeFor(area, g));
  if (groups.length > 1) return `<i style="background:${solid(g.ramp)}"></i>${g.name}: ` +
    (s ? `${short(s[0])} (${withMoe(v)})${reliable(v) ? "" : ", too uncertain"}` : v === HIDDEN ? "fewer than 50, not shown" : "nobody counted");
  return s ? `${withMoe(v)} people ${who}, ${short(s[0])} of ${g.kind === "country" ? "immigrants" : "residents"} here${doubt(v)}`
    : v === HIDDEN ? `Fewer than 50 people ${who}, not shown` : `No one ${who} was counted, but the survey is a sample`;
}).join("<br>");

/* "Houston-Pasadena-The Woodlands metro area". A region of several counties can be only partly in one. */
function whereText(area) {
  if (area.level === "state") return "";
  if (!area.metro) return "Not in a metro area";
  const own = (area.counties || []).map(c => AREAS[c].metro), names = [...new Set(own.filter(Boolean))];
  if (names.length < 2 && own.every(Boolean)) return `${metroName(names[0] || area.metro)} metro area`;
  return `Partly in the ${names.map(metroName).join(" and ")} metro area${names.length > 1 ? "s" : ""}`;
}
const metroName = m => m.replace(/, [A-Z-]+$/, "");

function lookChange(area, view, groups) {
  const nothing = { fill: NOT_ENOUGH, value: null, text: "Not enough data to compare", tip: "Too uncertain to compare" };
  /* Nobody is born in two countries, so several searched countries can be added together. */
  const total = key => {
    if (!groups.length) return area[key === "country" ? "fb" : "fb_before"];
    const counts = groups.map(g => (area[key] || {})[g.i]);
    return counts.includes(HIDDEN) || !counts.some(Array.isArray) ? null : sumPairs(counts.filter(Array.isArray));
  };
  if (groups.some(g => STATS.newCountries.includes(g.i))) return { ...nothing, text: `Not listed separately in ${STATS.before}`, tip: `Not listed separately in ${STATS.before}` };
  const now = total("country"), before = total("country_before"), c = now && before && change(now, before);
  if (!c) return nothing;
  return { fill: changeColor(c.clear ? c.percent : 0, view.limit), value: c.clear ? c.percent : 0,
           text: c.clear ? `${c.diff > 0 ? "Up" : "Down"} ${pct(c.percent)} ± ${pct(c.percentMoe)}` : `No clear change (${num(c.diff)} ± ${num(c.moe)} people)`,
           tip: c.clear ? `${c.diff > 0 ? "Up" : "Down"} ${short(Math.abs(c.percent))} since ${STATS.before}<br>${num(before[0])} then, ${num(now[0])} now` : `No clear change since ${STATS.before}` };
}

/* One line per searched group, for the table. */
const groupLines = (area, groups) => groups.map(g => {
  const v = groupCount(area, g), name = groups.length > 1 ? `<i style="background:${solid(g.ramp)}"></i>${g.name}: ` : "";
  return name + (v === undefined ? "nobody counted" : v === HIDDEN ? hiddenText
    : `${shareWithMoe(share(v, wholeFor(area, g)))} (${withMoe(v)} people)${reliable(v) ? "" : ", not enough data"}`);
}).join("<br>");

/* All circles share one scale, set by the biggest count of any searched group. */
const biggestCircle = level => {
  const from = level === "county" ? "region" : level, onlyTexas = level === "state" && state.view === "texas";
  const key = from + onlyTexas + state.groups.map(g => g.kind + g.i);
  if (circleCache.key !== key) Object.assign(circleCache, { key, value: d3.max(onlyTexas ? [AREAS[TEXAS]] : Object.values(AREAS).filter(a => a.level === from),
    a => d3.max(state.groups.length ? state.groups : [null], g => sizeOf(a, g))) || 1 });
  return circleCache.value;
};
const circleCache = {};
const sizeOf = (area, group) => { const v = group ? groupCount(area, group) : area.fb; return Array.isArray(v) ? v[0] : 0; };

/* ---------- moving around ---------- */
const zoom = d3.zoom().scaleExtent([NATION.k, 24])
  .filter(e => !e.shiftKey && !state.lasso && !e.button)      // Shift + drag belongs to the box select
  .on("zoom", e => {
    const before = currentLevel();
    zoomNow = e.transform;
    map.place(zoomNow, state);
    if (currentLevel() !== before) $("tip").hidden = true;
    drawButtons();
  });
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
function fly(t) {
  if (calm) map.svg.call(zoom.transform, t); else map.svg.transition().duration(700).call(zoom.transform, t);
}
const flyBy = k => map.svg.transition().duration(calm ? 0 : 450).call(zoom.scaleBy, k);

/* ---------- drawing ---------- */
let boxing = false;            // true while a selection box is being dragged
const events = {
  /* The hover box: name, metro area, then one sentence. Its metro area gets a dashed outline. */
  hover(e, id) {
    if (boxing || e.buttons || e.pointerType === "touch") return;
    const tip = showTip(id), box = $("stage").getBoundingClientRect(), x = e.clientX - box.left, y = e.clientY - box.top;
    tip.style.left = Math.max(4, x + 16 + tip.offsetWidth > box.width ? x - tip.offsetWidth - 14 : x + 16) + "px";
    tip.style.top = Math.max(4, y + 18 + tip.offsetHeight > box.height ? y - tip.offsetHeight - 12 : y + 18) + "px";
  },
  leave(e) {
    if (e?.pointerType === "touch") return;                  // on a phone the box stays until the next tap
    $("tip").hidden = true; map.lit.attr("d", null); map.metro.attr("d", null);
  },
  click(e, id) {
    if (e.shiftKey || state.lasso) return toggle([id]);
    if (e.detail > 1) return;                                // the second half of a double-click
    const off = state.selected.length === 1 && state.selected[0] === id;
    choose(off ? [] : [id]);
    if (off) events.leave();
    else if (e.pointerType === "touch") {                    // no hover on a phone, so a tap shows the box in a corner
      const tip = showTip(id), top = $("map").offsetTop, h = map.svg.node().clientHeight, low = e.clientY - map.svg.node().getBoundingClientRect().top > h / 2;
      tip.style.left = "12px"; tip.style.top = (low ? top + 8 : top + h - tip.offsetHeight - 8) + "px";
    }
  },
  /* Double-click: open a state from the US view, or move closer to a region or county. */
  open(e, id) {
    if (e.shiftKey || state.lasso) return;
    events.leave();
    const level = AREAS[id].level;
    if (level === "state" && id === TEXAS) {
      if (state.view === "nation") { state.view = "texas"; choose([]); }
      return fly(d3.zoomIdentity);
    }
    choose([id]);
    /* A region of several counties opens as far as it fits, so its counties fade in.
       A single county stops earlier, to keep its neighbors in sight. */
    const several = level === "region" && AREAS[id].counties.length > 1;
    fly(level === "state" ? focusOn(id, 0.75, 24) : several ? focusOn(id, 0.95, Math.max(COLORS_IN[1], focusOn(id, 0.7, 9).k)) : focusOn(id, 0.4, 9));
  },
};
function showTip(id) {
  const tip = $("tip"), area = AREAS[id], where = whereText(area);
  tip.innerHTML = `<b>${area.name}</b>${where ? where + "<br>" : ""}${look(id).tip}`;
  tip.hidden = false;
  map.lit.attr("d", OUTLINE[id].d);
  map.metro.attr("d", METRO_LINES[area.metro] || null);
  return tip;
}

function choose(ids) { state.selected = ids; state.showAll = false; draw(); $("panel").scrollTop = 0; }
/* Add to the selection. Regions contain counties, so mixing levels would count people twice. */
function toggle(ids) {
  const keep = state.selected.filter(id => AREAS[id].level === AREAS[ids[0]].level);
  const next = new Set(keep);
  if (ids.length === 1 && next.has(ids[0])) next.delete(ids[0]); else ids.forEach(id => next.add(id));
  choose([...next]);
}

/* Shift + drag (or the Select area button): pick every area whose middle is inside the box. */
function addLasso({ svg, box }) {
  let start = null;
  const at = e => d3.pointer(e, svg.node());
  svg.on("pointerdown.lasso", e => {
    if (!(e.shiftKey || state.lasso) || e.button) return;
    start = at(e); boxing = true; events.leave(); e.preventDefault();
  });
  svg.on("pointermove.lasso", e => {
    if (!start) return;
    const [x, y] = at(e);
    box.style("display", null).attr("x", Math.min(x, start[0])).attr("y", Math.min(y, start[1]))
      .attr("width", Math.abs(x - start[0])).attr("height", Math.abs(y - start[1]));
  });
  const end = e => {
    if (!start) return;
    const a = zoomNow.invert(start), b = zoomNow.invert(at(e)), moved = Math.hypot(a[0] - b[0], a[1] - b[1]) * zoomNow.k > 6;
    start = null; boxing = false; box.style("display", "none");
    if (!moved || e.type === "pointercancel") return;
    const between = (v, p, q) => v >= Math.min(p, q) && v <= Math.max(p, q);
    const inside = shapesInView().filter(({ c }) => between(c[0], a[0], b[0]) && between(c[1], a[1], b[1]));
    if (inside.length) toggle(inside.map(s => s.id));
    addEventListener("click", stopClick, { capture: true, once: true });     // the drag must not also count as a click
    setTimeout(() => removeEventListener("click", stopClick, { capture: true }), 50);
  };
  svg.on("pointerup.lasso", end).on("pointercancel.lasso", end);
}
const stopClick = e => e.stopPropagation();

function panelArea() {
  if (state.selected.length) return combine(state.selected);
  return state.view === "nation" ? null : combine([TEXAS]);
}

function drawButtons() {
  const nation = state.view === "nation", pick = state.selected[0];
  $("openState").textContent = nation ? "Open state" : "Nation view";
  $("openState").disabled = nation && pick !== TEXAS;
  $("openState").title = nation && pick !== TEXAS ? "Click Texas first. Other states have no county data yet." : "";
  $("home").textContent = nation ? "Whole US" : "Back to Texas";
  const rest = nation ? NATION : d3.zoomIdentity;
  $("home").disabled = Math.abs(zoomNow.k - rest.k) < 0.01 && Math.hypot(zoomNow.x - rest.x, zoomNow.y - rest.y) < 2;
  $("lasso").setAttribute("aria-pressed", state.lasso);
  $("stage").classList.toggle("lassoing", state.lasso);
}

function draw() {
  const view = currentView();
  map.paint(view, look, state); map.place(zoomNow, state);
  $("panel").innerHTML = panelHtml(panelArea(), state);
  $("years").textContent = view.kind === "change" ? `${STATS.before} compared with ${STATS.now}` : `Data: ${STATS.now} average`;
  $("chips").innerHTML = state.groups.map((g, i) => `<button class="chip ${g.ramp}" data-i="${i}" aria-label="Remove ${g.name}"><i></i>${g.name} ×</button>`).join("");
  $("scale").hidden = !state.groups.length || view.kind === "change";
  press($("scale"), state.scale);
  $("search").placeholder = state.groups.length ? "Add another to compare" : state.kind === "country" ? "Search a country of birth" : "Search an ancestry";
  $("search").setAttribute("aria-label", $("search").placeholder);
  drawOptions(); drawButtons();
}
const press = (box, v) => box.querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", b.dataset.v === String(v)));

/* ---------- settings ---------- */
const OPTIONS = [
  ["map", "Map", [["share", "Immigrant percentage"], ["change", "Increase / decrease"], ["total", "Number of immigrants"], ["leader", "Largest group besides Mexico"]]],
  ["split", "Show Texas as", [["region", "Regions"], ["county", "Counties"], ["state", "Whole state"]]],
  ["kind", "Search by", [["country", "Country"], ["ancestry", "Ancestry"]]],
  ["cities", "City boundaries", [["true", "On"], ["false", "Off"]]],
  ["theme", "Appearance", [["dark", "Dark"], ["light", "Light"]]],
];
function drawOptions() {
  const now = { ...state, theme: document.documentElement.dataset.look };
  if (!$("options").children.length)
    $("options").innerHTML = OPTIONS.map(([key, title, list]) => `<h2 id="o-${key}">${title}</h2><div class="seg" role="group" aria-labelledby="o-${key}" data-key="${key}">${
      list.map(([v, t]) => `<button data-v="${v}">${t}</button>`).join("")}</div>`).join("");
  $("options").querySelectorAll(".seg").forEach(s => press(s, now[s.dataset.key]));
}
$("options").onclick = e => {
  const b = e.target.closest("button"); if (!b) return;
  const key = b.parentNode.dataset.key, v = b.dataset.v;
  if (key === "theme") document.documentElement.dataset.look = v;
  else if (key === "cities") state.cities = v === "true";
  else {
    if (key === "split" && state.split !== v) state.selected = [];
    if (key === "kind" && state.kind !== v) { state.groups = []; state.kind = v; }
    /* These two maps describe all immigrants, so a searched group would contradict them. */
    if (key === "map" && (v === "total" || v === "leader") && state.groups.length) state.groups = [];
    state[key] = v;
  }
  draw();
};
const openOptions = on => { $("options").hidden = !on; $("gear").setAttribute("aria-expanded", on); };
$("gear").onclick = () => openOptions($("options").hidden);
addEventListener("pointerdown", e => { if (!e.target.closest("#settings")) openOptions(false); if (!e.target.closest("#find")) closeResults(); });

/* ---------- search: countries or ancestries, never counties ---------- */
const NOT_LISTED = ["Angola", "Andorra", "Bahrain", "Benin", "Botswana", "Brunei", "Burkina Faso", "Burundi", "Central African Republic", "Chad", "Comoros", "Cyprus", "Djibouti", "Equatorial Guinea", "Estonia", "Eswatini", "Finland", "Gabon", "Gambia", "Guinea", "Guinea-Bissau", "Iceland", "Kosovo", "Kyrgyzstan", "Lesotho", "Libya", "Luxembourg", "Madagascar", "Malawi", "Maldives", "Mali", "Malta", "Mauritania", "Mauritius", "Mongolia", "Montenegro", "Mozambique", "Namibia", "New Zealand", "Niger", "Oman", "Palestine", "Papua New Guinea", "Paraguay", "Qatar", "Rwanda", "Samoa", "Slovenia", "South Sudan", "Suriname", "Tajikistan", "Timor-Leste", "Tonga", "Tunisia", "Turkmenistan", "Zambia"]
  .filter(n => !STATS.lists.country.includes(n));
let found = [], at = 0;
const plain = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
function searchNow() {
  const q = plain($("search").value.trim()), list = STATS.lists[state.kind];
  const texas = AREAS[TEXAS][state.kind];
  found = list.map((name, i) => ({ name, i, v: texas[i] })).filter(d => plain(d.name).includes(q) && !state.groups.some(g => g.i === d.i))
    .sort((a, b) => !plain(a.name).startsWith(q) - !plain(b.name).startsWith(q) || (b.v?.[0] || 0) - (a.v?.[0] || 0)).slice(0, 30);
  const missing = state.kind === "country" && q ? NOT_LISTED.filter(n => plain(n).includes(q)).slice(0, 5) : [];
  at = 0;
  $("results").innerHTML = (state.groups.length >= 4 ? `<li class="none">Four is the most you can compare. Remove one first.</li>`
    : found.map((d, i) => `<li role="option" id="r${i}" data-i="${i}" aria-selected="${i === at}"><span>${d.name}</span><small>${Array.isArray(d.v) ? num(d.v[0]) + " in Texas" : "too few to show"}</small></li>`).join("") +
      missing.map(n => `<li class="none"><span>${n}</span><small>not reported separately, only inside an “Other” row</small></li>`).join(""))
    || `<li class="none">The Census has no ${state.kind === "country" ? "country" : "ancestry"} by that name.</li>`;
  if (state.groups.length >= 4) found = [];
  $("results").hidden = false; $("search").setAttribute("aria-expanded", "true"); mark();
}
function mark() {
  $("results").querySelectorAll("[role=option]").forEach((li, i) => { li.setAttribute("aria-selected", i === at); if (i === at) li.scrollIntoView({ block: "nearest" }); });
  $("search").setAttribute("aria-activedescendant", found.length ? "r" + at : "");
}
function closeResults() { $("results").hidden = true; $("search").setAttribute("aria-expanded", "false"); }
function add(d) {
  if (!d) return;
  const ramp = GROUP_RAMPS.find(r => !state.groups.some(g => g.ramp === r));      // a color stays with its group
  state.groups.push({ kind: state.kind, i: d.i, name: d.name, ramp });
  if (state.map === "total" || state.map === "leader") state.map = "share";
  $("search").value = ""; closeResults(); draw();
}
$("search").oninput = searchNow; $("search").onfocus = searchNow;
$("search").onkeydown = e => {
  if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); at = Math.max(0, Math.min(found.length - 1, at + (e.key === "ArrowDown" ? 1 : -1))); mark(); }
  if (e.key === "Enter" && !$("results").hidden) add(found[at]);
  if (e.key === "Escape") closeResults();
};
$("results").onclick = e => { const li = e.target.closest("[role=option]"); if (li) add(found[+li.dataset.i]); };
$("chips").onclick = e => { const b = e.target.closest("button"); if (b) { state.groups.splice(+b.dataset.i, 1); draw(); } };
$("scale").onclick = e => { const b = e.target.closest("button"); if (b) { state.scale = b.dataset.v; draw(); } };

/* ---------- buttons ---------- */
$("openState").onclick = () => {
  state.view = state.view === "nation" ? "texas" : "nation"; state.selected = [];
  draw(); fly(state.view === "nation" ? NATION : d3.zoomIdentity);
};
$("home").onclick = () => fly(state.view === "nation" ? NATION : d3.zoomIdentity);
$("zoomIn").onclick = () => flyBy(1.7); $("zoomOut").onclick = () => flyBy(1 / 1.7);
$("lasso").onclick = () => { state.lasso = !state.lasso; drawButtons(); };
$("panel").onclick = e => {
  const what = e.target.closest("[data-do]")?.dataset.do;
  if (what === "clear") choose([]);
  if (what === "all") { state.showAll = !state.showAll; draw(); }
  if (what === "advanced") { state.advanced = !state.advanced; draw(); }
};

/* The same numbers as the map, as a table: works with a keyboard and without color. */
$("tableButton").onclick = () => {
  const level = currentLevel();
  const rows = shapesInView().map(s => ({ id: s.id, name: AREAS[s.id].name, ...look(s.id) })).sort((a, b) => (b.value ?? -9) - (a.value ?? -9));
  $("table").innerHTML = `<button class="clear" data-close>Close</button><h2 id="tableTitle">${{ state: "States", region: "Regions", county: "Counties" }[level]}</h2>
    <p class="foot">${$("years").textContent}. Pick a name to see it on the map.</p>
    <table><thead><tr><th scope="col">Area</th><th scope="col">${state.groups.length === 1 ? groupPhrase(state.groups[0]) : "Value on the map"}</th></tr></thead>
    <tbody>${rows.map(r => `<tr><td><button data-id="${r.id}">${r.name}</button></td><td>${r.text}</td></tr>`).join("")}</tbody></table>`;
  $("table").showModal();
};
$("table").onclick = e => {
  if (e.target.dataset.id) choose([e.target.dataset.id]);
  if (e.target.dataset.id || "close" in e.target.dataset || e.target === $("table")) $("table").close();
};

map = new TexasMap($("map"), events);
map.svg.call(zoom).on("dblclick.zoom", null);
addLasso(map);
addEventListener("resize", () => map.place(zoomNow, state));
draw();
setTimeout(() => $("map").classList.add("ready"), 100);      // fades start after the first drawing, so nothing flashes on load
