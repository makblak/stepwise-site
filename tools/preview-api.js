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
    { created_at: day(13), goal: 95, p: 0.38, median: 94.2, lo: 90.4, hi: 96.6,
      inputs: { yearLevel: 12, subjects: [{ course: "English Advanced" }, { course: "Mathematics Advanced" }, { course: "Mathematics Extension 1" }, { course: "Chemistry" }, { course: "Physics" }] },
      focus: { hours: 10, rows: [{ course: "Chemistry", hours: 4, why: "Most ATAR gained per hour right now." }, { course: "Mathematics Extension 1", hours: 4, why: "Still worth hours after the bigger gains slow down." }, { course: "English Advanced", hours: 2, why: "Still worth hours after the bigger gains slow down." }] } },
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
  let nextChat = 3, tutorUsed = 1.9;
  const practice = [
    { subject: "mathematics-extension-1", topic: "Integration by substitution", marks: 4, out_of: 9 },
    { subject: "mathematics-extension-1", topic: "Inverse trigonometric functions", marks: 5, out_of: 6 },
    { subject: "mathematics-extension-1", topic: "Vectors and projectile motion", marks: 6, out_of: 10 },
    { subject: "chemistry", topic: "Equilibrium calculations (Kc)", marks: 3, out_of: 7 },
    { subject: "chemistry", topic: "Acid and base calculations", marks: 8, out_of: 9 },
  ].map(r => ({ ...r, created_at: day(2) }));
  const chats = [
    { id: 2, subject: "chemistry", title: "Le Chatelier and adding more reactant", updated_at: day(1) },
    { id: 1, subject: "mathematics-extension-1", title: "Integration by substitution question 7", updated_at: day(3) },
  ];
  const chatMsgs = {
    2: [{ role: "user", content: "Why does adding more N2 shift the Haber process equilibrium to the right?" },
        { role: "assistant", content: "Good question. Before I explain: what does Le Chatelier's principle say a system at equilibrium does when you change one of the conditions?" }],
    1: [{ role: "user", content: "Can you check my answer? I got $\\frac{1}{3}(x^2+1)^{3/2} + C$ for $\\int x\\sqrt{x^2+1}\\,dx$" },
        { role: "assistant", content: "That's right. With $u = x^2 + 1$, $du = 2x\\,dx$, so the integral is $\\frac{1}{2}\\int u^{1/2}\\,du = \\frac{1}{3}u^{3/2} + C$. Differentiating your answer gives back $x\\sqrt{x^2+1}$, so it checks out." }],
  };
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
    // Tutor: canned replies, so the page can be tried without an API key.
    async tutorChats() { return mode === "pro" ? chats.slice() : []; },
    async tutorMessages(id) { return (chatMsgs[id] || []).slice(); },
    async deleteChat(id) { const i = chats.findIndex(c => c.id === id); if (i >= 0) chats.splice(i, 1); return { status: 200, data: { ok: true } }; },
    async practiceLog(body) {
      this._log = this._log || [
        { id: 3, subject: "chemistry", kind: "trial", title: "Barker 2024 Trial", done_on: "2026-12-12", marks: 81, out_of: 100, minutes: 180, lost_concept: 8, lost_working: 6, lost_careless: 3, lost_time: 2, topics: "buffers, Ksp" },
        { id: 2, subject: "chemistry", kind: "hsc", title: "2023 HSC", done_on: "2026-12-05", marks: 74, out_of: 100, minutes: 175, lost_concept: 12, lost_working: 8, lost_careless: 4, lost_time: 2, topics: "titration curves, buffers" },
        { id: 1, subject: "mathematics-extension-1", kind: "topic", title: "Calculus topic test", done_on: "2026-12-01", marks: 38, out_of: 50, minutes: 60, lost_concept: 4, lost_working: 5, lost_careless: 3, lost_time: null, topics: "related rates" },
      ];
      if (body.action === "add") this._log.unshift({ id: Date.now(), ...body.row });
      if (body.action === "delete") this._log = this._log.filter(r => r.id !== body.id);
      return { status: 200, data: { rows: this._log.slice() } };
    },
    async report(body) { return { status: body && body.excerpt ? 200 : 400, data: { ok: true } }; },
    async tutorUsed() { return mode === "pro" ? tutorUsed : 0; },
    async practice() {
      if (mode !== "pro") return [];
      return practice.slice();
    },
    async tutor(body, onEvent) {
      if (mode !== "pro") return { status: 402, data: { message: "Stepwise Tutor is part of Pro." } };
      let c = chats.find(x => x.id === body.conversationId);
      if (!c) { c = { id: nextChat++, subject: body.subject, title: (body.text || "Photo question").slice(0, 60), updated_at: new Date().toISOString() }; chats.unshift(c); chatMsgs[c.id] = []; }
      tutorUsed += 0.02;
      onEvent({ t: "meta", conversationId: c.id, usedPct: Math.round(tutorUsed / 13.5 * 100), title: c.title });
      const full = /full|solution/i.test(body.text || "");
      const isPractice = /practice question/i.test(body.text || "");
      const isCheck = /check|my answer|I got/i.test(body.text || "");
      const reply = "*Preview reply: on the live site the Actuary answers your actual question.*\n\n" + (isPractice
        ? "Your Extension 1 target needs about 8 more marks, and integration by substitution is your weakest topic, so let's start there.\n\n**Question (3 marks).** Use the substitution $u = x^2 + 1$ to find $\\int_0^1 x\\sqrt{x^2+1}\\,dx$.\n\nHave a go and send me your working."
        : isCheck
        ? "**2 out of 3.**\n\n- Correct substitution and $du = 2x\\,dx$ (1 mark).\n- Correct antiderivative $\\frac{1}{3}u^{3/2}$ (1 mark).\n- You didn't change the limits to $u = 1$ and $u = 2$, so the final value is wrong. It should be $\\frac{1}{3}(2\\sqrt{2} - 1)$.\n\nNext: try one where you change the limits yourself."
        : full
        ? "Here's the full working for $y = x^2e^{3x}$.\n\n1. Product rule with $u = x^2$, $v = e^{3x}$: $u' = 2x$, $v' = 3e^{3x}$.\n2. $$\\frac{dy}{dx} = u'v + uv' = 2x\\,e^{3x} + 3x^2e^{3x}$$\n3. Take out the common factor $x\\,e^{3x}$:\n$$\\frac{dy}{dx} = x\\,e^{3x}(2 + 3x)$$\n\nCheck: at $x = 1$, both forms give $5e^3$."
        : "Let's take it one step at a time. What have you tried so far? If it's $y = x^2e^{3x}$, it's a product of two functions, so start with the product rule: $\\frac{d}{dx}(uv) = u'v + uv'$. What are $u$ and $v$?");
      for (let i = 0; i < reply.length; i += 12) { await new Promise(r => setTimeout(r, 18)); onEvent({ t: "d", v: reply.slice(i, i + 12) }); }
      chatMsgs[c.id].push({ role: "user", content: body.text || "(photo only)", had_image: !!body.image }, { role: "assistant", content: reply });
      onEvent(isCheck ? { t: "end", results: [{ topic: "Integration by substitution", marks: 2, outOf: 3 }] } : { t: "end" });
      if (isCheck) practice.unshift({ subject: c.subject, topic: "Integration by substitution", marks: 2, out_of: 3, created_at: new Date().toISOString() });
      return { status: 200, data: {} };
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

