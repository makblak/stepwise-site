// Pro-only calculations built on the engine's results. No network code, so it can be tested.
// Runs on the server; the Claude preview also loads it in the browser.
(function (root) {
const A = root.ATAR || (require("./data.js"), require("./engine.js"));

/**
 * Weekly hour plan: splits the hours a student has this week across subjects.
 *
 * Each subject's first hour is worth its "value" from the engine (gain in chance of the
 * goal per hour, for one step of improvement). Later hours in the same subject in the
 * same week are worth less: the value halves every third of a step's hours, and at least
 * every 4 hours (assumption: returns fall within a week as you tire and improve).
 * A subject with an assessment in the next 14 days gets a boost (assumption).
 * Subjects that count in under 15% of outcomes get no hours from this plan.
 */
function hourPlan(all, hours, today = new Date()) {
  const total = Math.max(1, Math.min(60, Math.round(Number(hours) || 10)));
  const subs = all.filter(o => o.counts > 0.15).map(o => {
    let boost = 1, due = null;
    if (o.next) {
      const days = Math.ceil((new Date(o.next + "T00:00:00Z") - today) / 864e5);
      if (days >= 0 && days <= 7) { boost = 1.5; due = days; }
      else if (days > 7 && days <= 14) { boost = 1.25; due = days; }
    }
    return { course: o.course, value: Math.max(1e-6, o.value), stepHours: o.step.hours, boost, due, hours: 0 };
  });
  if (!subs.length) return { total, rows: [] };

  const bestValue = subs.reduce((a, b) => (b.value > a.value ? b : a), subs[0]);
  const marginal = s => s.value * s.boost * Math.pow(0.5, s.hours / Math.min(4, Math.max(2, s.stepHours / 3)));
  for (let h = 0; h < total; h++) {
    let best = subs[0];
    for (const s of subs) if (marginal(s) > marginal(best)) best = s;
    best.hours++;
  }
  const rows = subs.filter(s => s.hours > 0).sort((a, b) => b.hours - a.hours).map(s => ({
    course: s.course, hours: s.hours, share: s.hours / total,
    why: s.due !== null
      ? `Assessment in ${s.due === 0 ? "less than a day" : s.due === 1 ? "1 day" : s.due + " days"}, and good value per hour.`
      : s === bestValue
        ? "Most ATAR gained per hour right now."
        : "Still worth hours after the bigger gains slow down.",
  }));
  return { total, rows };
}

/**
 * What-if comparison. Each scenario is one change to the student's current subjects.
 * change: { type: "drop", course } | { type: "add", course } |
 *         { type: "mark", course, raw } | { type: "rank", course, rank }
 */
const COURSES = new Set(A.courses.map(c => c.name));
function applyChange(subjects, change) {
  const list = subjects.map(s => ({ ...s }));
  const i = list.findIndex(s => s.course === change.course);
  if (change.type === "drop") { if (i < 0) return null; list.splice(i, 1); }
  else if (change.type === "add") { if (i >= 0 || !COURSES.has(change.course)) return null; list.push({ course: change.course, strength: "average" }); }
  else if (change.type === "mark") {
    const v = Number(change.raw);
    if (i < 0 || !Number.isFinite(v)) return null;
    list[i].raw = Math.min(100, Math.max(0, v));
  } else if (change.type === "rank") {
    const v = Number(change.rank);
    if (i < 0 || !Number.isFinite(v) || !list[i].cohort) return null;
    list[i].rank = Math.min(list[i].cohort, Math.max(1, Math.round(v)));
  } else return null;
  return list.length ? list : null;
}

function describe(change) {
  if (change.type === "drop") return `Drop ${change.course}`;
  if (change.type === "add") return `Add ${change.course}`;
  if (change.type === "mark") return `${change.course} mark of ${Number(change.raw)}%`;
  if (change.type === "rank") return `${change.course} rank of ${Math.round(Number(change.rank))}`;
  return "Change";
}

function summary(input) {
  const subjects = A.prepare(input);
  const r = A.simulate(subjects, input.goal);
  return { p: r.p, median: r.median, lo: r.lo, hi: r.hi, eligible: r.eligible };
}

function whatIf(input, changes) {
  const rows = [{ label: "Your current plan", ...summary(input) }];
  for (const c of (changes || []).slice(0, 3)) {
    const subs = applyChange(input.subjects, c || {});
    if (!subs) { rows.push({ label: describe(c || {}), error: "That change doesn't match your subjects." }); continue; }
    rows.push({ label: describe(c), ...summary({ ...input, subjects: subs }) });
  }
  return rows;
}

const api = { hourPlan, whatIf, applyChange };
root.STEPWISE_PRO = api;
if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
