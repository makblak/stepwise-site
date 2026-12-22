// ATAR Actuary page: inputs, results, account and upgrade flow.
(async function () {
  const api = window.StepwiseAPI, charts = window.StepwiseCharts, P = window.StepwisePro, G = window.StepwiseGoals;
  const $ = id => document.getElementById(id);
  const state = { user: null, pro: false, result: null, example: true, input: null, history: [] };
  // Pro can be sold only once it's switched on in js/config.js (and PRO_OPEN on the server).
  const proOpen = !!window.STEPWISE_PREVIEW || !!(window.STEPWISE_CONFIG || {}).proOpen;
  // One free try without an account, remembered in this browser (the server also caps it).
  const GUEST_KEY = "stepwise_guest_try";
  const guestUsed = () => { try { return localStorage.getItem(GUEST_KEY) === "1"; } catch (e) { return false; } };
  const markGuestUsed = () => { try { localStorage.setItem(GUEST_KEY, "1"); } catch (e) { /* private mode */ } };

  const ex = window.STEPWISE_EXAMPLE || (await fetch("example.json").then(r => r.json()));
  const courses = ex.courses;

  /* ---------- subject rows ---------- */
  const groups = [
    ["English", n => n.startsWith("English")],
    ["Mathematics", n => n.startsWith("Mathematics")],
    ["Science", n => /Biology|Chemistry|Physics|Science/.test(n)],
    ["Other subjects", () => true],
  ];
  function options(selected) {
    const used = new Set();
    let html = '<option value="">Choose a subject</option>';
    for (const [label, test] of groups) {
      const list = courses.filter(n => !used.has(n) && test(n));
      list.forEach(n => used.add(n));
      html += `<optgroup label="${label}">${list.map(n => `<option${n === selected ? " selected" : ""}>${n}</option>`).join("")}</optgroup>`;
    }
    return html;
  }
  let uid = 0;
  const val = v => (v === undefined || v === null ? "" : v);
  function addRow(d) {
    d = d || {};
    if (d.course && ex.aliases && ex.aliases[d.course]) d.course = ex.aliases[d.course]; // e.g. PDH&PE is now Health & Movement Science
    const i = uid++;
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td data-l="Subject"><select id="c-${i}" aria-label="Subject">${options(d.course)}</select></td>
      <td class="n" data-l="Latest mark %"><input id="r-${i}" type="number" inputmode="decimal" min="0" max="100" step="0.5" placeholder="%" aria-label="Latest mark percent" value="${val(d.raw)}"></td>
      <td class="n" data-l="Class average %"><input id="a-${i}" type="number" inputmode="decimal" min="0" max="100" step="0.5" placeholder="%" aria-label="Class average for that task, percent" value="${val(d.avg)}"></td>
      <td data-l="Rank in school"><div class="rank"><input id="k-${i}" type="number" inputmode="numeric" min="1" placeholder="–" aria-label="Rank" value="${val(d.rank)}"> of <input id="n-${i}" type="number" inputmode="numeric" min="1" placeholder="–" aria-label="Students in the course at your school" value="${val(d.cohort)}"></div></td>
      <td data-l="School cohort"><select id="s-${i}" aria-label="How strong your school's cohort is in this subject">
        <option value="unsure">Not sure</option><option value="strong">Strong</option><option value="above">Above average</option>
        <option value="average">Average</option><option value="below">Below average</option></select></td>
      <td class="rm"><button type="button" class="x" aria-label="Remove subject">×</button></td>`;
    tr.querySelector(`#s-${i}`).value = d.strength || "unsure";
    tr.querySelector(".x").addEventListener("click", () => { tr.remove(); stale(); });
    tr.addEventListener("input", stale);
    $("rows").appendChild(tr);
  }
  function setRows(subjects) { $("rows").innerHTML = ""; subjects.forEach(addRow); }
  function readInput() {
    const num = el => (el.value === "" ? undefined : Number(el.value));
    const subjects = [];
    $("rows").querySelectorAll("tr").forEach(tr => {
      const g = p => tr.querySelector(`[id^="${p}-"]`);
      if (!g("c").value) return;
      subjects.push({ course: g("c").value, raw: num(g("r")), avg: num(g("a")), rank: num(g("k")), cohort: num(g("n")), strength: g("s").value });
    });
    const hours = Math.min(60, Math.max(1, Math.round(Number($("hours").value) || 10)));
    return { goal: goalValue(), yearLevel: Number($("year").value), hours, subjects, targets: G.readCourses() };
  }
  const goalValue = () => Math.min(99.95, Math.max(30, Number($("goal").value) || 90));
  function stale() {
    if (state.result) $("msg").textContent = "Inputs changed. Run your plan to update.";
    $("msg").className = "msg";
  }

  /* ---------- rendering ---------- */
  const pct = x => Math.round(x * 100) + "%";
  const f2 = x => Number(x).toFixed(2);
  const fmtDate = iso => new Date(iso + "T00:00:00").toLocaleDateString("en-AU", { day: "numeric", month: "short" });
  // Chance read straight off the distribution, so the goal can change without a new run.
  const chanceFromHist = (hist, goal) => hist.bins.reduce((s, b) => s + ((b.from + b.to) / 2 >= goal ? b.share : 0), 0);

  function drawHeadline() {
    const r = state.result, goal = goalValue();
    $("goalEcho").textContent = f2(goal);
    const p = Math.abs(goal - r.goal) < 1e-9 ? r.base.p : chanceFromHist(r.base.hist, goal);
    $("pct").textContent = pct(p);
    $("range").innerHTML = `Likely range <b>${f2(r.base.lo)}</b> to <b>${f2(r.base.hi)}</b>, 8 times in 10. Middle estimate <b>${f2(r.base.median)}</b>.`;
    charts.dist($("dist"), r.base.hist, goal);
    if (Math.abs(goal - r.goal) > 1e-9) { $("msg").textContent = "Goal changed. Run your plan to update the marks you need and the changes below."; $("msg").className = "msg"; }
  }

  function render(r, isExample) {
    state.result = r; state.example = isExample;
    $("exampleNote").hidden = !isExample;
    drawHeadline();
    const useP = r.base.p > 0.02 && r.base.p < 0.98;
    const items = r.top.map((o, i) => {
      const how = o.step.places
        ? `Move up about ${o.step.places} place${o.step.places > 1 ? "s" : ""} in your school, or about ${o.step.marks} HSC mark${o.step.marks === 1 ? "" : "s"}`
        : `Lift your mark by about ${o.step.marks} HSC mark${o.step.marks === 1 ? "" : "s"}`;
      const when = o.next ? `, before your task on ${fmtDate(o.next)}` : "";
      const gain = useP ? `+${Math.max(0, Math.round(o.dP * 100))} pts<small>chance</small>` : `+${Math.max(0, o.dMedian).toFixed(2)}<small>ATAR</small>`;
      return `<li><span class="i">${i + 1}</span><span class="what"><b>${o.course}</b><span>${how}. About ${o.step.hours} hour${o.step.hours === 1 ? "" : "s"}${when}.</span></span><span class="gain">${gain}</span></li>`;
    });
    for (let k = 0; k < (r.locked || 0); k++) {
      items.push(`<li class="locked" aria-label="Hidden on the free plan"><span class="i">${r.top.length + k + 1}</span><span class="what"><b>Hidden subject</b><span>Available on Pro.</span></span><span class="gain">+0 pts<small>chance</small></span></li>`);
    }
    $("moves").innerHTML = items.join("") || '<li><span class="i">–</span><span class="what"><span>Add your subjects and run your plan.</span></span><span></span></li>';
    $("unlock").hidden = !(r.locked > 0);
    $("combined").hidden = !r.combined;
    if (r.combined) $("combined").innerHTML = `Doing all three takes your chance from <b>${pct(r.base.p)}</b> to <b>${pct(r.combined.p)}</b>, and your middle estimate to <b>${f2(r.combined.median)}</b>.`;
    const flags = [];
    if (!r.base.eligible) flags.push("An ATAR needs at least 10 units, including 2 units of English. Add your remaining subjects.");
    if (!r.breakdown) (r.notCounting || []).forEach(n => flags.push(`${n.course} counts towards your ATAR in about ${pct(n.counts)} of outcomes, so extra hours there may not change it.`));
    renderWhy(r);
    G.render(r);
    $("flags").hidden = !flags.length; $("flags").textContent = flags.join(" ");
    if (r.hourPlan) P.renderHours(r.hourPlan);
    renderNextStep(r, isExample);
    $("shareRow").hidden = isExample;
    $("reportBtn").hidden = isExample || !state.pro;
  }

  // The one thing to do next, linked straight into Ask the Actuary.
  function renderNextStep(r, isExample) {
    const box = $("nextStep");
    const first = r.hourPlan && r.hourPlan.rows && r.hourPlan.rows[0];
    const top = r.top && r.top[0];
    const course = first ? first.course : top ? top.course : null;
    if (isExample || !course || !r.base || !r.base.eligible) { box.hidden = true; box.innerHTML = ""; return; }
    const TS = window.STEPWISE_TUTOR_SUBJECTS, id = TS && TS.fromCourse(course), live = !!(id && TS.byId[id] && TS.byId[id].live);
    const name = esc(course);
    const what = first
      ? `<b>${name}</b>: ${first.hours} h this week. ${esc(first.why)}`
      : `<b>${name}</b> is where your next marks count most.`;
    const label = live ? esc(TS.byId[id].label) : name;
    const go = live
      ? `<a class="btn go small" href="tutor.html?subject=${id}&start=practice">${state.pro ? `Start your ${label} session` : `Practise ${label} with Ask the Actuary`}</a>${state.pro ? "" : ' <span class="small muted">Pro</span>'}`
      : `<a class="btn line small" href="#hoursSec">See your hours</a>`;
    box.innerHTML = `<span class="k">Your next step</span><p>${what}</p><div>${go}</div>`;
    box.hidden = false;
  }

  // Years as short ranges: [2021,2022,2023,2025] -> "2021–23, 2025"
  function yearSpan(ys) {
    const out = [];
    for (let i = 0; i < ys.length; i++) {
      let j = i;
      while (j + 1 < ys.length && ys[j + 1] === ys[j] + 1) j++;
      out.push(j > i ? `${ys[i]}–${String(ys[j]).slice(2)}` : String(ys[i]));
      i = j;
    }
    return out.join(", ");
  }
  const BASIS = { rank: "rank", mark: "latest mark", "mark vs average": "mark against class average" };
  function renderWhy(r) {
    const sec = $("whySec");
    if (!r.breakdown || !r.breakdown.length) { sec.hidden = true; return; }
    sec.hidden = false;
    $("insights").innerHTML = (r.insights || []).map(t => `<li>${esc(t)}</li>`).join("");
    $("bdRows").innerHTML = r.breakdown.map(b => {
      const cell = a => `<b>${a[1]}</b><span class="rg">${a[0]}–${a[2]}</span>`;
      const none = b.basis[0] === "none";
      const basis = none ? '<span class="warn">Nothing entered, so a state-average result is assumed</span>'
        : b.basis.map(k => BASIS[k] || k).join(" and ").replace(/^./, c => c.toUpperCase());
      return `<tr><th scope="row">${esc(b.course)}${b.outOf === 50 ? '<span class="unit">out of 50</span>' : ""}</th>
        <td class="n" data-l="Likely HSC mark">${cell(b.hsc)}</td><td class="n" data-l="Likely scaled mark">${cell(b.scaled)}</td>
        <td class="n" data-l="Band 6 or E4">${pct(b.top)}</td><td class="n" data-l="Counts in your ATAR">${pct(b.counts)}</td>
        <td class="basis" data-l="Based on">${basis}<span class="yrs">UAC data ${yearSpan(b.years)}</span></td></tr>`;
    }).join("");
  }
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  async function drawHistory() {
    if (!state.pro) { $("historySec").hidden = true; return; }
    const rows = await api.history();
    state.history = rows;
    $("historySec").hidden = !rows.length;
    charts.history($("histChart"), rows);
    $("histNote").textContent = rows.length < 2
      ? "Run your plan again after your next mark and your chart starts here."
      : `${rows.length} runs saved. The latest goal was ${f2(rows[rows.length - 1].goal)}.`;
    return rows;
  }

  /* ---------- account ---------- */
  function renderAccount(usage) {
    const a = $("acct");
    if (!state.user) {
      a.innerHTML = '<button class="btn line small" type="button" data-signin>Sign in</button>';
      $("usage").textContent = guestUsed()
        ? "Sign in for 3 free runs a month. No password needed."
        : "Your first run is free, no sign-in needed.";
      return;
    }
    const left = usage && usage.plan === "free" ? `${Math.max(0, usage.limit - usage.used)} of ${usage.limit} free runs left this month` : "";
    a.innerHTML = `<span class="who">${state.user.email}</span>` +
      (state.pro ? '<button class="btn line small" type="button" data-manage>Manage</button>' : (proOpen ? '<button class="btn go small" type="button" data-upgrade="month">Get Pro</button>' : "")) +
      '<button class="textbtn" type="button" data-signout>Sign out</button>';
    $("usage").innerHTML = state.pro ? "Pro: unlimited runs." : (left ? `<b>${left.split(" ")[0]}</b>${left.slice(left.indexOf(" "))}` : "Free plan: 3 runs a month.");
  }

  async function refreshProfile() {
    const prof = state.user ? await api.profile() : null;
    state.pro = !!(prof && prof.plan === "pro");
    state.strategist = !!(prof && prof.strategist);
    renderAccount(state.lastUsage);
    setProView();
    return prof;
  }

  // Show Pro sections to Pro accounts and the matching "Get Pro" teaser to everyone else.
  function setProView() {
    document.querySelectorAll("[data-pro]").forEach(el => { el.hidden = !state.pro; });
    document.querySelectorAll("[data-free]").forEach(el => { el.hidden = state.pro; });
    document.querySelectorAll("[data-strat-join]").forEach(el => { el.hidden = !!state.strategist; });
    document.querySelectorAll("[data-strat-on]").forEach(el => { el.hidden = !state.strategist; });
    if (state.result) $("reportBtn").hidden = state.example || !state.pro;
    if (!proOpen) {
      document.querySelectorAll("[data-upgrade]").forEach(b => { b.disabled = true; b.textContent = "Pro opens soon"; });
      document.querySelectorAll("tfoot [data-upgrade]").forEach((b, i) => { if (i > 0) b.hidden = true; });
      $("proClosed").hidden = false;
    }
  }

  api.onUser(async user => {
    state.user = user;
    await refreshProfile();
    if (state.pro) {
      P.loadTasks();
      const rows = await drawHistory();
      const last = rows && rows[rows.length - 1];
      if (last && last.inputs && state.example) {
        setRows(last.inputs.subjects); G.setCourses(last.inputs.targets); $("goal").value = f2(last.inputs.goal); $("year").value = String(last.inputs.yearLevel);
        $("msg").textContent = "Your saved subjects are loaded. Run your plan to see this week's result."; $("msg").className = "msg";
      }
    } else $("historySec").hidden = true;
  });

  /* ---------- actions ---------- */
  function openSignin(note) {
    $("signin").hidden = false; $("signinMsg").textContent = note || ""; $("signinMsg").className = "msg";
    setTimeout(() => $("email").focus(), 30);
  }
  const closeSignin = () => { $("signin").hidden = true; };

  async function run() {
    if (!api.configured) { $("msg").textContent = "Accounts aren't connected yet, so only the example works for now."; $("msg").className = "msg err"; return; }
    const guest = !state.user;
    if (guest && guestUsed()) { openSignin("You've used your free try. Sign in for 3 free runs a month. It's free, with no password."); return; }
    const input = readInput();
    if (!input.subjects.length) { $("msg").textContent = "Add at least one subject."; $("msg").className = "msg err"; return; }
    $("run").disabled = true; $("msg").textContent = "Working it out…"; $("msg").className = "msg";
    try {
      const { status, data } = await api.run(input);
      if (status === 200) {
        state.lastUsage = data.usage;
        render(data, false);
        $("msg").textContent = "";
        if (guest) {
          markGuestUsed();
          $("msg").innerHTML = 'That was your free try. <button class="textbtn" type="button" data-signin>Sign in free</button> for 3 runs a month.';
        }
        renderAccount(data.usage);
        state.input = input;
        if (state.pro) drawHistory();
      } else if (status === 402) {
        $("msg").innerHTML = `You've used your 3 free runs this month.` + (proOpen ? ` <button class="textbtn" type="button" data-upgrade="month">Get Pro for unlimited runs</button>` : " They reset on the 1st.");
        $("msg").className = "msg err";
      } else if (status === 429) {
        markGuestUsed();
        openSignin("Sign in to keep using the planner. It's free, with no password.");
        $("msg").textContent = "";
        renderAccount(null);
      } else if (status === 401) {
        openSignin("Your sign-in has expired. Enter your email to get a new link.");
        $("msg").textContent = "";
      } else {
        $("msg").textContent = data.message || "The planner couldn't run just now. Try again in a minute."; $("msg").className = "msg err";
      }
    } catch (e) {
      $("msg").textContent = "Couldn't reach the planner. Check your connection and try again."; $("msg").className = "msg err";
    } finally { $("run").disabled = false; }
  }

  async function upgrade(interval) {
    if (!proOpen) return;
    if (!state.user) { openSignin("Sign in first, then you can upgrade to Pro."); return; }
    const { status, data } = await api.checkout(interval);
    if (status === 200 && data.url) { location.href = data.url; return; }
    const box = interval === "strategist" && $("stratMsg") ? $("stratMsg") : $("msg");
    box.textContent = data.message || "Checkout couldn't start. Try again in a minute."; box.className = "msg err";
  }
  async function manage() {
    const { status, data } = await api.portal();
    if (status === 200 && data.url) location.href = data.url;
    else { $("msg").textContent = data.message || "Couldn't open subscription settings."; $("msg").className = "msg err"; }
  }

  document.addEventListener("click", e => {
    const start = e.target.closest("[data-start]");
    if (start) { e.preventDefault(); $("h-subj").scrollIntoView({ behavior: "smooth", block: "start" }); setTimeout(() => $("run").focus({ preventScroll: true }), 400); return; }
    const t = e.target.closest("[data-signin],[data-upgrade],[data-manage],[data-signout]");
    if (!t) return;
    if (t.hasAttribute("data-signin")) openSignin();
    if (t.hasAttribute("data-upgrade")) upgrade(t.getAttribute("data-upgrade"));
    if (t.hasAttribute("data-manage")) manage();
    if (t.hasAttribute("data-signout")) api.signOut();
  });
  $("signinClose").addEventListener("click", closeSignin);
  $("signin").addEventListener("click", e => { if (e.target === $("signin")) closeSignin(); });
  document.addEventListener("keydown", e => { if (e.key === "Escape") closeSignin(); });
  $("signinForm").addEventListener("submit", async e => {
    e.preventDefault();
    const m = $("signinMsg");
    try { await api.signIn($("email").value.trim()); m.textContent = "Check your email for the sign-in link."; m.className = "msg"; }
    catch (err) { m.textContent = err.message || "That didn't work. Check the email address and try again."; m.className = "msg err"; }
  });
  $("run").addEventListener("click", run);
  $("add").addEventListener("click", () => addRow());
  $("goal").addEventListener("input", () => state.result && drawHeadline());
  $("goal").addEventListener("change", () => { $("goal").value = f2(goalValue()); });
  $("year").addEventListener("change", stale);
  $("hours").addEventListener("change", stale);

  /* ---------- Pro tools, share card and report ---------- */
  P.setup({
    api, courses,
    getInput: readInput,
    // Fill the subject table from the tracker's latest results, then run the plan.
    applyLatest(latest) {
      const seen = new Set();
      $("rows").querySelectorAll("tr").forEach(tr => {
        const g = p => tr.querySelector(`[id^="${p}-"]`);
        const l = latest[g("c").value];
        if (!l) return;
        seen.add(g("c").value);
        const set = (p, v) => { if (v !== undefined && v !== null && !Number.isNaN(v)) g(p).value = v; };
        set("r", l.raw); g("a").value = l.avg === undefined ? "" : l.avg; set("k", l.rank); set("n", l.cohort);
      });
      Object.entries(latest).forEach(([course, l]) => { if (!seen.has(course)) addRow({ course, ...l }); });
      $("msg").textContent = "Updated from your tracker."; $("msg").className = "msg";
      $("h-subj").scrollIntoView({ block: "start" });
      run();
    },
  });
  $("shareBtn").addEventListener("click", async () => {
    if (!state.result) return;
    const goal = goalValue();
    const chance = Math.abs(goal - state.result.goal) < 1e-9 ? state.result.base.p : chanceFromHist(state.result.base.hist, goal);
    $("shareBtn").disabled = true;
    try {
      const how = await P.shareCard({ result: state.result, goal, chance });
      if (how === "downloaded") { $("msg").textContent = "Your share card was saved as an image."; $("msg").className = "msg"; }
    } catch (e) { $("msg").textContent = "The share card couldn't be made in this browser."; $("msg").className = "msg err"; }
    finally { $("shareBtn").disabled = false; }
  });
  $("reportBtn").addEventListener("click", async () => {
    if (!state.result || !state.pro) return;
    let chats = [];
    try { chats = api.tutorChats ? await api.tutorChats() : []; } catch (e) { /* report still prints */ }
    P.printReport({ result: state.result, input: state.input || readInput(), email: state.user && state.user.email, history: state.history, chats });
  });

  /* ---------- start with the example ---------- */
  G.setup({ onChange: stale });
  setRows(ex.input.subjects);
  G.setCourses(ex.input.targets);
  $("goal").value = f2(ex.goal);
  render(ex, true);
  renderAccount(null);
  setProView();

  // Back from Stripe: Pro can take a few seconds to arrive from the webhook.
  if (/[?&]upgraded=(1|strategist)/.test(location.search)) {
    $("msg").textContent = "Payment received. Switching your account to Pro…"; $("msg").className = "msg";
    for (let i = 0; i < 6 && !state.pro; i++) { await new Promise(r => setTimeout(r, 2000)); if (state.user) await refreshProfile(); }
    const strat = /upgraded=strategist/.test(location.search);
    $("msg").textContent = state.pro ? (strat ? "You're on Strategist. Check your email for how it works. Your strategist will contact you within two school days to arrange a free first meeting." : "You're on Pro. Run your plan to start your chart.") : "Your payment is still being confirmed. Refresh in a minute.";
    if (state.pro) drawHistory();
  }
})();

