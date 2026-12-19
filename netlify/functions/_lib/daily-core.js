// The daily check's rules, free of network code so they can be tested.
// Runs every morning (daily-check.mjs). It does three jobs:
//  1. Touches Supabase, so the free plan never sees 7 idle days and pauses the project.
//  2. Counts Pro students and works out the Claude Console spend limit Marcus should have.
//  3. Emails Marcus whenever that limit needs raising, or this month's tutor spend is on
//     track to pass it. Each warning is sent once, not every morning.

const PER_STUDENT_USD = 14;   // a little over the US$13.50 tutor allowance per student
const SPARE_USD = 30;         // photo reading, testing, rounding
const MIN_LIMIT_USD = 100;

// Spend limit to set in the Claude Console for this many Pro students, rounded up to $10.
function recommendedLimit(proStudents) {
  const raw = proStudents * PER_STUDENT_USD + SPARE_USD;
  return Math.max(MIN_LIMIT_USD, Math.ceil(raw / 10) * 10);
}

// Same rule as isPro in server.js: active, or paid up to within the last 3 days.
function countPro(rows, now = new Date()) {
  return (rows || []).filter(p => p.plan === "pro" &&
    (!p.current_period_end || new Date(p.current_period_end).getTime() + 3 * 864e5 > now.getTime())).length;
}

// This month's spend so far, carried forward at the same daily rate to the month's end.
function projectedMonthSpend(spentSoFar, now = new Date()) {
  const day = now.getUTCDate();
  const days = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0)).getUTCDate();
  return day > 0 ? (spentSoFar / day) * days : spentSoFar;
}

/**
 * Decides what to email today. state is what was stored last time:
 * { limit: number the last raise email told Marcus to set, warnedMonth: "2026-12" }.
 * Returns { emails: [{subject, text}], state } with the state to store next.
 */
function decide({ proStudents, spentThisMonth, state, now = new Date() }) {
  const prev = state && Number(state.limit) ? Number(state.limit) : MIN_LIMIT_USD;
  const next = { limit: prev, warnedMonth: state && state.warnedMonth || null, students: proStudents };
  const emails = [];
  const want = recommendedLimit(proStudents);
  if (want > prev) {
    emails.push({
      subject: `Action needed: raise your Claude spend limit to US$${want}`,
      text: [
        `You now have ${proStudents} Pro student${proStudents === 1 ? "" : "s"}.`,
        ``,
        `Set the monthly spend limit in the Claude Console to at least US$${want} today, so Ask the Actuary doesn't stop for everyone when the limit is reached.`,
        ``,
        `How: console.anthropic.com, Settings, Limits (or Spending), monthly spend limit. Check auto-reload is still on.`,
        ``,
        `Rule used: ${proStudents} students x US$${PER_STUDENT_USD} + US$${SPARE_USD}, rounded up to the next US$10.`,
      ].join("\n"),
    });
    next.limit = want;
  }
  const month = now.toISOString().slice(0, 7);
  const projected = projectedMonthSpend(spentThisMonth, now);
  if (projected > next.limit * 0.8 && next.warnedMonth !== month) {
    emails.push({
      subject: `Claude spend is on track to reach your limit this month`,
      text: [
        `Tutor spend so far this month: about US$${spentThisMonth.toFixed(2)}.`,
        `At this rate the month ends near US$${projected.toFixed(0)}, which is over 80% of the US$${next.limit} limit.`,
        ``,
        `Raise the monthly spend limit in the Claude Console (console.anthropic.com) to at least US$${Math.ceil(projected * 1.3 / 10) * 10} so the tutor doesn't stop mid-month.`,
      ].join("\n"),
    });
    next.warnedMonth = month;
  }
  return { emails, state: next };
}

module.exports = { recommendedLimit, countPro, projectedMonthSpend, decide, PER_STUDENT_USD, SPARE_USD, MIN_LIMIT_USD };
