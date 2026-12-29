/* COLORS: turns a number into a color, and draws the key that explains it. */

const DARK = () => document.documentElement.dataset.theme === "dark";

/* Each ramp is [near zero, middle, highest]. In dark mode brighter means more; light mode flips it. */
const RAMPS = {
  blue:    { dark: ["#10233c", "#2b7fdc", "#d6e9ff"], light: ["#e4effc", "#4b97ea", "#0c3a78"] },
  orange:  { dark: ["#351a0c", "#e06a24", "#ffe3d0"], light: ["#fdebdf", "#ef8143", "#7d2f05"] },
  aqua:    { dark: ["#06291f", "#0ba386", "#cdfff1"], light: ["#ddf6ef", "#17b494", "#034f40"] },
  magenta: { dark: ["#391226", "#d9508c", "#ffdcea"], light: ["#fde6ef", "#e9699f", "#7d1747"] },
  yellow:  { dark: ["#2f2205", "#c58a0c", "#fff0c4"], light: ["#fcf1d6", "#dd9d14", "#6a4600"] },
};
const GROUP_RAMPS = ["orange", "aqua", "magenta", "yellow"];     // blue stays with "all immigrants"

/* Default map: Texas regions run from about 3% to 31%, so the scale stops at 30%. */
const SHARE_MAX = 0.30;
/* Searched group: log-style. Each step is roughly 3 times the last, blended smoothly between. */
const LOG_STOPS = [0, 0.01, 0.03, 0.10, 0.30, 1];

const blend = name => d3.piecewise(d3.interpolateLab, RAMPS[name][DARK() ? "dark" : "light"]);
const shareColor = p => blend("blue")(Math.min(1, p / SHARE_MAX));
const logPosition = d3.scaleLinear().domain(LOG_STOPS).range(LOG_STOPS.map((_, i) => i / (LOG_STOPS.length - 1))).clamp(true);
const groupColor = (p, ramp) => blend(ramp)(logPosition(p));

/* Increase or decrease: red, white, green as the doc asks. White on a white page would vanish,
   so light mode uses gray in the middle. Arrows on the map repeat the direction for anyone
   who can't tell red from green. */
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
const noneColor = () => (DARK() ? "#191919" : "#f3f3f3");

function gradientKey(color, ticks) {
  const stops = d3.range(0, 1.0001, 0.05).map(t => `${color(t)} ${(t * 100).toFixed(0)}%`).join(",");
  return `<div class="bar" style="background:linear-gradient(90deg,${stops})"></div>
    <div class="ticks">${ticks.map(([t, label]) => `<span style="left:${t * 100}%">${label}</span>`).join("")}</div>`;
}
const swatch = (style, label) => `<div class="row"><i class="sw ${style.startsWith("#") ? "" : style}"${style.startsWith("#") ? ` style="background:${style}"` : ""}></i>${label}</div>`;

/* The key for one map pane. `view` comes from main.js. */
function keyHtml(view, group) {
  const unsure = swatch("hatched", "Not enough data");
  if (view.kind === "change") {
    const lim = view.limit * 100;
    return `<b>${group ? "People born in " + group.name : "Foreign-born population"}, change since ${STATS.before}</b>` +
      gradientKey(t => changeColor((t * 2 - 1) * view.limit, view.limit), [[0, `−${lim}%`], [0.5, "0"], [1, `+${lim}%`]]) +
      swatch(changeEnds()[1], "No clear change") + unsure;
  }
  if (view.kind === "circles")
    return `<b>${group ? groupPhrase(group) : "Immigrants"}, number of people</b><div class="row">Circle area shows the count. Biggest circle: ${num(view.biggest)}</div>
      <div class="row"><i class="sw ring"></i>Uncertain count</div>`;
  if (view.kind === "leader")
    return `<b>Largest group besides Mexico</b>` + LEADERS.map(n => swatch(leaderColor(n), n)).join("") +
      swatch(leaderColor(""), "Another country") + unsure;
  if (view.kind === "group")
    return `<b>${groupPhrase(group)}, share of ${group.kind === "country" ? "immigrants" : "all residents"}</b>` +
      gradientKey(t => blend(group.ramp)(t), LOG_STOPS.map((s, i) => [i / (LOG_STOPS.length - 1), s * 100 + "%"])) +
      swatch("none", "None counted") + unsure;
  return `<b>Foreign-born share of population</b>` +
    gradientKey(t => blend("blue")(t), [[0, "0%"], [1 / 3, "10%"], [2 / 3, "20%"], [1, "30%+"]]) + unsure;
}
const groupPhrase = g => (g.kind === "country" ? "Born in " + g.name : g.name + " ancestry");
