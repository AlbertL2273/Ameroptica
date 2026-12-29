/* Checks on the arithmetic in web/js/numbers.js. Run: node tests/test_numbers.js */
const assert = require("node:assert"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const web = path.join(__dirname, "..", "web");
const box = { window: {}, module: { exports: {} } };
box.self = box; vm.createContext(box);
box.d3 = require(path.join(web, "vendor", "d3.min.js"));
for (const f of ["data/stats.js", "js/numbers.js"]) vm.runInContext(fs.readFileSync(path.join(web, f), "utf8"), box);
const { sumPairs, cv, share, change, combine, leader, AREAS } = box.module.exports;
const near = (a, b, tolerance = 0.005) => assert.ok(Math.abs(a - b) < tolerance, `${a} is not ${b}`);

// Worked examples from the project notes
near(cv([40, 50]), 0.76);                                    // one county of 40 ± 50 is unreliable
const ten = sumPairs(Array(10).fill([40, 50]));              // ten of them are 400 ± 158
assert.equal(ten[0], 400); near(ten[1], 158.1, 0.1); near(cv(ten), 0.24);
assert.equal(change([800, 250], [500, 200]).clear, false);   // up 300, but the margin is 320
near(change([800, 250], [500, 200]).moe, 320.2, 0.1);
assert.equal(change([900, 100], [500, 100]).clear, true);
assert.equal(change([40, 50], [500, 20]), null);             // too uncertain to compare
near(sumPairs([[0, 14], [0, 20], [100, 30]])[1], Math.sqrt(900 + 400));   // only the largest zero margin counts
near(share([50, 10], [200, 20])[1], Math.sqrt(100 - 0.0625 * 400) / 200, 1e-9);

// Every Texas county combined must equal Texas
const counties = Object.keys(AREAS).filter(id => AREAS[id].level === "county"), all = combine(counties);
assert.equal(all.pop[0], AREAS["48"].pop[0]); assert.equal(all.fb[0], AREAS["48"].fb[0]);
assert.equal(all.income.reduce((n, p) => n + p[0], 0), AREAS["48"].income.reduce((n, p) => n + p[0], 0));
assert.notEqual(leader(AREAS["48"]).name, "Mexico");
console.log("ok  all number checks passed");
