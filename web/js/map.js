/* MAP: draws the shapes and handles everything that changes with the zoom. */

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
const CITY = SHAPES.city.map((c, i) => ({ name: c.name, at: projection(c.at), order: i }));
const CITY_LINES = SHAPES.cityCounties.map(f => path(f)).join("");      // big cities, snapped to whole counties

const METRO_LINES = Object.fromEntries(SHAPES.metro.map(f => [f.id, path(f)]));

/* The zoom that puts one shape in the middle and fills `part` of the map with it. */
function focusOn(id, part, most) {
  const [[x0, y0], [x1, y1]] = OUTLINE[id].b, k = Math.min(most, part / Math.max((x1 - x0) / W, (y1 - y0) / H));
  return d3.zoomIdentity.translate(W / 2, H / 2).scale(k).translate(-(x0 + x1) / 2, -(y0 + y1) / 2);
}

/* From regions to counties: county lines appear first, then county colors slowly replace the region's.
   The two stretches overlap, and each starts and ends gently, so there is no moment where it "switches". */
const LINES_IN = [1.1, 2.6], COLORS_IN = [1.4, 4.2];
const ease = ([from, to], k) => { const t = Math.max(0, Math.min(1, (k - from) / (to - from))); return t * t * (3 - 2 * t); };
const SWITCH = (COLORS_IN[0] + COLORS_IN[1]) / 2;       // past this zoom, clicks mean counties
const FAR = new Set(["02", "15"]);      // Alaska and Hawaii are inset boxes next to Texas, so only the US view shows them
const FIRST_CITIES = new Set(["Houston", "San Antonio", "Dallas", "Austin", "El Paso"]);
const NATION = (() => {
  const all = DRAWN.state.map(s => s.b);
  const x0 = d3.min(all, b => b[0][0]), y0 = d3.min(all, b => b[0][1]), x1 = d3.max(all, b => b[1][0]), y1 = d3.max(all, b => b[1][1]);
  /* A little above the middle, so the key does not cover Alaska. */
  const k = 0.95 / Math.max((x1 - x0) / W, (y1 - y0) / H);
  return d3.zoomIdentity.translate(W / 2, H * 0.42).scale(k).translate(-(x0 + x1) / 2, -(y0 + y1) / 2);
})();

const STRIPE = 7;                       // width of one stripe, in screen pixels

class TexasMap {
  constructor(host, events) {
    this.svg = d3.select(host).append("svg").attr("viewBox", `0 0 ${W} ${H}`).attr("role", "img")
      .attr("aria-label", "Map. The Table button lists the same numbers.");
    this.defs = this.svg.append("defs");
    this.defs.html(`<pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse">
      <rect class="hatchBack" width="6" height="6"/><rect class="hatchLine" width="1.6" height="6"/></pattern>`);
    const g = this.g = this.svg.append("g");
    this.layers = {}; this.dots = {}; this.words = {};
    for (const level of LAYERS) {
      this.layers[level] = g.append("g").attr("class", "areas " + level);
      this.layers[level].selectAll("path").data(DRAWN[level]).join("path").attr("d", s => s.d)
        .on("pointermove", (e, s) => events.hover(e, s.id)).on("pointerleave", events.leave)
        .on("click", (e, s) => events.click(e, s.id)).on("dblclick", (e, s) => events.open(e, s.id));
    }
    const lines = (name, d) => g.append("path").attr("class", name).attr("d", d);
    this.countyLines = lines("lines countyLines", DRAWN.county.map(s => s.d).join(""));
    this.regionLines = lines("lines regionLines", DRAWN.region.map(s => s.d).join(""));
    this.cities = g.append("g");
    this.cities.append("path").attr("class", "lines cityBack").attr("d", CITY_LINES);
    this.cities.append("path").attr("class", "lines cityLine").attr("d", CITY_LINES);
    for (const level of LAYERS) {
      this.dots[level] = g.append("g").attr("class", "dots");
      this.words[level] = g.append("g").attr("class", "words");
    }
    /* Outlines cross pale and dark areas, so each has a contrasting line underneath. */
    const both = name => { lines(`lines back ${name}Back`, null); lines("lines " + name, null); return g.selectAll(`.${name}, .${name}Back`); };
    this.names = g.append("g").attr("class", "names");
    this.names.selectAll("text").data(CITY).join("text").text(c => c.name);
    this.picked = both("picked");
    this.metro = both("metro");
    this.lit = both("lit");
    this.box = this.svg.append("rect").attr("class", "box").style("display", "none");
    this.key = d3.select(host).append("div").attr("class", "key");
  }

  /* Give every area its color, stripes, circles or word. `look(id)` is defined in main.js. */
  paint(view, look, state) {
    const stripes = [];
    for (const level of LAYERS) {
      const seen = new Map(DRAWN[level].map(s => [s.id, look(s.id)]));
      for (const [id, l] of seen) if (l.stripes) { stripes.push({ id, level, colors: l.stripes }); l.fill = `url(#stripes-${id})`; }
      this.layers[level].selectAll("path").attr("fill", s => seen.get(s.id).fill);
      const circles = DRAWN[level].flatMap(s => (seen.get(s.id).circles || []).map(c => ({ ...c, c: s.c, id: s.id })))
        .sort((a, b) => b.size - a.size);
      this.dots[level].selectAll("circle").data(circles).join("circle")
        .attr("class", c => (c.unsure ? "unsure" : "")).attr("fill", c => c.color);
      const words = DRAWN[level].map(s => ({ ...s, word: seen.get(s.id).word })).filter(s => s.word);
      this.words[level].selectAll("text").data(words, s => s.id).join("text").text(s => s.word);
    }
    /* One small repeating pattern per striped area, because each has its own shades. */
    this.stripes = this.defs.selectAll(".stripes").data(stripes, s => s.id).join("pattern").attr("class", "stripes")
      .attr("id", s => "stripes-" + s.id).attr("patternUnits", "userSpaceOnUse")
      .attr("width", s => s.colors.length * STRIPE).attr("height", 10)
      .html(s => s.colors.map((c, i) => `<rect x="${i * STRIPE}" width="${STRIPE + 0.3}" height="10" fill="${c}"/>`).join(""));
    this.cities.style("display", state.cities ? null : "none");
    this.picked.attr("d", state.selected.map(id => OUTLINE[id].d).join("") || null);
    this.key.html(keyHtml(view, state.groups));
  }

  /* Everything that depends on the zoom: the fade, and sizes that must stay steady on screen. */
  place(t, state) {
    this.g.attr("transform", t);
    const k = t.k, nation = state.view === "nation", split = nation ? "state" : state.split;
    /* The drawing is stretched to fit its box, so work out how big one screen pixel is. */
    const px = Math.max(W / this.svg.node().clientWidth, H / this.svg.node().clientHeight, 0.5) / k;
    const counties = split === "county" ? 1 : split === "region" ? ease(COLORS_IN, k) : 0;
    /* Regions stay solid underneath while counties fade in on top, so nothing dims halfway. */
    const strength = { state: 1, region: split === "region" ? 1 : 0, county: counties };
    const labels = { state: split === "state" ? 1 : 0, region: split === "region" ? 1 - counties : 0, county: counties };
    const active = currentLevel(), scenery = s => !nation && (s.id !== TEXAS || split !== "state");
    this.layers.state.selectAll("path").style("display", s => (!nation && FAR.has(s.id) ? "none" : null)).classed("scenery", scenery);
    for (const level of LAYERS) {
      this.layers[level].style("opacity", strength[level]).style("pointer-events", level === active ? "auto" : "none");
      this.dots[level].style("opacity", labels[level]).selectAll("circle").attr("r", c => c.size / k)
        .attr("cx", c => c.c[0] + c.shift / k).attr("cy", c => c.c[1]).style("display", c => (level === "state" && scenery(c) ? "none" : null));
      this.words[level].style("opacity", labels[level]).selectAll("text")
        .attr("font-size", 12 * px).attr("x", s => s.c[0]).attr("y", s => s.c[1] + 4 * px)
        .style("display", s => ((s.b[1][0] - s.b[0][0]) / px > s.word.length * 7.2 && (s.b[1][1] - s.b[0][1]) / px > 15 && !(level === "state" && scenery(s)) ? null : "none"));
    }
    this.countyLines.style("opacity", split === "region" ? ease(LINES_IN, k) * 0.55 : 0);
    this.regionLines.style("opacity", split === "region" ? ease(LINES_IN, k) : 0);
    this.defs.select("#hatch").attr("patternTransform", `scale(${px}) rotate(45)`);         // patterns keep their size
    this.stripes?.attr("patternTransform", `scale(${px}) rotate(-45)`);
    const busy = this.words[active].select("text").size() > 0;
    this.names.style("display", nation ? "none" : null).selectAll("text")
      .attr("x", c => c.at[0]).attr("y", c => c.at[1]).attr("font-size", 12.5 * px)
      .style("display", c => ((!busy && FIRST_CITIES.has(c.name)) || (k > 3 && c.order < 16) || k > 4 ? null : "none"));
  }
}
