/* MAIN: remembers what the person chose, and tells the other files to redraw. */

const $ = id => document.getElementById(id);
const state = {
  view: "texas",        // texas | nation
  split: "region",      // region | state   (Settings)
  map: "share",         // share | change | total | leader   (Settings)
  kind: "country",      // country | ancestry   (Settings: what the search bar finds)
  scale: "share",       // share | count   (only when a group is searched)
  cities: false, advanced: false, showAll: false, lasso: false,
  groups: [],           // up to four searched groups, each with its own color
  selected: [],         // ids of the chosen areas, always all from one level
};
let panes = [], zoomNow = d3.zoomIdentity;

const currentLevel = () => state.view === "nation" || state.split === "state" ? "state"
  : zoomNow.k < (FADE[0] + FADE[1]) / 2 ? "region" : "county";

/* Every area a person can pick right now. */
const shapesInView = () => (currentLevel() === "state" && state.view === "texas" ? DRAWN.state.filter(s => s.id === TEXAS) : DRAWN[currentLevel()]);

/* What kind of picture the settings add up to. */
function currentView() {
  if (state.map === "change" && (!state.groups.length || state.kind === "country"))
    return { kind: "change", limit: state.groups.length ? 1 : 0.5 };
  if (state.groups.length) return state.scale === "count" ? circles() : { kind: "group" };
  return state.map === "total" ? circles() : { kind: state.map };
}
const circles = () => ({ kind: "circles", biggest: biggestCircle(currentLevel()) });

/* THE rule book: how one area looks, and what its tooltip says. */
function look(id, group) {
  const area = AREAS[id], view = currentView();
  const v = group ? groupCount(area, group) : area.fb, whole = group ? wholeFor(area, group) : area.pop;
  const words = v === undefined ? "Nobody counted in the survey" : v === HIDDEN ? `Counted, but ${hiddenText}` : null;

  if (view.kind === "change") {
    const before = group ? (area.country_before || {})[group.i] : area.fb_before;
    if (!before) return { fill: NOT_ENOUGH, value: null, text: id !== TEXAS && area.level === "state" ? "No comparison yet for this state" : "Not enough data to compare" };
    const c = Array.isArray(v) && Array.isArray(before) ? change(v, before) : null;
    if (!c) return { fill: NOT_ENOUGH, value: null, text: "Not enough data to compare" };
    const text = c.clear ? `${c.diff > 0 ? "Up" : "Down"} ${pct(c.percent)} ± ${pct(c.percentMoe)}` : `No clear change (${num(c.diff)} ± ${num(c.moe)} people)`;
    return { fill: changeColor(c.clear ? c.percent : 0, view.limit), mark: c.clear ? (c.diff > 0 ? "▲" : "▼") : "", value: c.clear ? c.percent : 0, text };
  }
  if (view.kind === "leader") {
    const best = leader(area);
    if (!best) return { fill: NOT_ENOUGH, value: null, text: "Not enough data to name one" };
    return { fill: leaderColor(best.name), mark: best.name.replace(" (mainland)", ""), value: best.v[0],
             text: `${best.name}: ${withMoe(best.v)}${best.tied ? `. Too close to call against ${best.tied}` : ""}` };
  }
  if (view.kind === "circles") {
    const size = Array.isArray(v) ? Math.sqrt(v[0] / biggestCircle(area.level)) * 46 : 0;
    return { fill: noneColor(), size, unsure: !reliable(v), value: Array.isArray(v) ? v[0] : null, text: words || `${withMoe(v)} people${reliable(v) ? "" : " (uncertain)"}` };
  }
  if (v === undefined || v[0] === 0) return { fill: noneColor(), value: 0, text: "Nobody counted in the survey" };
  if (v === HIDDEN) return { fill: NOT_ENOUGH, value: null, text: words };
  const s = share(v, whole), text = `${shareWithMoe(s)}${group ? "" : " foreign-born"} (${withMoe(v)} people)`;
  if (!reliable(v)) return { fill: NOT_ENOUGH, value: null, text: text + ", not enough data" };
  return { fill: group ? groupColor(s[0], group.ramp) : shareColor(s[0]), value: s[0], text };
}
/* Side-by-side maps share one circle scale, set by the biggest count on any of them. */
const biggestCircle = level => {
  const level2 = level === "county" ? "region" : level, onlyTexas = level === "state" && state.view === "texas";
  const key = level2 + onlyTexas + state.groups.map(g => g.kind + g.i);
  if (circleCache.key !== key) Object.assign(circleCache, { key, value: d3.max((onlyTexas ? [AREAS[TEXAS]] : Object.values(AREAS).filter(a => a.level === level2)),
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
    for (const p of panes) {
      if (p.svg.node() !== e.sourceEvent?.currentTarget) p.svg.property("__zoom", zoomNow);   // keep side-by-side maps in step
      p.place(zoomNow, state);
    }
    if (currentLevel() !== before) $("tip").hidden = true;
    drawButtons();
  });
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
function fly(t) {
  const first = panes[0].svg;
  if (calm) first.call(zoom.transform, t); else first.transition().duration(700).call(zoom.transform, t);
}
const flyBy = k => panes[0].svg.transition().duration(calm ? 0 : 250).call(zoom.scaleBy, k);

/* ---------- drawing ---------- */
let boxing = false;            // true while a selection box is being dragged
const events = {
  hover(e, id, group) {
    if (boxing) return;
    const tip = $("tip"), area = AREAS[id], box = $("stage").getBoundingClientRect();
    tip.innerHTML = `<b>${area.name}</b>${area.metro ? `<span>${area.metro}</span>` : ""}${group ? `<span>${groupPhrase(group)}</span>` : ""}<p>${look(id, group).text}</p>`;
    tip.hidden = false;
    const x = e.clientX - box.left, y = e.clientY - box.top;
    tip.style.left = Math.max(4, x + 16 + tip.offsetWidth > box.width ? x - tip.offsetWidth - 12 : x + 16) + "px";
    tip.style.top = Math.max(4, Math.min(y + 16, box.height - tip.offsetHeight - 6)) + "px";
    for (const p of panes) p.lit.attr("d", OUTLINE[id].d);
  },
  leave() { $("tip").hidden = true; for (const p of panes) p.lit.attr("d", null); },
  click(e, id) { if (e.shiftKey || state.lasso) toggle([id]); else choose(state.selected.length === 1 && state.selected[0] === id ? [] : [id]); },
};

function choose(ids) { state.selected = ids; state.showAll = false; draw(); $("panel").scrollTop = 0; }
/* Add to the selection. Regions contain counties, so mixing levels would count people twice. */
function toggle(ids) {
  const keep = state.selected.filter(id => AREAS[id].level === AREAS[ids[0]].level);
  const next = new Set(keep);
  if (ids.length === 1 && next.has(ids[0])) next.delete(ids[0]); else ids.forEach(id => next.add(id));
  choose([...next]);
}

function buildPanes() {
  $("panes").innerHTML = "";
  $("panes").dataset.count = Math.max(1, state.groups.length);
  panes = (state.groups.length ? state.groups : [null]).map(g => new Pane($("panes"), g, events));
  for (const p of panes) { p.svg.call(zoom).on("dblclick.zoom", null).property("__zoom", zoomNow); addLasso(p); }
}

/* Shift + drag (or the Select area button): pick every area whose middle is inside the box. */
function addLasso(p) {
  let start = null;
  const at = e => d3.pointer(e, p.svg.node());
  p.svg.on("pointerdown.lasso", e => {
    if (!(e.shiftKey || state.lasso) || e.button) return;
    start = at(e); boxing = true; events.leave(); e.preventDefault();
  });
  p.svg.on("pointermove.lasso", e => {
    if (!start) return;
    const [x, y] = at(e);
    p.lassoBox.style("display", null).attr("x", Math.min(x, start[0])).attr("y", Math.min(y, start[1]))
      .attr("width", Math.abs(x - start[0])).attr("height", Math.abs(y - start[1]));
  });
  const end = e => {
    if (!start) return;
    const a = zoomNow.invert(start), b = zoomNow.invert(at(e)), moved = Math.hypot(a[0] - b[0], a[1] - b[1]) * zoomNow.k > 6;
    start = null; boxing = false; p.lassoBox.style("display", "none");
    if (!moved || e.type === "pointercancel") return;
    const inside = shapesInView().filter(({ c }) => c[0] >= Math.min(a[0], b[0]) && c[0] <= Math.max(a[0], b[0]) && c[1] >= Math.min(a[1], b[1]) && c[1] <= Math.max(a[1], b[1]));
    if (inside.length) toggle(inside.map(s => s.id));
    addEventListener("click", stopClick, { capture: true, once: true });     // the drag must not also count as a click
    setTimeout(() => removeEventListener("click", stopClick, { capture: true }), 50);
  };
  p.svg.on("pointerup.lasso", end).on("pointercancel.lasso", end);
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
  for (const p of panes) { p.paint(view, look, state); p.place(zoomNow, state); }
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
  ["split", "Show Texas as", [["region", "Regions"], ["state", "Whole state"]]],
  ["kind", "Search by", [["country", "Country"], ["ancestry", "Ancestry"]]],
  ["cities", "City boundaries", [["true", "On"], ["false", "Off"]]],
  ["theme", "Appearance", [["dark", "Dark"], ["light", "Light"]]],
];
function drawOptions() {
  const now = { ...state, theme: document.documentElement.dataset.theme };
  if (!$("options").children.length)
    $("options").innerHTML = OPTIONS.map(([key, title, list]) => `<h2 id="o-${key}">${title}</h2><div class="seg" role="group" aria-labelledby="o-${key}" data-key="${key}">${
      list.map(([v, t]) => `<button data-v="${v}">${t}</button>`).join("")}</div>`).join("");
  $("options").querySelectorAll(".seg").forEach(s => press(s, now[s.dataset.key]));
}
$("options").onclick = e => {
  const b = e.target.closest("button"); if (!b) return;
  const key = b.parentNode.dataset.key, v = b.dataset.v;
  if (key === "theme") document.documentElement.dataset.theme = v;
  else if (key === "cities") state.cities = v === "true";
  else {
    if (key === "split" && state.split !== v) state.selected = [];
    if (key === "kind" && state.kind !== v) { state.groups = []; state.kind = v; buildPanes(); }
    /* These two maps describe all immigrants, so a searched group would contradict them. */
    if (key === "map" && (v === "total" || v === "leader") && state.groups.length) { state.groups = []; buildPanes(); }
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
  $("search").value = ""; closeResults(); buildPanes(); draw();
}
$("search").oninput = searchNow; $("search").onfocus = searchNow;
$("search").onkeydown = e => {
  if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); at = Math.max(0, Math.min(found.length - 1, at + (e.key === "ArrowDown" ? 1 : -1))); mark(); }
  if (e.key === "Enter" && !$("results").hidden) add(found[at]);
  if (e.key === "Escape") closeResults();
};
$("results").onclick = e => { const li = e.target.closest("[role=option]"); if (li) add(found[+li.dataset.i]); };
$("chips").onclick = e => { const b = e.target.closest("button"); if (b) { state.groups.splice(+b.dataset.i, 1); buildPanes(); draw(); } };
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
  const level = currentLevel(), columns = state.groups.length ? state.groups : [null];
  const rows = shapesInView().map(s => ({ id: s.id, name: AREAS[s.id].name, cells: columns.map(g => look(s.id, g)) }))
    .sort((a, b) => (b.cells[0].value ?? -9) - (a.cells[0].value ?? -9));
  $("table").innerHTML = `<button class="clear" data-close>Close</button><h2 id="tableTitle">${{ state: "States", region: "Regions", county: "Counties" }[level]}</h2>
    <p class="foot">${$("years").textContent}. Pick a name to see it on the map.</p>
    <table><thead><tr><th scope="col">Area</th>${columns.map(g => `<th scope="col">${g ? groupPhrase(g) : "Value on the map"}</th>`).join("")}</tr></thead>
    <tbody>${rows.map(r => `<tr><td><button data-id="${r.id}">${r.name}</button></td>${r.cells.map(c => `<td>${c.text}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
  $("table").showModal();
};
$("table").onclick = e => {
  if (e.target.dataset.id) choose([e.target.dataset.id]);
  if (e.target.dataset.id || "close" in e.target.dataset || e.target === $("table")) $("table").close();
};

addEventListener("resize", () => panes.forEach(p => p.place(zoomNow, state)));
buildPanes(); draw();
