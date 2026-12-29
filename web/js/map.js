/* MAP: draws the shapes. One Pane is one map; comparing groups makes up to four of them. */

const SHAPES = window.AMEROPTICA_SHAPES;
const W = 900, H = 800;
const texasShape = SHAPES.state.find(f => f.id === TEXAS);
/* One projection for everything, so going from the US to Texas is only a zoom. */
const projection = d3.geoAlbersUsa().fitExtent([[40, 30], [W - 40, H - 30]], texasShape);
const path = d3.geoPath(projection);

/* Work out each outline once and keep it. */
const LAYERS = ["state", "region", "county"];
const DRAWN = {};
for (const level of LAYERS)
  DRAWN[level] = SHAPES[level].map(f => ({ id: f.id, d: path(f), c: roomiest(f), b: path.bounds(f) }));

/* Where to put a label or arrow. The plain center can fall outside a shape (the Amarillo ring has
   two counties cut out of its middle), so try a grid of points and keep the one farthest from any edge. */
function roomiest(f) {
  const rings = f.geometry.coordinates.flat().map(ring => ring.map(projection).filter(Boolean)).filter(r => r.length > 3);
  if (!rings.length) return path.centroid(f);
  const [[x0, y0], [x1, y1]] = path.bounds(f), N = 14;
  const inside = p => rings.filter(r => d3.polygonContains(r, p)).length % 2 === 1;
  const room = p => d3.min(rings, r => d3.min(r, (q, i) => toSegment(p, q, r[(i + 1) % r.length])));
  let best = null, most = 0;
  for (const p of [path.centroid(f), ...d3.cross(d3.range(1, N), d3.range(1, N), (i, j) => [x0 + (x1 - x0) * i / N, y0 + (y1 - y0) * j / N])]) {
    if (!inside(p)) continue;
    const r = room(p) * (best ? 0.85 : 1);          // a small preference for the true center, which comes first
    if (r > most) { most = r; best = p; }
  }
  return best || path.centroid(f);
}
function toSegment([px, py], [ax, ay], [bx, by]) {
  const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}
const OUTLINE = Object.fromEntries(LAYERS.flatMap(l => DRAWN[l]).map(s => [s.id, s]));
const CITY = SHAPES.city.map((f, i) => ({ name: f.id, d: path(f), c: path.centroid(f), order: i }));

/* Regions fade into counties while the zoom goes from 2x to 3x. Halfway, clicks switch over too. */
const FADE = [2, 3];
const FAR = new Set(["02", "15"]);      // Alaska and Hawaii are inset boxes next to Texas, so only the US view shows them
const FIRST_CITIES = new Set(["Houston", "San Antonio", "Dallas", "Austin", "El Paso"]);
const NATION = (() => {
  const all = DRAWN.state.map(s => s.b);
  const x0 = d3.min(all, b => b[0][0]), y0 = d3.min(all, b => b[0][1]), x1 = d3.max(all, b => b[1][0]), y1 = d3.max(all, b => b[1][1]);
  const k = 0.95 / Math.max((x1 - x0) / W, (y1 - y0) / H);
  return d3.zoomIdentity.translate(W / 2, H / 2).scale(k).translate(-(x0 + x1) / 2, -(y0 + y1) / 2);
})();

class Pane {
  constructor(host, group, events) {
    this.group = group;
    this.box = d3.select(host).append("div").attr("class", "pane");
    this.svg = this.box.append("svg").attr("viewBox", `0 0 ${W} ${H}`).attr("role", "img")
      .attr("aria-label", "Map. The Table button lists the same numbers.");
    this.svg.append("defs").html(`<pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <rect class="hatchBack" width="6" height="6"/><rect class="hatchLine" width="1.6" height="6"/></pattern>`);
    const g = this.g = this.svg.append("g");
    this.layers = {}; this.dots = {}; this.marks = {};
    for (const level of LAYERS) {
      this.layers[level] = g.append("g").attr("class", "areas " + level);
      this.layers[level].selectAll("path").data(DRAWN[level]).join("path").attr("d", s => s.d)
        .on("pointermove", (e, s) => events.hover(e, s.id, this.group)).on("pointerleave", events.leave)
        .on("click", (e, s) => events.click(e, s.id));
    }
    g.append("path").attr("class", "regionEdge").attr("d", DRAWN.region.map(s => s.d).join(""));
    this.cities = g.append("g").attr("class", "cities");
    this.cities.selectAll("path").data(CITY).join("path").attr("d", c => c.d);
    for (const level of LAYERS) {
      this.dots[level] = g.append("g").attr("class", "dots");
      this.marks[level] = g.append("g").attr("class", "marks");
    }
    this.names = g.append("g").attr("class", "names");
    this.names.selectAll("text").data(CITY).join("text").text(c => c.name);
    this.picked = g.append("path").attr("class", "picked");
    this.lit = g.append("path").attr("class", "lit");
    this.lassoBox = this.svg.append("rect").attr("class", "lassoBox").style("display", "none");
    this.key = this.box.append("div").attr("class", "key");
  }

  /* Give every area its color, circle or arrow. `look(id, group)` is defined in main.js. */
  paint(view, look, state) {
    for (const level of LAYERS) {
      const seen = new Map(DRAWN[level].map(s => [s.id, look(s.id, this.group)]));
      this.layers[level].selectAll("path").attr("fill", s => seen.get(s.id).fill);
      const circles = view.kind !== "circles" ? [] : DRAWN[level].map(s => ({ ...s, ...seen.get(s.id) })).filter(s => s.size > 0)
        .sort((a, b) => b.size - a.size);
      this.dots[level].selectAll("circle").data(circles, s => s.id).join("circle").order()
        .attr("cx", s => s.c[0]).attr("cy", s => s.c[1]).attr("class", s => (s.unsure ? "unsure" : ""))
        .attr("fill", RAMPS[this.group ? this.group.ramp : "blue"][DARK() ? "dark" : "light"][1]);
      const marks = DRAWN[level].map(s => ({ ...s, mark: seen.get(s.id).mark })).filter(s => s.mark);
      this.marks[level].selectAll("text").data(marks, s => s.id).join("text").text(s => s.mark)
        .attr("class", view.kind === "change" ? "arrow" : "word");
    }
    this.cities.attr("hidden", state.cities ? null : "");
    this.picked.attr("d", state.selected.map(id => OUTLINE[id].d).join("") || null);
    this.key.html(keyHtml(view, this.group));
  }

  /* Everything that depends on the zoom: the fade, and sizes that must stay steady on screen. */
  place(t, state) {
    this.g.attr("transform", t);
    const k = t.k, nation = state.view === "nation";
    /* The drawing is stretched to fit its pane, so work out how big one screen pixel is. */
    const px = Math.max(W / this.svg.node().clientWidth, H / this.svg.node().clientHeight, 0.5) / k;
    const fade = state.split === "state" ? 0 : Math.max(0, Math.min(1, (k - FADE[0]) / (FADE[1] - FADE[0])));
    const wanted = nation ? { state: 1, region: 0, county: 0 }
      : state.split === "state" ? { state: 1, region: 0, county: 0 } : { state: 1, region: 1 - fade, county: fade > 0 ? 1 : 0 };
    /* Regions sit under counties: keep the lower layer solid while the upper one fades in. */
    if (!nation && state.split === "region") { wanted.region = 1; wanted.county = fade; }
    const active = currentLevel();
    for (const level of LAYERS) {
      this.layers[level].style("opacity", wanted[level]).style("pointer-events", level === active ? "auto" : "none")
        .style("display", wanted[level] ? null : "none");
      const shown = level === active;
      this.dots[level].style("display", shown ? null : "none").selectAll("circle").attr("r", s => s.size / k);
      this.marks[level].style("display", shown ? null : "none").selectAll("text")
        .attr("font-size", 12 * px).attr("x", s => s.c[0]).attr("y", s => s.c[1] + 4 * px)
        .style("display", function (s) {
          const need = this.textContent.length > 1 ? this.textContent.length * 7.2 : 13;
          return (s.b[1][0] - s.b[0][0]) / px > need && (s.b[1][1] - s.b[0][1]) / px > 15 ? null : "none";
        });
    }
    this.svg.select("#hatch").attr("patternTransform", `scale(${px}) rotate(45)`);      // stripes keep their size
    /* In the Texas view the neighbors are only scenery. */
    const scenery = s => !nation && (s.id !== TEXAS || state.split === "region");
    this.layers.state.selectAll("path").style("display", s => (!nation && FAR.has(s.id) ? "none" : null)).classed("scenery", scenery);
    this.dots.state.selectAll("circle").style("display", s => (scenery(s) ? "none" : null));
    this.marks.state.selectAll("text").filter(scenery).style("display", "none");
    this.g.select(".regionEdge").style("opacity", nation || state.split === "state" ? 0 : fade);
    const words = this.marks[active].select(".word").size() > 0;
    this.names.style("display", nation ? "none" : null).selectAll("text")
      .attr("x", c => c.c[0]).attr("y", c => c.c[1]).attr("font-size", 12.5 * px)
      .style("display", c => ((!words && FIRST_CITIES.has(c.name)) || (k > 3 && c.order < 16) || k > 4 ? null : "none"));
  }
}
