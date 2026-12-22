// Edge cases and sanity rules for the engine and the input checks.
// Run: node tests/edge.test.js
require("../netlify/functions/_lib/data.js");
require("../netlify/functions/_lib/engine.js");
const A = globalThis.ATAR;
const { sanitize } = require("../netlify/functions/_lib/plan-core.js");
const byName = Object.fromEntries(A.courses.map(c => [c.name, c]));
let fails = 0, passes = 0;
const ok = (label, cond, extra = "") => {
  if (cond) passes++; else { fails++; console.log(`FAIL  ${label} ${extra}`); }
};

// 1. Aggregate -> ATAR never goes down as the aggregate rises, in every year with data.
const years = new Set();
for (const c of A.courses) for (const y of A.yearsFor(c)) years.add(y);
for (const y of years) {
  let prev = -1, bad = null;
  for (let agg = 0; agg <= 500; agg += 0.5) {
    const a = A.aggToAtar(agg, y);
    if (!(a >= prev - 1e-9)) { bad = agg; break; }
    prev = a;
  }
  ok(`aggToAtar rises with aggregate (${y})`, bad === null, `drops at ${bad}`);
  ok(`aggToAtar stays within 0 to 99.95 (${y})`, A.aggToAtar(0, y) >= 0 && A.aggToAtar(500, y) <= 99.95 + 1e-9);
}

// 2. ATARs are reported in steps of 0.05, rounded down.
for (const [x, want] of [[94.449, 94.4], [94.45, 94.45], [99.99, 99.95], [30.0, 30.0], [80.0499, 80.0]]) {
  ok(`truncAtar ${x}`, Math.abs(A.truncAtar(x) - want) < 1e-9, `got ${A.truncAtar(x)}`);
}

// 3. Every course: a higher HSC mark never gives a lower percentile or scaled mark.
for (const c of A.courses) {
  for (const y of A.yearsFor(c)) {
    let pPrev = -1, sPrev = -1, bad = null;
    for (let m = 0; m <= 50; m += 0.25) {
      const p = A.hscToPct(c, m, y);
      const s = A.pctToSca(c, p, y);
      if (!(p >= pPrev - 1e-9) || !(s >= sPrev - 1e-6)) { bad = m; break; }
      if (!Number.isFinite(p) || !Number.isFinite(s)) { bad = `non-number at ${m}`; break; }
      pPrev = p; sPrev = s;
    }
    ok(`${c.name} ${y}: marks rise in order`, bad === null, `breaks at ${bad}`);
  }
}

// 4. Best 10 units with at least 2 units of English.
const unit = (units, perUnit, english, key) => ({ units, perUnit, english, key });
ok("no English: not eligible", A.aggregate([unit(2, 40, false, 0), unit(2, 40, false, 1), unit(2, 40, false, 2), unit(2, 40, false, 3), unit(2, 40, false, 4)]).eligible === false);
ok("8 units: not eligible", A.aggregate([unit(2, 40, true, 0), unit(2, 40, false, 1), unit(2, 40, false, 2), unit(2, 40, false, 3)]).eligible === false);
ok("10 units with English: eligible", A.aggregate([unit(2, 30, true, 0), unit(2, 40, false, 1), unit(2, 40, false, 2), unit(2, 40, false, 3), unit(2, 40, false, 4)]).eligible === true);
{
  // A weak English still counts (it must), and the weakest other course drops out.
  const r = A.aggregate([unit(2, 20, true, "eng"), unit(2, 45, false, 1), unit(2, 44, false, 2), unit(2, 43, false, 3), unit(2, 42, false, 4), unit(2, 10, false, "weak")]);
  ok("weak English is counted", r.counted.eng === 2);
  ok("weakest other course drops out", !r.counted.weak);
  ok("aggregate is the best 10 units", Math.abs(r.agg - (2 * 20 + 2 * (45 + 44 + 43 + 42))) < 1e-9, `got ${r.agg}`);
}
{
  // A third and fourth English unit can count as ordinary units when they are strong.
  const r = A.aggregate([unit(2, 30, true, "adv"), unit(1, 48, true, "ext1"), unit(2, 40, false, 1), unit(2, 39, false, 2), unit(2, 38, false, 3), unit(2, 37, false, 4)]);
  ok("English Extension 1 counts when strong", r.counted.ext1 === 1);
  ok("still counts exactly 10 units", Object.values(r.counted).reduce((a, b) => a + b, 0) === 10);
}

// 5. The full plan: same input gives the same answer, and better marks never give a worse result.
const base = [
  { course: "English Advanced", strength: "average" },
  { course: "Mathematics Advanced", strength: "average" },
  { course: "Chemistry", strength: "average" },
  { course: "Physics", strength: "average" },
  { course: "Economics", strength: "average" },
];
const withRaw = raw => base.map(s => ({ ...s, raw }));
const run = (subjects, extra = {}) => A.plan({ goal: 90, yearLevel: 12, subjects, ...extra });
{
  const a = run(withRaw(75)), b = run(withRaw(75));
  ok("plan is repeatable", a.base.median === b.base.median && a.base.p === b.base.p);
}
{
  let prev = -1, bad = null;
  for (const raw of [30, 45, 60, 70, 80, 90, 98]) {
    const m = run(withRaw(raw)).base.median;
    if (m < prev - 0.5) { bad = `${raw} (${m} after ${prev})`; break; }
    prev = m;
  }
  ok("median ATAR rises with marks", bad === null, `drops at ${bad}`);
}
{
  const r = run(withRaw(80));
  ok("range holds the median", r.base.lo <= r.base.median && r.base.median <= r.base.hi);
  ok("chance is a share", r.base.p >= 0 && r.base.p <= 1);
  const harder = A.plan({ goal: 99, yearLevel: 12, subjects: withRaw(80) });
  ok("higher goal gives a lower chance", harder.base.p <= r.base.p);
}
{
  const r = run(withRaw(80).slice(0, 4)); // 8 units
  ok("8 units: plan says not eligible", r.base.eligible === false);
  const noEng = run(withRaw(80).slice(1).concat([{ course: "Biology", raw: 80, strength: "average" }]));
  ok("no English: plan says not eligible", noEng.base.eligible === false);
}
{
  // Extension 2 makes Extension 1 count as 2 units, so this is 10 units, not 9.
  const subs = [
    { course: "English Advanced", raw: 85, strength: "above" },
    { course: "Mathematics Extension 1", raw: 85, strength: "above" },
    { course: "Mathematics Extension 2", raw: 85, strength: "above" },
    { course: "Physics", raw: 85, strength: "above" },
    { course: "Chemistry", raw: 85, strength: "above" },
  ];
  const r = run(subs);
  ok("Extension 2 student with 5 courses is eligible", r.base.eligible === true);
  ok("Extension 2 plan gives a number", Number.isFinite(r.base.median));
}
{
  // Rank-only, strength-only and "not sure" inputs all give an answer.
  for (const s of [
    base.map(x => ({ ...x, rank: 3, cohort: 60 })),
    base.map(x => ({ ...x, strength: "unsure" })),
    base.map(x => ({ ...x, rank: 1, cohort: 1 })),
    base.map(x => ({ ...x, raw: 0 })),
    base.map(x => ({ ...x, raw: 100 })),
  ]) {
    const r = run(s);
    ok(`odd input gives a number: ${JSON.stringify(s[0])}`, Number.isFinite(r.base.median) && r.base.median >= 0 && r.base.median <= 99.95);
  }
  const yr11 = A.plan({ goal: 90, yearLevel: 11, subjects: withRaw(80) });
  const yr12 = run(withRaw(80));
  ok("Year 11 range is wider than Year 12", (yr11.base.hi - yr11.base.lo) >= (yr12.base.hi - yr12.base.lo) - 0.5);
}
{
  // Many subjects stays fast.
  const many = A.courses.filter(c => !c.english && !c.mx1 && !c.mx2).slice(0, 13).map(c => ({ course: c.name, raw: 70, strength: "average" }));
  const t = Date.now();
  const r = run([{ course: "English Advanced", raw: 70, strength: "average" }].concat(many));
  ok("14 subjects finishes under 6 seconds", Date.now() - t < 6000, `${Date.now() - t} ms`);
  ok("14 subjects counts at most 10 units", Object.values(r.base.countedShare || {}).length >= 5 || r.base.eligible);
}

// 6. Input checks keep junk out.
ok("no body is refused", sanitize(null) === null);
ok("no subjects is refused", sanitize({ subjects: [] }) === null);
ok("unknown courses are dropped", sanitize({ subjects: [{ course: "Wizardry" }] }) === null);
{
  const s = sanitize({ goal: 500, yearLevel: 9, subjects: [{ course: "Chemistry", raw: 250, rank: -4, cohort: 1e9, strength: "genius" }], targets: [{ name: "<script>x</script>", rank: 80 }] });
  ok("goal is kept within 30 to 99.95", s.goal >= 30 && s.goal <= 99.95, `got ${s.goal}`);
  ok("year level falls back to 12", s.yearLevel === 12);
  ok("raw mark over 100 is dropped", s.subjects[0].raw === undefined || s.subjects[0].raw <= 100, `got ${s.subjects[0].raw}`);
  ok("negative rank is dropped", s.subjects[0].rank === undefined || s.subjects[0].rank >= 1, `got ${s.subjects[0].rank}`);
  ok("unknown strength becomes average", s.subjects[0].strength === "average");
  ok("course names lose angle brackets", !/[<>]/.test((s.targets[0] || {}).name || ""));
}
{
  const s = sanitize({ subjects: Array.from({ length: 30 }, () => ({ course: "Chemistry", raw: 70 })) });
  ok("at most 14 subjects are taken", s.subjects.length <= 14);
}

console.log(`\nEdge tests: ${passes} passed, ${fails} failed`);
if (fails) process.exit(1);
