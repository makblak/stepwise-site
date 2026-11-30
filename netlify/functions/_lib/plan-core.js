// The planner endpoint's logic, kept free of network code so it can be tested.
require("./data.js");
const A = require("./engine.js");
const { hourPlan } = require("./pro.js");

const FREE_RUNS_PER_MONTH = 3;
// One free try without an account. The browser allows one; the server caps each
// network at a few a day so a shared school connection still works but the planner
// can't be scraped anonymously.
const GUEST_RUNS_PER_DAY = 5;
const COURSES = new Set(A.courses.map(c => c.name));
const STRENGTHS = new Set(["strong", "above", "average", "below", "unsure"]);

const num = (v, lo, hi) => {
  if (v === null || v === undefined || v === "") return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : undefined;
};

// Accept only what the engine needs, within sensible bounds.
function sanitize(body) {
  if (!body || !Array.isArray(body.subjects)) return null;
  const subjects = body.subjects.slice(0, 14).filter(s => s && COURSES.has(s.course)).map(s => ({
    course: s.course,
    raw: num(s.raw, 0, 100),
    avg: num(s.avg, 0, 100),
    rank: num(s.rank, 1, 1000),
    cohort: num(s.cohort, 1, 1000),
    strength: STRENGTHS.has(s.strength) ? s.strength : "average",
    next: typeof s.next === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s.next) ? s.next : null,
  }));
  if (!subjects.length) return null;
  return {
    goal: num(body.goal, 30, 99.95) || 90, yearLevel: body.yearLevel === 11 ? 11 : 12, subjects,
    hours: num(body.hours, 1, 60) || 10,
  };
}

const monthStart = (now = new Date()) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();

// Free accounts see the top change only; Pro sees all three, the combined effect and
// the weekly hour plan. Both plans get the subject-by-subject breakdown and summary.
function shape(result, pro, hours) {
  const out = {
    goal: result.goal, base: result.base, top: pro ? result.top : result.top.slice(0, 1), notCounting: result.notCounting,
    breakdown: result.breakdown, insights: result.insights, byYear: result.byYear,
  };
  delete out.base.countedShare;
  if (pro) {
    out.combined = { p: result.combined.p, median: result.combined.median };
    out.hourPlan = hourPlan(result.all, hours || 10);
  } else {
    out.locked = Math.max(0, result.top.length - 1);
  }
  return out;
}

/**
 * deps: { getUser(token), getProfile(id), countRunsSince(id, iso), insertRun(id),
 *         insertHistory(id, row), isPro(profile) }
 */
async function handlePlan({ token, body, guestKey }, deps) {
  if (!token) return handleGuest({ body, guestKey }, deps);
  const user = await deps.getUser(token);
  if (!user) return { status: 401, body: { error: "signin", message: "Sign in to run your own plan." } };

  const input = sanitize(body);
  if (!input) return { status: 400, body: { error: "input", message: "Add at least one subject from the list." } };

  const profile = await deps.getProfile(user.id);
  const pro = deps.isPro(profile);
  let used = 0;
  if (!pro) {
    used = await deps.countRunsSince(user.id, monthStart());
    if (used >= FREE_RUNS_PER_MONTH) {
      return { status: 402, body: { error: "limit", used, limit: FREE_RUNS_PER_MONTH, message: "You've used your 3 free runs this month." } };
    }
  }

  const result = A.plan(input);
  await deps.insertRun(user.id);
  if (pro) {
    const b = result.base;
    const { hours, ...inputs } = input;
    await deps.insertHistory(user.id, { goal: input.goal, p: b.p, median: b.median, lo: b.lo, hi: b.hi, inputs });
  }
  const out = shape(result, pro, input.hours);
  out.usage = pro ? { plan: "pro" } : { plan: "free", used: used + 1, limit: FREE_RUNS_PER_MONTH };
  return { status: 200, body: out };
}

// No account: the free plan's result, nothing saved except a one-way hash of the network
// address (kept 2 days) to apply the daily cap.
async function handleGuest({ body, guestKey }, deps) {
  if (!guestKey) return { status: 401, body: { error: "signin", message: "Sign in to run your own plan." } };
  const input = sanitize(body);
  if (!input) return { status: 400, body: { error: "input", message: "Add at least one subject from the list." } };
  const since = new Date(Date.now() - 864e5).toISOString();
  const used = await deps.countGuestRunsSince(guestKey, since);
  if (used >= GUEST_RUNS_PER_DAY) {
    return { status: 429, body: { error: "guest_limit", message: "Sign in to keep using the planner. It's free." } };
  }
  const result = A.plan(input);
  await deps.insertGuestRun(guestKey);
  const out = shape(result, false, input.hours);
  out.usage = { plan: "guest" };
  return { status: 200, body: out };
}

module.exports = { handlePlan, sanitize, shape, monthStart, FREE_RUNS_PER_MONTH, GUEST_RUNS_PER_DAY, A };
