// Goal tools built on the engine: the marks a student needs for their goal, and their
// chance at each course they're aiming for. No network code, so it can be tested.
// Runs on the server; the Claude preview also loads it in the browser.
(function (root) {
const A = root.ATAR || (require("./data.js"), require("./engine.js"));
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

/* ---------- marks you need ---------- */

// Two targets: an even chance (half of simulated outcomes reach the goal) and a strong
// chance (8 in 10).
const LEVELS = [
  { key: "even", p: 0.5 },
  { key: "strong", p: 0.8 },
];
const LIMIT = 2.5;  // largest shift searched, in state standard deviations
const SEARCH_N = 3000;

// Chance of the goal if every subject moves by the same amount s (state z units).
function chanceAt(subjects, goal, s) {
  const shift = Object.fromEntries(subjects.map(x => [x.key, s]));
  return A.simulate(subjects, goal, { shift, n: SEARCH_N }).p;
}

// Smallest common shift that gives at least the target chance. The engine reuses the
// same random draws for every call, so the chance rises smoothly with the shift and a
// bisection settles in a dozen steps.
function solveShift(subjects, goal, target) {
  if (chanceAt(subjects, goal, LIMIT) < target) return { reachable: false };
  let lo = -LIMIT, hi = LIMIT;
  if (chanceAt(subjects, goal, lo) >= target) return { reachable: true, shift: lo };
  for (let i = 0; i < 14; i++) {
    const mid = (lo + hi) / 2;
    if (chanceAt(subjects, goal, mid) >= target) hi = mid; else lo = mid;
  }
  return { reachable: true, shift: hi };
}

// One subject after a common shift s, in the units students know. The engine blends
// rank and mark evidence into one position, so the targets are given as changes from
// what the student entered: places to move up in their school rank, marks to add to their
// school task mark, and the HSC mark (out of 100, or 50 for 1-unit courses) at the new
// position. A school mark moves CLASS_SD marks for each WITHIN_SPREAD of state position
// (the engine's own assumption, run backwards).
function hscAt(sub, s) {
  const scale = sub.course.units === 1 ? 1 : 2;
  return Math.round(A.pctToHsc(sub.course, A.normCdf(sub.pos.mu + s) * 100) * scale);
}
function rankAt(sub, s) {
  const zIn = (sub.pos.mu + s - A.normInv(A.STRENGTH[sub.s.strength] || 0.5)) / A.WITHIN_SPREAD;
  return sub.s.cohort * (1 - A.normCdf(zIn)) + 0.5;
}
function subjectAt(sub, s) {
  const out = { hsc: hscAt(sub, s), rank: null, task: null };
  if (sub.s.rank && sub.s.cohort) {
    const places = rankAt(sub, 0) - rankAt(sub, s); // positive: move up
    out.rank = clamp(Math.round(sub.s.rank - places), 1, sub.s.cohort);
  }
  if (typeof sub.s.raw === "number") out.task = clamp(Math.round(sub.s.raw + A.CLASS_SD * s / A.WITHIN_SPREAD), 0, 100);
  return out;
}

function targetMarks(input) {
  const subjects = A.prepare(input);
  const goal = Number(input.goal) || 90;
  if (!subjects.length) return null;
  const base = A.simulate(subjects, goal, { n: SEARCH_N });
  if (!base.eligible) return { goal, eligible: false };
  const now = subjects.map(sub => ({
    course: sub.course.name, outOf: sub.course.units === 1 ? 50 : 100, hsc: hscAt(sub, 0),
    rank: sub.s.rank && sub.s.cohort ? sub.s.rank : null, cohort: sub.s.rank && sub.s.cohort ? sub.s.cohort : null,
    task: typeof sub.s.raw === "number" ? Math.round(sub.s.raw) : null,
  }));
  const levels = LEVELS.map(level => {
    const sol = solveShift(subjects, goal, level.p);
    if (!sol.reachable) return { key: level.key, p: level.p, reachable: false };
    const rows = subjects.map(sub => subjectAt(sub, sol.shift));
    // Average change in HSC marks (out of 100) across subjects. Positive: marks to gain.
    // Negative: room to slip and still hold this chance.
    const gap = rows.reduce((t, r, i) => t + (r.hsc - now[i].hsc) * (now[i].outOf === 50 ? 2 : 1), 0) / rows.length;
    return { key: level.key, p: level.p, reachable: true, already: sol.shift <= 0, gap: Math.round(gap * 10) / 10, rows };
  });
  return { goal, eligible: true, now, levels };
}

/* ---------- course chances ---------- */

// UAC compares a selection rank (ATAR plus adjustment factors) with each course's rank.
function chanceAtLeast(sorted, need) {
  let lo = 0, hi = sorted.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (sorted[m] < need - 1e-9) lo = m + 1; else hi = m; }
  return (sorted.length - lo) / sorted.length;
}
const band = p => (p >= 0.85 ? "safe" : p >= 0.5 ? "likely" : p >= 0.15 ? "reach" : "long");

function courseOdds(input, list) {
  const subjects = A.prepare(input);
  if (!subjects.length || !list.length) return [];
  // Same random draws as the headline result, so the numbers agree with it.
  const sim = A.simulate(subjects, 0, { sorted: true });
  return list.map(c => {
    const p = sim.eligible ? chanceAtLeast(sim.sorted, c.rank - (c.adj || 0)) : 0;
    return { name: c.name, rank: c.rank, adj: c.adj || 0, extra: !!c.extra, p, band: band(p), atarNeeded: Math.max(0, c.rank - (c.adj || 0)) };
  });
}

// Checks on the order of a student's courses. UAC considers preferences in the order
// listed and offers the highest one the student qualifies for in that round, so the
// order should be the order they want them, with a safe option somewhere in the list.
function preferenceCheck(rows) {
  const notes = [];
  if (!rows.length) return notes;
  const name = r => r.name;
  if (!rows.some(r => r.band === "safe")) {
    notes.push({ kind: "warn", text: "None of these courses is safe on your current numbers. Add a course you'd be happy with and are very likely to get, below the others, so missing a reach doesn't leave you without an offer." });
  }
  const firstSafe = rows.findIndex(r => r.band === "safe");
  const hiddenBelow = firstSafe >= 0 ? rows.slice(firstSafe + 1) : [];
  if (firstSafe >= 0 && hiddenBelow.length) {
    notes.push({ kind: "info", text: `${name(rows[firstSafe])} is safe, so you'd very likely be offered it before ${hiddenBelow.length === 1 ? name(hiddenBelow[0]) : "the courses below it"} ${hiddenBelow.length === 1 ? "is" : "are"} considered. That's right if you want it more. If you'd rather have ${hiddenBelow.length === 1 ? "that one" : "one of those"}, move it up.` });
  }
  if (rows.every(r => r.band === "safe")) {
    notes.push({ kind: "info", text: "Every course here is safe. If there's a course you'd prefer that's a reach, listing it first costs nothing: if you miss it, your next preference is considered." });
  }
  const extras = rows.filter(r => r.extra);
  if (extras.length) {
    notes.push({ kind: "info", text: `${extras.map(name).join(", ")} also ${extras.length === 1 ? "uses" : "use"} something beyond the ATAR (such as the UCAT, an interview or a portfolio). The chance shown covers the ATAR part only.` });
  }
  notes.push({ kind: "info", text: "Put courses in the order you actually want them. Don't move a course you want most down the list because it's a reach." });
  return notes;
}

/* ---------- what each plan sees ---------- */

const FREE_COURSES = 1;
// Pro: target marks, every course, and the preference check. Free and guests: the
// chance at their first course only.
function goalTools(input, pro) {
  const list = input.targets || [];
  const allowed = pro ? list : list.slice(0, FREE_COURSES);
  const out = { courseChances: courseOdds(input, allowed), lockedCourses: list.length - allowed.length };
  if (pro) {
    out.prefs = preferenceCheck(out.courseChances);
    out.targets = targetMarks(input);
  }
  return out;
}

const api = { targetMarks, courseOdds, preferenceCheck, goalTools, chanceAtLeast, band, LEVELS, FREE_COURSES };
root.STEPWISE_GOALS = api;
if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
