// Checks the paywall rules with a fake database. Run: node tests/plan.test.js
const { handlePlan, sanitize } = require("../netlify/functions/_lib/plan-core.js");
let fails = 0;
const ok = (label, cond) => { if (!cond) fails++; console.log(`${cond ? "PASS" : "FAIL"}  ${label}`); };

function fakeDeps({ plan = "free", used = 0, guest = 0 } = {}) {
  const state = { runs: used, history: 0, guest };
  return {
    state,
    getUser: async t => (t === "good" ? { id: "u1", email: "parent@example.com" } : null),
    getProfile: async () => ({ plan, current_period_end: null }),
    isPro: p => p && p.plan === "pro",
    countRunsSince: async () => state.runs,
    insertRun: async () => { state.runs++; },
    insertHistory: async (id, row) => { state.history++; state.lastRow = row; },
    countGuestRunsSince: async () => state.guest,
    insertGuestRun: async () => { state.guest++; },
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
  ok("signed out with no network key gets 401", r.status === 401);

  let g = fakeDeps();
  r = await handlePlan({ token: null, body, guestKey: "k1" }, g);
  ok("guest try succeeds without an account", r.status === 200 && r.body.usage.plan === "guest");
  ok("guest sees the free result only", r.body.top.length === 1 && r.body.locked >= 1 && r.body.combined === undefined);
  ok("guest run counted, nothing saved to an account", g.state.guest === 1 && g.state.runs === 0 && g.state.history === 0);
  g = fakeDeps({ guest: 5 });
  r = await handlePlan({ token: null, body, guestKey: "k1" }, g);
  ok("guest daily cap returns 429", r.status === 429 && r.body.error === "guest_limit" && g.state.guest === 5);
  r = await handlePlan({ token: null, body: { subjects: [] }, guestKey: "k1" }, fakeDeps());
  ok("guest with no subjects gets 400", r.status === 400);
  r = await handlePlan({ token: "expired", body, guestKey: "k1" }, fakeDeps());
  ok("expired sign-in still gets 401", r.status === 401);

  r = await handlePlan({ token: "good", body: { subjects: [] } }, fakeDeps());
  ok("empty subjects gets 400", r.status === 400);

  ok("unknown course is dropped", sanitize(body).subjects.length === 5);
  ok("a course entered twice counts once", sanitize({ ...body, subjects: [...body.subjects, { course: "Physics", raw: 99 }] }).subjects.filter(x => x.course === "Physics").length === 1);
  ok("goal is clamped", sanitize({ ...body, goal: 120 }).goal === 99.95);
  ok("'Not sure' cohort strength is accepted", sanitize({ ...body, subjects: [{ course: "Chemistry", raw: 80, strength: "unsure" }] }).subjects[0].strength === "unsure");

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
  const fr = d.state.lastRow.focus;
  ok("history keeps this week's hour split for Ask the Actuary", fr && fr.hours === 10 && fr.rows.length > 0 && fr.rows.every(x => x.course && x.hours > 0 && x.why) && fr.rows.reduce((a, x) => a + x.hours, 0) === 10);
  ok("saved split matches what the student sees", JSON.stringify(fr.rows.map(x => [x.course, x.hours])) === JSON.stringify(r.body.hourPlan.rows.map(x => [x.course, x.hours])));

  console.log(fails ? `\n${fails} check(s) failed` : "\nAll checks passed");
  process.exit(fails ? 1 : 0);
})();
