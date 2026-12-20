// Practice tracker: validation and the Pro-only handler.
const P = require("../netlify/functions/_lib/pro-core.js");
let pass = 0, fail = 0;
const ok = (c, m) => { c ? pass++ : (fail++, console.log("FAIL " + m)); console.log((c ? "PASS  " : "FAIL  ") + m); };
const s = P.sanitizePracticeLog;
const base = { subject: "chemistry", kind: "trial", title: "Barker 2024 Trial", done_on: "2026-12-10", marks: 78, out_of: 100 };
ok(s(base) && s(base).marks === 78 && s(base).kind === "trial", "valid paper is kept");
ok(s({ ...base, subject: "dance" }) === null, "unknown subject is refused");
ok(s({ ...base, marks: 101 }) === null, "mark above the total is refused");
ok(s({ ...base, done_on: "10/12/2026" }) === null, "bad date is refused");
ok(s({ ...base, kind: "weird" }).kind === "set", "unknown type becomes practice set");
const split = s({ ...base, lost_concept: 15, lost_working: 10, lost_careless: 5 });
ok(split.lost_concept === 15 && split.lost_working === 7 && split.lost_careless === 0, "lost-mark split can't exceed marks lost (22)");
ok(s({ ...base, title: "" }).title === "Practice", "empty title gets a default");
ok(s({ ...base, topics: "x".repeat(500) }).topics.length === 200, "topics are clipped");
(async () => {
  const store = [];
  const deps = { getUser: async t => (t === "good" ? { id: "u1" } : null), getProfile: async () => ({ plan: "pro" }), isPro: p => p && p.plan === "pro",
    listLog: async () => store.slice(), countLog: async () => store.length, insertLog: async (u, r) => store.push({ id: store.length + 1, ...r }), deleteLog: async (u, id) => store.splice(store.findIndex(r => r.id === id), 1) };
  let r = await P.handlePracticeLog({ token: "bad", body: { action: "list" } }, deps);
  ok(r.status === 401, "signed-out users are refused");
  r = await P.handlePracticeLog({ token: "good", body: { action: "list" } }, { ...deps, getProfile: async () => ({ plan: "free" }) });
  ok(r.status === 402, "free users are refused");
  r = await P.handlePracticeLog({ token: "good", body: { action: "add", row: base } }, deps);
  ok(r.status === 200 && r.body.rows.length === 1, "add returns the updated list");
  r = await P.handlePracticeLog({ token: "good", body: { action: "add", row: { ...base, marks: 200 } } }, deps);
  ok(r.status === 400, "invalid paper is refused with a message");
  r = await P.handlePracticeLog({ token: "good", body: { action: "delete", id: 1 } }, deps);
  ok(r.status === 200 && r.body.rows.length === 0, "delete removes the paper");
  const okRow = { subject: "chemistry", done_on: "2026-12-01", marks: 50, out_of: 100 };
  ok(P.sanitizePracticeLog({ ...okRow, done_on: "2026-02-31" }) === null, "impossible date refused");
  ok(P.sanitizePracticeLog({ ...okRow, done_on: "2031-01-01" }) === null, "future date refused");
  ok(!!P.sanitizePracticeLog(okRow) && P.sanitizePracticeLog(okRow).done_on === "2026-12-01", "real past date kept");
  console.log(`practice log: ${pass} PASS, ${fail} FAIL`);
  process.exit(fail ? 1 : 0);
})();

