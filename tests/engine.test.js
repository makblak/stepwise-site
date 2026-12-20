// Checks the engine against UAC's own worked examples (2025 scaling report, section 6.1).
// Run: node tests/engine.test.js
require("../netlify/functions/_lib/data.js");
require("../netlify/functions/_lib/engine.js");
const A = globalThis.ATAR;
const byName = Object.fromEntries(A.courses.map(c => [c.name, c]));
let fails = 0;
const check = (label, got, want, tol) => {
  const ok = Math.abs(got - want) <= tol;
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}: got ${got.toFixed(2)}, UAC ${want} (tolerance ${tol})`);
};

// 1. Aggregate -> ATAR reproduces UAC Table 3.2 points exactly.
check("aggregate 400 -> ATAR (2025)", A.aggToAtar(400, 2025), 94.40, 0.001);
check("aggregate 350 -> ATAR (2025)", A.aggToAtar(350, 2025), 86.45, 0.001);
// 2026 (UAC preliminary report, Table A9): lowest aggregate for each ATAR.
check("aggregate 370.3 -> ATAR 90.00 (2026)", A.aggToAtar(370.3, 2026), 90.0, 0.001);
check("aggregate 403.7 -> ATAR 95.00 (2026)", A.aggToAtar(403.7, 2026), 95.0, 0.001);
check("aggregate 447.4 -> ATAR 99.00 (2026)", A.aggToAtar(447.4, 2026), 99.0, 0.001);
// Old course name still works: a saved PDH&PE subject runs as Health & Movement Science.
{
  const r = A.plan({ goal: 80, subjects: [{ course: "PDH&PE", raw: 75 }, { course: "English Advanced", raw: 80 }, { course: "Mathematics Advanced", raw: 80 }, { course: "Biology", raw: 75 }, { course: "Modern History", raw: 75 }, { course: "Legal Studies", raw: 75 }] });
  const n = r.breakdown.length;
  check("PDH&PE alias keeps all 6 subjects", n, 6, 0);
}
// Kellie: middle student, aggregate around 314, UAC ATAR 80.00.
check("Kellie aggregate ~314 -> ATAR", A.aggToAtar(314, 2025), 80.0, 1.0);

// 2. Laura and Fred: same six courses, HSC 40 vs 35 per unit in each.
const six = ["Biology", "Business Studies", "English Advanced", "Mathematics Advanced", "Modern History", "Visual Arts"];
const uacPct = { 40: [67, 65, 41, 52, 67, 40], 35: [37, 36, 4, 22, 33, 9] };
function deterministic(mark) {
  const items = six.map((n, i) => {
    const c = byName[n];
    const p = A.hscToPct(c, mark, 2025);
    return { units: c.units, perUnit: A.pctToSca(c, p, 2025), english: !!c.english, key: i, p };
  });
  const agg = A.aggregate(items).agg;
  return { items, atar: A.truncAtar(A.aggToAtar(agg, 2025)), agg };
}
for (const [mark, want, who] of [[40, 78.10, "Laura"], [35, 58.10, "Fred"]]) {
  const r = deterministic(mark);
  r.items.forEach((it, i) => check(`${who} ${six[i]} percentile`, it.p, uacPct[mark][i], 8));
  check(`${who} ATAR (aggregate ${r.agg.toFixed(1)})`, r.atar, want, 3);
}

// 3. A full plan runs, returns sensible numbers, and is fast enough for a browser.
const t0 = Date.now();
const res = A.plan({
  goal: 95, yearLevel: 12,
  subjects: [
    { course: "English Advanced", rank: 12, cohort: 80, strength: "average", raw: 78 },
    { course: "Mathematics Advanced", rank: 6, cohort: 60, strength: "above", raw: 85 },
    { course: "Mathematics Extension 1", rank: 5, cohort: 25, strength: "above", raw: 72 },
    { course: "Chemistry", rank: 4, cohort: 40, strength: "average", raw: 80 },
    { course: "Physics", rank: 9, cohort: 35, strength: "average" },
    { course: "Economics", raw: 70 },
  ],
});
const ms = Date.now() - t0;
console.log(`\nSample plan in ${ms} ms: median ${res.base.median}, 80% range ${res.base.lo} to ${res.base.hi}, P(95+) ${(res.base.p * 100).toFixed(0)}%`);
res.top.forEach(o => console.log(`  ${o.course}: +${(o.dP * 100).toFixed(1)} pts for ~${o.step.hours} h (${o.step.marks} HSC marks${o.step.places ? ", " + o.step.places + " places" : ""})`));
console.log(`  All three: ${(res.combined.p * 100).toFixed(0)}%. Not always counting: ${res.notCounting.map(n => n.course + " " + (n.counts * 100).toFixed(0) + "%").join(", ") || "none"}`);
if (!(res.base.lo <= res.base.median && res.base.median <= res.base.hi)) { fails++; console.log("FAIL range order"); }
if (ms > 4000) { fails++; console.log("FAIL too slow"); }

console.log(fails ? `\n${fails} check(s) failed` : "\nAll checks passed");
process.exit(fails ? 1 : 0);
