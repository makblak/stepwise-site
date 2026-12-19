// Daily check rules: spend-limit recommendations and when Marcus gets emailed.
// Run: node tests/daily-check.test.js
const D = require("../netlify/functions/_lib/daily-core.js");
let fails = 0;
const ok = (label, cond) => { if (!cond) fails++; console.log(`${cond ? "PASS" : "FAIL"}  ${label}`); };

ok("0 students: floor of US$100", D.recommendedLimit(0) === 100);
ok("5 students: US$100", D.recommendedLimit(5) === 100);
ok("6 students: US$120 (84 + 30 = 114, up to 120)", D.recommendedLimit(6) === 120);
ok("10 students: US$170", D.recommendedLimit(10) === 170);
ok("25 students: US$380", D.recommendedLimit(25) === 380);
ok("50 students: US$730", D.recommendedLimit(50) === 730);
ok("limit always covers every student using their full allowance", [1, 7, 33, 120, 999].every(n => D.recommendedLimit(n) >= n * 13.5));

const now = new Date("2026-12-19T00:00:00Z");
ok("Pro counted: active, recent lapse within 3 days; not free or long lapsed",
  D.countPro([{ plan: "pro", current_period_end: "2027-01-10T00:00:00Z" }, { plan: "pro", current_period_end: "2026-12-17T00:00:00Z" },
    { plan: "pro", current_period_end: "2026-12-01T00:00:00Z" }, { plan: "free" }, { plan: "pro", current_period_end: null }], now) === 3);

let r = D.decide({ proStudents: 3, spentThisMonth: 1, state: null, now });
ok("few students, low spend: no email", r.emails.length === 0 && r.state.limit === 100);
r = D.decide({ proStudents: 6, spentThisMonth: 1, state: { limit: 100 }, now });
ok("6th student: one raise email naming US$120", r.emails.length === 1 && /US\$120/.test(r.emails[0].subject) && r.state.limit === 120);
r = D.decide({ proStudents: 6, spentThisMonth: 1, state: r.state, now });
ok("next morning, same count: not emailed again", r.emails.length === 0);
r = D.decide({ proStudents: 9, spentThisMonth: 1, state: { limit: 120 }, now });
ok("more students: emailed again with the higher figure", r.emails.length === 1 && /US\$160/.test(r.emails[0].subject));
r = D.decide({ proStudents: 4, spentThisMonth: 1, state: { limit: 160 }, now });
ok("students drop: no email, keeps the higher limit", r.emails.length === 0 && r.state.limit === 160);

// 19 days into December: US$70 so far projects to about US$114, over 80% of US$100.
r = D.decide({ proStudents: 2, spentThisMonth: 70, state: { limit: 100 }, now });
ok("spend on track to pass 80% of the limit: warning email", r.emails.length === 1 && /on track/.test(r.emails[0].subject) && r.state.warnedMonth === "2026-12");
r = D.decide({ proStudents: 2, spentThisMonth: 75, state: r.state, now });
ok("spend warning sent once a month only", r.emails.length === 0);
r = D.decide({ proStudents: 2, spentThisMonth: 75, state: { limit: 100, warnedMonth: "2026-12" }, now: new Date("2027-01-19T00:00:00Z") });
ok("and again in a new month if still on track", r.emails.length === 1);
ok("projection: US$10 by the 10th of a 31-day month is US$31", Math.abs(D.projectedMonthSpend(10, new Date("2026-12-10T05:00:00Z")) - 31) < 1e-9);

if (fails) { console.log(`\n${fails} check(s) failed`); process.exit(1); }
console.log("\nAll checks passed");
