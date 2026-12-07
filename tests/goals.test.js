// Target marks, course chances and what each plan sees. Run: node tests/goals.test.js
const { handlePlan, sanitize, MAX_COURSES } = require("../netlify/functions/_lib/plan-core.js");
const G = require("../netlify/functions/_lib/goals.js");
const A = require("../netlify/functions/_lib/engine.js");
let fails = 0;
const ok = (label, cond) => { if (!cond) fails++; console.log(`${cond ? "PASS" : "FAIL"}  ${label}`); };

const subjects = [
  { course: "English Advanced", raw: 78, avg: 71, rank: 12, cohort: 80, strength: "average" },
  { course: "Mathematics Advanced", raw: 85, rank: 6, cohort: 60, strength: "above" },
  { course: "Mathematics Extension 1", raw: 72, rank: 5, cohort: 25, strength: "above" },
  { course: "Chemistry", raw: 80, avg: 66, rank: 4, cohort: 40, strength: "average" },
  { course: "Physics", rank: 9, cohort: 35, strength: "average" },
  { course: "Economics", raw: 70, strength: "average" },
];
const input = goal => sanitize({ goal, subjects });

(async () => {
  /* marks you need */
  const t = G.targetMarks(input(95));
  const [even, strong] = t.levels;
  ok("targets: both levels reachable for a 95 goal", even.reachable && strong.reachable);
  ok("targets: strong chance needs at least the even-chance mark in every subject", even.rows.every((r, i) => strong.rows[i].hsc >= r.hsc));
  ok("targets: needed ranks never worse than entered when marks must rise", even.rows.every((r, i) => !r.rank || r.rank <= t.now[i].rank));
  ok("targets: ranks stay within the cohort", strong.rows.every((r, i) => !r.rank || (r.rank >= 1 && r.rank <= t.now[i].cohort)));
  const low = G.targetMarks(input(80));
  ok("targets: a low goal is already met, with room to slip", low.levels[1].already && low.levels[0].gap < 0);
  const weak = sanitize({ goal: 99.9, subjects: subjects.map(s => ({ course: s.course, raw: 45, strength: "below" })) });
  ok("targets: a far goal is reported out of reach", G.targetMarks(weak).levels[0].reachable === false);
  ok("targets: under 10 units is flagged, not guessed", G.targetMarks(sanitize({ goal: 90, subjects: subjects.slice(0, 2) })).eligible === false);

  /* course chances */
  const base = A.plan(input(95)).base;
  const [atGoal] = G.courseOdds(input(95), [{ name: "X", rank: 95, adj: 0 }]);
  ok("courses: chance at a rank equal to the goal matches the headline", Math.abs(atGoal.p - base.p) < 1e-9);
  const [easy, hard, boosted] = G.courseOdds(input(95), [{ name: "E", rank: 60 }, { name: "H", rank: 99.5 }, { name: "H+", rank: 99.5, adj: 5 }]);
  ok("courses: an easy course is safe", easy.band === "safe" && easy.p > 0.99);
  ok("courses: a very high rank is a long shot", hard.band === "long");
  ok("courses: bonus points raise the chance", boosted.p > hard.p && boosted.atarNeeded === 94.5);

  /* preference check */
  const noSafe = G.preferenceCheck([{ name: "A", p: 0.3, band: "reach" }, { name: "B", p: 0.6, band: "likely" }]);
  ok("prefs: warns when nothing is safe", noSafe[0].kind === "warn");
  const safeFirst = G.preferenceCheck([{ name: "A", p: 0.9, band: "safe" }, { name: "B", p: 0.3, band: "reach" }]);
  ok("prefs: flags courses below a safe preference", safeFirst.some(n => n.text.startsWith("A is safe")));
  const extra = G.preferenceCheck([{ name: "Med", p: 0.9, band: "safe", extra: true }]);
  ok("prefs: notes courses that use more than the ATAR", extra.some(n => /UCAT/.test(n.text)));

  /* input cleaning */
  const s = sanitize({ goal: 90, subjects, targets: [
    { name: "  <b>Law</b>  ", rank: 99.5 }, { name: "No rank" }, { name: "B", rank: 120, adj: 40 },
    { name: "C", rank: 80 }, { name: "D", rank: 80 }, { name: "E", rank: 80 }, { name: "F", rank: 80 },
  ] });
  ok("sanitize: angle brackets removed from course names", s.targets[0].name === "b Law /b");
  ok("sanitize: courses without a rank dropped", !s.targets.some(t => t.name === "No rank"));
  ok("sanitize: rank and bonus clamped", s.targets[1].rank === 99.95 && s.targets[1].adj === 15);
  ok("sanitize: at most five courses", s.targets.length === MAX_COURSES);

  /* what each plan sees */
  const deps = plan => ({
    getUser: async tok => (tok === "good" ? { id: "u1" } : null), getProfile: async () => ({ plan }), isPro: p => p && p.plan === "pro",
    countRunsSince: async () => 0, insertRun: async () => {}, insertHistory: async () => {},
    countGuestRunsSince: async () => 0, insertGuestRun: async () => {},
  });
  const body = { goal: 95, subjects, targets: [{ name: "A", rank: 97 }, { name: "B", rank: 93 }, { name: "C", rank: 88 }] };
  let r = await handlePlan({ token: null, body, guestKey: "k" }, deps("free"));
  ok("guest: first course only, rest counted as locked", r.body.courseChances.length === 1 && r.body.lockedCourses === 2);
  ok("guest: no target marks or preference check", r.body.targets === undefined && r.body.prefs === undefined);
  r = await handlePlan({ token: "good", body }, deps("free"));
  ok("free: first course only", r.body.courseChances.length === 1 && r.body.targets === undefined);
  r = await handlePlan({ token: "good", body }, deps("pro"));
  ok("pro: every course, preference check and target marks", r.body.courseChances.length === 3 && r.body.lockedCourses === 0 && Array.isArray(r.body.prefs) && r.body.targets.eligible);
  r = await handlePlan({ token: "good", body: { goal: 95, subjects } }, deps("pro"));
  ok("pro with no courses: nothing to show, nothing locked", r.body.courseChances.length === 0 && r.body.lockedCourses === 0);

  console.log(fails ? `\n${fails} check(s) failed` : "\nAll checks passed");
  process.exit(fails ? 1 : 0);
})();
