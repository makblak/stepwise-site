// Preview-only stand-in for the server, used in the Claude preview. Never deployed.
// Runs the engine in the browser and fakes accounts, so Free and Pro can both be seen.
window.STEPWISE_PREVIEW = true;
(function () {
  const A = window.ATAR;
  let mode = "out", runs = 0;
  const day = n => new Date(Date.now() - n * 864e5).toISOString();
  const history = [ // made-up example points so the Pro chart has something to show
    { created_at: day(42), goal: 95, p: 0.27, median: 93.1, lo: 89.4, hi: 96.2 },
    { created_at: day(28), goal: 95, p: 0.33, median: 93.7, lo: 90.0, hi: 96.4 },
    { created_at: day(13), goal: 95, p: 0.38, median: 94.2, lo: 90.4, hi: 96.6 },
  ];
  const listeners = [];
  const user = () => (mode === "out" ? null : { email: mode === "pro" ? "parent@example.com" : "student@example.com" });
  function setMode(m) {
    mode = m;
    document.querySelectorAll(".preview-bar [data-mode]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.mode === m)));
    listeners.forEach(cb => cb(user()));
  }
  function shape(r, pro, hours, input) {
    const out = { goal: r.goal, base: r.base, top: pro ? r.top : r.top.slice(0, 1), notCounting: r.notCounting, breakdown: r.breakdown, insights: r.insights, byYear: r.byYear };
    if (pro) { out.combined = { p: r.combined.p, median: r.combined.median }; out.hourPlan = window.STEPWISE_PRO.hourPlan(r.all, hours || 10); }
    else out.locked = Math.max(0, r.top.length - 1);
    Object.assign(out, window.STEPWISE_GOALS.goalTools(input, pro));
    return out;
  }
  const ago = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
  let nextId = 4;
  const tasks = [ // made-up example tasks so the Pro tracker has something to show
    { id: 1, course: "Chemistry", task_date: ago(70), title: "Depth study", mark: 76, class_avg: 64, rank: 6, cohort: 40 },
    { id: 2, course: "Mathematics Advanced", task_date: ago(35), title: "Trial-style test", mark: 85, class_avg: 71, rank: 6, cohort: 60 },
    { id: 3, course: "Chemistry", task_date: ago(9), title: "Module 5 test", mark: 84, class_avg: 66, rank: 3, cohort: 40 },
  ];
  window.StepwiseAPI = {
    configured: true,
    onUser(cb) { listeners.push(cb); cb(user()); },
    async signIn() { setTimeout(() => { setMode("free"); document.getElementById("signin").hidden = true; }, 900); },
    async signOut() { setMode("out"); },
    async profile() { return mode === "out" ? null : { plan: mode === "pro" ? "pro" : "free" }; },
    async history() { return mode === "pro" ? history.slice() : []; },
    async run(input) {
      if (mode === "out") return { status: 401, data: {} };
      if (mode === "free" && runs >= 3) return { status: 402, data: { error: "limit" } };
      await new Promise(r => setTimeout(r, 50));
      const r = A.plan(input), pro = mode === "pro";
      if (!pro) runs++;
      else history.push({ created_at: new Date().toISOString(), goal: input.goal, p: r.base.p, median: r.base.median, lo: r.base.lo, hi: r.base.hi, inputs: input });
      const out = shape(r, pro, input.hours, input);
      out.usage = pro ? { plan: "pro" } : { plan: "free", used: runs, limit: 3 };
      return { status: 200, data: out };
    },
    async whatIf(input, changes) {
      if (mode !== "pro") return { status: 402, data: { message: "This is part of Pro." } };
      await new Promise(r => setTimeout(r, 50));
      return { status: 200, data: { rows: window.STEPWISE_PRO.whatIf(input, changes) } };
    },
    async assessments(action, extra) {
      if (mode !== "pro") return { status: 402, data: { message: "This is part of Pro." } };
      if (action === "add") {
        const r = extra.row;
        if (!r.course || !r.task_date || r.mark === "" || r.mark === null) return { status: 400, data: { message: "Add a subject, a date and a mark." } };
        const n = v => (v === null || v === "" ? null : Number(v));
        tasks.push({ id: nextId++, course: r.course, task_date: r.task_date, title: r.title || "Assessment task", mark: Number(r.mark), class_avg: n(r.class_avg), rank: n(r.rank), cohort: n(r.cohort) });
      }
      if (action === "delete") { const i = tasks.findIndex(t => t.id === extra.id); if (i >= 0) tasks.splice(i, 1); }
      return { status: 200, data: { rows: tasks.slice() } };
    },
    async checkout() { return { status: 500, data: { message: "Preview only. On the live site this opens Stripe Checkout. Use the Pro button at the bottom left to see Pro." } }; },
    async portal() { return { status: 500, data: { message: "Preview only. On the live site this opens Stripe's subscription settings." } }; },
  };
  document.addEventListener("DOMContentLoaded", () => {
    const bar = document.createElement("div");
    bar.className = "preview-bar";
    bar.innerHTML = 'Preview as <button type="button" data-mode="out">Signed out</button><button type="button" data-mode="free">Free</button><button type="button" data-mode="pro">Pro</button>';
    bar.addEventListener("click", e => { const b = e.target.closest("[data-mode]"); if (b) setMode(b.dataset.mode); });
    document.body.appendChild(bar);
    setMode(mode);
  });
})();

