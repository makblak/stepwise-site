// Checks the Pro features: hour plan, what-if, assessment tracker rules. Run: node tests/pro.test.js
const { hourPlan, whatIf, applyChange } = require("../netlify/functions/_lib/pro.js");
const { handleWhatIf, handleAssessments, sanitizeAssessment, latestBySubject } = require("../netlify/functions/_lib/pro-core.js");
const { handlePlan } = require("../netlify/functions/_lib/plan-core.js");
let fails = 0;
const ok = (label, cond) => { if (!cond) fails++; console.log(`${cond ? "PASS" : "FAIL"}  ${label}`); };

const input = {
  goal: 92, yearLevel: 12, hours: 12,
  subjects: [
    { course: "English Advanced", raw: 75, avg: 70, rank: 10, cohort: 90, strength: "average" },
    { course: "Mathematics Advanced", raw: 82, rank: 8, cohort: 60, strength: "above" },
    { course: "Chemistry", rank: 3, cohort: 30, strength: "above", next: "2026-11-27" },
    { course: "Economics", raw: 75 },
    { course: "Physics", raw: 70 },
  ],
};

// Hour plan
const all = [
  { course: "A", value: 0.004, step: { hours: 10 }, counts: 1, next: null },
  { course: "B", value: 0.002, step: { hours: 10 }, counts: 1, next: null },
  { course: "C", value: 0.003, step: { hours: 10 }, counts: 0.1, next: null },
  { course: "D", value: 0.001, step: { hours: 10 }, counts: 1, next: "2026-11-26" },
];
const hp = hourPlan(all, 15, new Date("2026-11-23T00:00:00Z"));
ok("hour plan uses every hour", hp.rows.reduce((t, r) => t + r.hours, 0) === 15);
ok("best value subject gets the most hours", hp.rows[0].course === "A");
ok("subject that rarely counts gets no hours", !hp.rows.some(r => r.course === "C"));
ok("hours are spread, not all in one subject", hp.rows.length >= 2);
ok("upcoming assessment mentioned", (hp.rows.find(r => r.course === "D") || { why: "Assessment" }).why.startsWith("Assessment"));
ok("hours clamped to 60", hourPlan(all, 500).total === 60);

// What-if
ok("drop removes a subject", applyChange(input.subjects, { type: "drop", course: "Physics" }).length === 4);
ok("add rejects a duplicate", applyChange(input.subjects, { type: "add", course: "Physics" }) === null);
ok("rank needs a cohort", applyChange(input.subjects, { type: "rank", course: "Economics", rank: 2 }) === null);
ok("rank is capped at cohort", applyChange(input.subjects, { type: "rank", course: "Chemistry", rank: 99 })[2].rank === 30);
const wi = whatIf(input, [{ type: "mark", course: "Physics", raw: 90 }, { type: "drop", course: "Nope" }]);
ok("what-if returns current plus each change", wi.length === 3);
ok("higher mark does not lower the chance", wi[1].p >= wi[0].p - 0.01 && wi[1].median >= wi[0].median - 0.1);
ok("bad change reported, not thrown", !!wi[2].error);

// Gating and tracker rules
function deps({ plan = "pro" } = {}) {
  const rows = [];
  return {
    rows,
    getUser: async t => (t === "good" ? { id: "u1" } : null),
    getProfile: async () => ({ plan }),
    isPro: p => p && p.plan === "pro",
    listAssessments: async () => rows.slice(),
    countAssessments: async () => rows.length,
    insertAssessment: async (_u, r) => { rows.push({ id: rows.length + 1, ...r }); },
    deleteAssessment: async (_u, id) => { const i = rows.findIndex(r => r.id === id); if (i >= 0) rows.splice(i, 1); },
    countRunsSince: async () => 0, insertRun: async () => {}, insertHistory: async () => {},
  };
}
(async () => {
  let r = await handleWhatIf({ token: "good", body: { input, changes: [{ type: "drop", course: "Physics" }] } }, deps({ plan: "free" }));
  ok("what-if blocked for free (402)", r.status === 402);
  r = await handleWhatIf({ token: null, body: {} }, deps());
  ok("what-if needs sign-in (401)", r.status === 401);
  r = await handleWhatIf({ token: "good", body: { input, changes: [{ type: "drop", course: "Physics" }] } }, deps());
  ok("what-if works for Pro", r.status === 200 && r.body.rows.length === 2);

  const d = deps();
  r = await handleAssessments({ token: "good", body: { action: "add", row: { course: "Chemistry", task_date: "2026-11-10", mark: 84, class_avg: 68, rank: 4, cohort: 30, title: "Module 5 test" } } }, d);
  ok("tracker adds a task", r.status === 200 && r.body.rows.length === 1);
  r = await handleAssessments({ token: "good", body: { action: "add", row: { course: "Chemistry", task_date: "bad", mark: 84 } } }, d);
  ok("tracker rejects a bad date", r.status === 400);
  r = await handleAssessments({ token: "good", body: { action: "delete", id: 1 } }, d);
  ok("tracker deletes a task", r.status === 200 && r.body.rows.length === 0);
  r = await handleAssessments({ token: "good", body: { action: "list" } }, deps({ plan: "free" }));
  ok("tracker blocked for free (402)", r.status === 402);
  ok("rank capped at cohort", sanitizeAssessment({ course: "Chemistry", task_date: "2026-11-01", mark: 50, rank: 40, cohort: 30 }).rank === 30);
  ok("title trimmed and control characters removed", sanitizeAssessment({ course: "Chemistry", task_date: "2026-11-01", mark: 50, title: "a\u0007b" }).title === "a b");
  const latest = latestBySubject([
    { id: 1, course: "Chemistry", task_date: "2026-08-01", mark: 70, class_avg: 60, rank: 6, cohort: 30 },
    { id: 2, course: "Chemistry", task_date: "2026-11-01", mark: 84, class_avg: null, rank: null, cohort: null },
  ]);
  ok("latest task wins, keeps last known rank", latest.Chemistry.raw === 84 && latest.Chemistry.rank === 6 && latest.Chemistry.avg === undefined);

  // Planner: Pro gets an hour plan, free does not
  r = await handlePlan({ token: "good", body: input }, deps({ plan: "pro" }));
  ok("pro plan includes hour plan for the hours asked", r.body.hourPlan && r.body.hourPlan.total === 12);
  r = await handlePlan({ token: "good", body: input }, deps({ plan: "free" }));
  ok("free plan has no hour plan", r.status === 200 && r.body.hourPlan === undefined);

  console.log(fails ? `\n${fails} check(s) failed` : "\nAll checks passed");
  process.exit(fails ? 1 : 0);
})();
