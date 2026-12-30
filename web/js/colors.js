/* COLORS: turns a number into a color, and draws the key that explains it. */

const DARK = () => document.documentElement.dataset.look === "dark";

/* Each ramp is [near zero, middle, highest]. Lighter means less and darker means more, in both modes.
   Dark mode has its own shades: the pale end glares less, and the dark end still stands out from black. */
const RAMPS = {
  blue:    { dark: ["#d5e5f8", "#2b7fdc", "#0f3f86"], light: ["#e4effc", "#4b97ea", "#0c3a78"] },
  orange:  { dark: ["#f8dfcf", "#e06a24", "#7f3208"], light: ["#fdebdf", "#ef8143", "#7d2f05"] },
  aqua:    { dark: ["#cdeee5", "#0ba386", "#055646"], light: ["#ddf6ef", "#17b494", "#034f40"] },
  magenta: { dark: ["#f7d9e5", "#d9508c", "#7f1a4a"], light: ["#fde6ef", "#e9699f", "#7d1747"] },
  yellow:  { dark: ["#f5e8c6", "#c58a0c", "#6d4a03"], light: ["#fcf1d6", "#dd9d14", "#6a4600"] },
};
const GROUP_RAMPS = ["orange", "aqua", "magenta", "yellow"];     // blue stays with "all immigrants"

/* Default map: Texas regions run from about 3% to 31%, so the scale stops at 30%. */
const SHARE_MAX = 0.30;
/* Searched group: log-style. Each step is roughly 3 times the last, blended smoothly between. */
const LOG_STOPS = [0, 0.01, 0.03, 0.10, 0.30, 1];

const blend = name => d3.piecewise(d3.interpolateLab, RAMPS[name][DARK() ? "dark" : "light"]);
const shareColor = p => blend("blue")(Math.min(1, p / SHARE_MAX));
const logPosition = d3.scaleLinear().domain(LOG_STOPS).range(LOG_STOPS.map((_, i) => i / (LOG_STOPS.length - 1))).clamp(true);
/* The palest shades of different groups look alike side by side, so stripes start further up the ramp. */
const groupShade = (t, ramp, several) => blend(ramp)(several ? 0.25 + 0.75 * t : t);
const groupColor = (p, ramp, several) => groupShade(logPosition(p), ramp, several);

/* Increase or decrease: red, white, green as the doc asks. White on a white page would vanish,
   so light mode uses gray in the middle. */
const changeEnds = () => (DARK() ? ["#ff4d4d", "#f4f4f4", "#14b866"] : ["#c22525", "#cdcdcd", "#0a7a40"]);
const changeColor = (p, limit) => d3.piecewise(d3.interpolateLab, changeEnds())(0.5 + Math.max(-1, Math.min(1, p / limit)) / 2);

/* The six biggest birth countries in Texas after Mexico keep one fixed color each. */
const LEADERS = ranked(AREAS[TEXAS], "country").filter(g => g.name !== "Mexico").slice(0, 6).map(g => g.name);
const LEADER_COLORS = { dark: ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#9887ef"],
                        light: ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#6a4ce2"] };
const leaderColor = name => {
  const i = LEADERS.indexOf(name);
  return i < 0 ? (DARK() ? "#6b6b6b" : "#a3a3a3") : LEADER_COLORS[DARK() ? "dark" : "light"][i];
};

const NOT_ENOUGH = "url(#hatch)";
/* Nobody counted is the least there can be, so it is a light gray. Under circles the map stays plain. */
const noneColor = () => (DARK() ? "#c4c4c4" : "#f3f3f3");
const plainColor = () => (DARK() ? "#191919" : "#f3f3f3");

function gradientKey(color, ticks) {
  const stops = d3.range(0, 1.0001, 0.05).map(t => `${color(t)} ${(t * 100).toFixed(0)}%`).join(",");
  return `<div class="bar" style="background:linear-gradient(90deg,${stops})"></div>
    ${ticks.length ? `<div class="ticks">${ticks.map(([t, label]) => `<span style="left:${t * 100}%">${label}</span>`).join("")}</div>` : ""}`;
}
const swatch = (style, label) => `<div class="row"><i class="sw ${style.startsWith("#") ? "" : style}"${style.startsWith("#") ? ` style="background:${style}"` : ""}></i>${label}</div>`;

const groupPhrase = g => (g.kind === "country" ? "Born in " + g.name : g.name + " ancestry");
const either = groups => new Intl.ListFormat("en", { type: "disjunction" }).format(groups.map(g => g.name));

/* The key. `view` comes from main.js. */
function keyHtml(view, groups) {
  const unsure = swatch("hatched", "Not enough data"), several = groups.length > 1;
  if (view.kind === "change") {
    const lim = view.limit * 100;
    return `<b>${groups.length ? "People born in " + either(groups) : "Foreign-born population"}, change since ${STATS.before}</b>` +
      gradientKey(t => changeColor((t * 2 - 1) * view.limit, view.limit), [[0, `−${lim}%`], [0.5, "0"], [1, `+${lim}%`]]) +
      swatch(changeEnds()[1], "No clear change") + unsure;
  }
  if (view.kind === "circles")
    return `<b>${groups.length ? "Number of people" : "Number of immigrants"}</b>` +
      groups.map(g => swatch(solid(g.ramp), groupPhrase(g))).join("") +
      `<div class="row">Circle area shows the count. Biggest circle: ${num(view.biggest)}</div><div class="row"><i class="sw ring"></i>Uncertain count</div>`;
  if (view.kind === "leader")
    return `<b>Largest group besides Mexico</b>` + LEADERS.map(n => swatch(leaderColor(n), n)).join("") +
      swatch(leaderColor(""), "Another country") + unsure;
  if (view.kind === "group") {
    const ticks = LOG_STOPS.map((s, i) => [i / (LOG_STOPS.length - 1), s * 100 + "%"]);
    return `<b>${several ? "Share" : groupPhrase(groups[0]) + ", share"} of ${groups[0].kind === "country" ? "immigrants" : "all residents"}</b>` +
      groups.map((g, i) => (several ? `<div class="name">${groupPhrase(g)}</div>` : "") +
        gradientKey(t => groupShade(t, g.ramp, several), i === groups.length - 1 ? ticks : [])).join("") +
      (several ? `<div class="row"><i class="sw" style="background:repeating-linear-gradient(135deg,${groups.map((g, i) => `${solid(g.ramp)} ${i * 4}px ${i * 4 + 4}px`).join(",")})"></i>Stripes: more than one group</div>` : "") +
      swatch(noneColor(), "None counted") + unsure;
  }
  return `<b>Foreign-born share of population</b>` +
    gradientKey(t => blend("blue")(t), [[0, "0%"], [1 / 3, "10%"], [2 / 3, "20%"], [1, "30%+"]]) + unsure;
}
const solid = ramp => RAMPS[ramp][DARK() ? "dark" : "light"][1];
