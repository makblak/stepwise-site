// Checks the paywall rules with a fake database. Run: node tests/plan.test.js
const { handlePlan, sanitize } = require("../netlify/functions/_lib/plan-core.js");
let fails = 0;
const ok = (label, cond) => { if (!cond) fails++; console.log(`${cond ? "PASS" : "FAIL"}  ${label}`); };

function fakeDeps({ plan = "free", used = 0 } = {}) {
  const state = { runs: used, history: 0 };
  return {
    state,
    getUser: async t => (t === "good" ? { id: "u1", email: "parent@example.com" } : null),
    getProfile: async () => ({ plan, current_period_end: null }),
    isPro: p => p && p.plan === "pro",
    countRunsSince: async () => state.runs,
    insertRun: async () => { state.runs++; },
    insertHistory: async () => { state.history++; },
  };
}
const body = {
  goal: 92, yearLevel: 12,
  subjects: [
    { course: "English Advanced", rank: 10, cohort: 90, strength: "average" },
    { course: "Mathematics Advanced", raw: 82 },
    { course: "Chemistry", rank: 3, cohort: 30, strength: "above" },
    { course: "Economics", raw: 75 },
    { course: "Physics", raw: 70 },
    { course: "Not A Course", raw: 99 },
  ],
};

(async () => {
  let r = await handlePlan({ token: null, body }, fakeDeps());
  ok("signed out gets 401", r.status === 401);

  r = await handlePlan({ token: "good", body: { subjects: [] } }, fakeDeps());
  ok("empty subjects gets 400", r.status === 400);

  ok("unknown course is dropped", sanitize(body).subjects.length === 5);
  ok("goal is clamped", sanitize({ ...body, goal: 120 }).goal === 99.95);

  let d = fakeDeps({ used: 0 });
  r = await handlePlan({ token: "good", body }, d);
  ok("free run succeeds", r.status === 200);
  ok("free sees one change", r.body.top.length === 1 && r.body.locked >= 1);
  ok("free has no combined result", r.body.combined === undefined);
  ok("free usage counts 1 of 3", r.body.usage.used === 1 && r.body.usage.limit === 3);
  ok("free run recorded, no history saved", d.state.runs === 1 && d.state.history === 0);
  ok("histogram included", r.body.base.hist && r.body.base.hist.bins.length > 5);

  d = fakeDeps({ used: 3 });
  r = await handlePlan({ token: "good", body }, d);
  ok("fourth free run blocked with 402", r.status === 402 && r.body.error === "limit");
  ok("blocked run not recorded", d.state.runs === 3);

  d = fakeDeps({ plan: "pro", used: 50 });
  r = await handlePlan({ token: "good", body }, d);
  ok("pro is never limited", r.status === 200);
  ok("pro sees three changes and combined", r.body.top.length === 3 && typeof r.body.combined.p === "number");
  ok("pro run saved to history", d.state.history === 1);

  console.log(fails ? `\n${fails} check(s) failed` : "\nAll checks passed");
  process.exit(fails ? 1 : 0);
})();
