// ATAR Actuary: weekly hour plan, compare a change, assessment tracker, share card and
// parent report. app.js wires these up; the server decides what each plan can see.
window.StepwisePro = (function () {
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const pct = x => Math.round(x * 100) + "%";
  const f2 = x => Number(x).toFixed(2);
  const fmtDate = iso => new Date(String(iso).slice(0, 10) + "T00:00:00").toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });
  const signed = (x, d = 0) => (x > 0 ? "+" : x < 0 ? "−" : "±") + Math.abs(x).toFixed(d);
  let ctx = null; // { api, courses, getInput, applyLatest, onTasks }

  /* ---------- weekly hour plan ---------- */
  function renderHours(hp) {
    if (!hp || !hp.rows || !hp.rows.length) {
      $("hoursIntro").textContent = "Run your plan to see how to split your hours this week.";
      $("hoursList").innerHTML = "";
      return;
    }
    const max = Math.max(...hp.rows.map(r => r.hours));
    $("hoursIntro").textContent = `Your ${hp.total} hours this week, split where they're worth the most right now:`;
    const TS = window.STEPWISE_TUTOR_SUBJECTS;
    $("hoursList").innerHTML = hp.rows.map(r => {
      const id = TS && TS.fromCourse(r.course), live = !!(id && TS.byId[id] && TS.byId[id].live);
      return `<li><span class="c">${esc(r.course)}</span><span class="hb"><i style="width:${Math.max(4, Math.round((r.hours / max) * 100))}%"></i></span>` +
        `<span class="h">${r.hours} h</span><span class="why">${esc(r.why)}</span>` +
        (live ? `<span class="wk"><span data-wk="${id}"></span><a href="tutor.html?subject=${id}&start=practice">Start session</a></span>` : "") + `</li>`;
    }).join("");
    fillWeek();
  }
  // This week in Ask the Actuary, beside each subject's hours.
  async function fillWeek() {
    const spots = [...document.querySelectorAll("#hoursList [data-wk]")];
    if (!spots.length || !ctx || !ctx.api || !ctx.api.practice) return;
    let rows = [];
    try { rows = await ctx.api.practice(); } catch (e) { return; }
    const weekAgo = Date.now() - 7 * 864e5;
    for (const el of spots) {
      const wk = rows.filter(r => r.subject === el.dataset.wk && new Date(r.created_at).getTime() >= weekAgo);
      const m = wk.reduce((a, r) => a + (Number(r.marks) || 0), 0), o = wk.reduce((a, r) => a + (Number(r.out_of) || 0), 0);
      el.textContent = wk.length ? `This week in Ask the Actuary: ${wk.length} question${wk.length === 1 ? "" : "s"}, ${m}/${o} marks` : "Not practised in Ask the Actuary this week";
      el.className = wk.length ? "" : "muted";
    }
  }

  /* ---------- compare a change ---------- */
  const TYPES = [["mark", "Change a mark"], ["rank", "Change a rank"], ["drop", "Drop a subject"], ["add", "Add a subject"]];
  function subjectOptions(type) {
    const current = ctx.getInput().subjects.map(s => s.course);
    const list = type === "add" ? ctx.courses.filter(c => !current.includes(c)) : current;
    return list.length ? list.map(c => `<option>${esc(c)}</option>`).join("") : '<option value="">Add subjects first</option>';
  }
  function syncAddButton() { $("addChange").hidden = $("changes").children.length >= 3; }
  function addChange() {
    const box = $("changes");
    if (box.children.length >= 3) return;
    const row = document.createElement("div");
    row.className = "change";
    row.innerHTML =
      `<select aria-label="Type of change">${TYPES.map(([v, l]) => `<option value="${v}">${l}</option>`).join("")}</select>` +
      `<select aria-label="Subject"></select>` +
      `<input type="number" inputmode="decimal" min="0" max="100" step="0.5" aria-label="New value">` +
      `<button type="button" class="x" aria-label="Remove this change">×</button>`;
    const [type, subj, val] = row.querySelectorAll("select, input");
    const refresh = () => {
      const keep = subj.value;
      subj.innerHTML = subjectOptions(type.value);
      if ([...subj.options].some(o => o.value === keep)) subj.value = keep;
      val.hidden = !(type.value === "mark" || type.value === "rank");
      val.placeholder = type.value === "rank" ? "New rank" : "New mark %";
      val.max = type.value === "rank" ? "1000" : "100";
    };
    type.addEventListener("change", () => { val.value = ""; refresh(); });
    subj.addEventListener("focus", refresh);
    row.querySelector(".x").addEventListener("click", () => { row.remove(); if (!box.children.length) addChange(); syncAddButton(); });
    row._refresh = refresh;
    refresh();
    box.appendChild(row);
    syncAddButton();
  }
  function readChanges() {
    const out = [];
    for (const row of $("changes").children) {
      const [type, subj, val] = row.querySelectorAll("select, input");
      if (!subj.value) continue;
      const c = { type: type.value, course: subj.value };
      if (c.type === "mark" || c.type === "rank") {
        if (val.value === "") continue;
        c[c.type === "mark" ? "raw" : "rank"] = Number(val.value);
      }
      out.push(c);
    }
    return out;
  }
  async function compare() {
    const msg = $("whatifMsg");
    const changes = readChanges();
    if (!changes.length) { msg.textContent = "Choose a change, and a new mark or rank where it asks for one."; msg.className = "msg err"; return; }
    $("compare").disabled = true; msg.textContent = "Comparing…"; msg.className = "msg";
    try {
      const { status, data } = await ctx.api.whatIf(ctx.getInput(), changes);
      if (status !== 200) { msg.textContent = data.message || "The comparison couldn't run just now."; msg.className = "msg err"; return; }
      msg.textContent = "";
      const base = data.rows[0];
      $("whatifRows").innerHTML = data.rows.map((r, i) => {
        if (r.error) return `<tr><th scope="row">${esc(r.label)}</th><td class="n" colspan="3" data-l="Result"><span class="down">${esc(r.error)}</span></td></tr>`;
        const dp = Math.round((r.p - base.p) * 100), dm = r.median - base.median;
        const cls = v => (v > 0 ? "up" : v < 0 ? "down" : "");
        const delta = i === 0 ? "" : `<span class="d ${cls(dp)}">${signed(dp)} pts</span>`;
        const deltaM = i === 0 ? "" : `<span class="d ${cls(dm)}">${signed(dm, 2)}</span>`;
        if (r.eligible === false) return `<tr><th scope="row">${esc(r.label)}</th><td class="n" colspan="3" data-l="Result"><span class="down">No ATAR: you'd have fewer than 10 units, or no English.</span></td></tr>`;
        const note = "";
        return `<tr><th scope="row">${esc(r.label)}${note}</th><td class="n" data-l="Chance of goal"><b>${pct(r.p)}</b>${delta}</td>` +
          `<td class="n" data-l="Middle estimate"><b>${f2(r.median)}</b>${deltaM}</td><td class="n" data-l="Likely range">${f2(r.lo)} to ${f2(r.hi)}</td></tr>`;
      }).join("");
      $("whatifOut").hidden = false;
    } catch (e) {
      msg.textContent = "Couldn't reach the planner. Check your connection and try again."; msg.className = "msg err";
    } finally { $("compare").disabled = false; }
  }

  /* ---------- assessment tracker ---------- */
  let tasks = [];
  function latestBySubject(rows) {
    const out = {};
    const sorted = rows.slice().sort((a, b) => (a.task_date < b.task_date ? -1 : a.task_date > b.task_date ? 1 : (a.id || 0) - (b.id || 0)));
    for (const r of sorted) {
      const prev = out[r.course] || {};
      const n = v => (v === null || v === undefined || v === "" ? undefined : Number(v));
      out[r.course] = { raw: n(r.mark), avg: n(r.class_avg), rank: n(r.rank) ?? prev.rank, cohort: n(r.cohort) ?? prev.cohort };
    }
    return out;
  }
  function trackerCourses() {
    const current = ctx.getInput().subjects.map(s => s.course);
    const rest = ctx.courses.filter(c => !current.includes(c));
    const keep = $("tCourse").value;
    $("tCourse").innerHTML = (current.length ? `<optgroup label="Your subjects">${current.map(c => `<option>${esc(c)}</option>`).join("")}</optgroup>` : "") +
      `<optgroup label="All subjects">${rest.map(c => `<option>${esc(c)}</option>`).join("")}</optgroup>`;
    if (keep && [...$("tCourse").options].some(o => o.value === keep)) $("tCourse").value = keep;
  }
  function renderTasks() {
    $("trackWrap").hidden = !tasks.length;
    $("useLatestRow").hidden = !tasks.length;
    const rows = tasks.slice().sort((a, b) => (a.task_date < b.task_date ? 1 : a.task_date > b.task_date ? -1 : (b.id || 0) - (a.id || 0)));
    $("trackRows").innerHTML = rows.map(t => {
      const mark = Number(t.mark), avg = t.class_avg === null || t.class_avg === undefined ? null : Number(t.class_avg);
      const vs = avg === null ? "–" : `<span class="${mark - avg >= 0 ? "up" : "down"}">${signed(mark - avg, mark % 1 || avg % 1 ? 1 : 0)}</span>`;
      const rank = t.rank ? `${t.rank}${t.cohort ? ` of ${t.cohort}` : ""}` : "–";
      return `<tr><th scope="row">${esc(t.course)}<span class="unit">${fmtDate(t.task_date)}</span></th>` +
        `<td data-l="Task">${esc(t.title || "Assessment task")}</td><td class="n" data-l="Mark"><b>${mark}%</b></td>` +
        `<td class="n" data-l="vs average">${vs}</td><td class="n" data-l="Rank">${rank}</td>` +
        `<td><button type="button" class="x" data-del="${t.id}" aria-label="Delete ${esc(t.title || "task")}">×</button></td></tr>`;
    }).join("");
    if (ctx.onTasks) ctx.onTasks(tasks);
  }
  async function loadTasks() {
    try {
      const { status, data } = await ctx.api.assessments("list");
      if (status === 200) { tasks = data.rows || []; renderTasks(); }
    } catch (e) { /* tracker stays empty; the rest of the page still works */ }
  }
  async function addTask(e) {
    e.preventDefault();
    const msg = $("trackMsg"), v = id => $(id).value;
    const row = {
      course: v("tCourse"), task_date: v("tDate"), title: v("tTitle").trim(), mark: v("tMark"),
      class_avg: v("tAvg") || null, rank: v("tRank") || null, cohort: v("tCohort") || null,
    };
    const today = new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
    if (row.task_date > today) { msg.textContent = "That date is in the future. Add the task once you have the mark."; msg.className = "msg err"; return; }
    msg.textContent = "Saving…"; msg.className = "msg";
    try {
      const { status, data } = await ctx.api.assessments("add", { row });
      if (status !== 200) { msg.textContent = data.message || "That task couldn't be saved."; msg.className = "msg err"; return; }
      tasks = data.rows; renderTasks();
      ["tTitle", "tMark", "tAvg", "tRank"].forEach(id => { $(id).value = ""; });
      msg.textContent = `Saved. Use your latest results in the planner when you're ready.`;
    } catch (err) { msg.textContent = "Couldn't save just now. Check your connection."; msg.className = "msg err"; }
  }
  async function deleteTask(id) {
    try {
      const { status, data } = await ctx.api.assessments("delete", { id });
      if (status === 200) { tasks = data.rows; renderTasks(); }
    } catch (e) { $("trackMsg").textContent = "Couldn't delete just now."; $("trackMsg").className = "msg err"; }
  }

  /* ---------- share card ---------- */
  function loadImage(src) {
    return new Promise(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
  }
  async function shareCard({ result, goal, chance }) {
    if (document.fonts && document.fonts.ready) await document.fonts.ready;
    const logo = await loadImage("img/stepwise-icon-dark.png");
    let blob;
    try { blob = await toPng(drawCard({ result, goal, chance, logo })); }
    catch (e) { blob = await toPng(drawCard({ result, goal, chance, logo: null })); } // logo blocked: card without it
    return deliver(blob);
  }
  const toPng = c => new Promise((res, rej) => { try { c.toBlob(b => (b ? res(b) : rej(new Error("empty"))), "image/png"); } catch (e) { rej(e); } });
  function drawCard({ result, goal, chance, logo }) {
    const W = 1080, H = 1350, c = document.createElement("canvas");
    c.width = W; c.height = H;
    const g = c.getContext("2d");
    const ink = "#0a0c10", paper = "#ffffff", blue = "#5fb3f9", mute = "#98a3b1", off = "#2f3a47";
    const sans = '"IBM Plex Sans", "Helvetica Neue", Arial, sans-serif', serif = '"Source Serif 4", Georgia, serif';
    g.fillStyle = ink; g.fillRect(0, 0, W, H);

    let x = 80;
    if (logo) { const h = 64, w = (logo.width / logo.height) * h; g.drawImage(logo, 80, 78, w, h); x = 80 + w + 22; }
    g.fillStyle = paper; g.font = `600 46px ${serif}`; g.textBaseline = "middle"; g.fillText("ATAR Actuary", x, 112);

    g.textBaseline = "alphabetic";
    g.fillStyle = mute; g.font = `600 44px ${sans}`; g.fillText(`My chance of ${f2(goal)} or more`, 80, 300);
    g.fillStyle = blue; g.font = `600 300px ${sans}`; g.fillText(pct(chance), 66, 590);
    g.fillStyle = paper; g.font = `500 42px ${sans}`;
    g.fillText(`Likely ATAR ${f2(result.base.lo)} to ${f2(result.base.hi)}`, 80, 680);
    g.fillStyle = mute; g.font = `500 36px ${sans}`; g.fillText(`Middle estimate ${f2(result.base.median)}`, 80, 734);

    // The spread of simulated outcomes, as on the page.
    const bins = result.base.hist.bins, top = 820, bottom = 1100, L = 80, R = W - 80;
    const x0 = bins[0].from, x1 = bins[bins.length - 1].to, max = Math.max(...bins.map(b => b.share)) || 1;
    const sx = v => L + ((v - x0) / (x1 - x0)) * (R - L);
    bins.forEach(b => {
      const bx = sx(b.from) + 2, bw = Math.max(2, sx(b.to) - sx(b.from) - 4), bh = (b.share / max) * (bottom - top);
      g.fillStyle = (b.from + b.to) / 2 >= goal ? blue : off;
      g.fillRect(bx, bottom - bh, bw, bh);
    });
    if (goal >= x0 && goal <= x1) {
      g.strokeStyle = paper; g.lineWidth = 3; g.setLineDash([12, 9]);
      g.beginPath(); g.moveTo(sx(goal), top - 20); g.lineTo(sx(goal), bottom); g.stroke(); g.setLineDash([]);
    }
    g.fillStyle = mute; g.font = `500 28px ${sans}`;
    g.fillText(f2(x0).replace(/\.00$/, ""), L, bottom + 44);
    g.textAlign = "right"; g.fillText(f2(x1).replace(/\.00$/, ""), R, bottom + 44); g.textAlign = "left";

    const live = !window.STEPWISE_PREVIEW && /\./.test(location.hostname) && !/claude/.test(location.hostname);
    g.fillStyle = mute; g.font = `500 28px ${sans}`;
    g.fillText("An estimate from UAC scaling data, not a prediction.", 80, 1218);
    g.fillStyle = paper; g.font = `600 36px ${sans}`;
    g.fillText(live ? `Try yours: ${location.hostname.replace(/^www\./, "")}/atar-actuary` : "Try yours: @stepwise.tutoring", 80, 1272);

    return c;
  }
  async function deliver(blob) {
    const file = new File([blob], "my-atar-chance.png", { type: "image/png" });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: "My ATAR chance" }); return "shared"; } catch (e) { if (e && e.name === "AbortError") return "cancelled"; }
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = file.name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    return "downloaded";
  }

  /* ---------- parent report (printed or saved as PDF) ---------- */
  function printReport({ result, input, email, history, chats }) {
    const r = result, today = new Date().toLocaleDateString("en-AU", { day: "numeric", month: "long", year: "numeric" });
    const subjects = (input.subjects || []).map(s => s.course).join(", ");
    const moves = (r.top || []).map(o => `<li><b>${esc(o.course)}</b>: about ${o.step.marks} HSC mark${o.step.marks === 1 ? "" : "s"}${o.step.places ? ` or ${o.step.places} school place${o.step.places === 1 ? "" : "s"}` : ""}, roughly ${o.step.hours} hour${o.step.hours === 1 ? "" : "s"}.</li>`).join("");
    const hours = r.hourPlan && r.hourPlan.rows.length
      ? `<table><thead><tr><th>Subject</th><th class="n">Hours</th><th>Why</th></tr></thead><tbody>${r.hourPlan.rows.map(h => `<tr><td>${esc(h.course)}</td><td class="n">${h.hours}</td><td>${esc(h.why)}</td></tr>`).join("")}</tbody></table>`
      : "<p>Not set this week.</p>";
    const bd = (r.breakdown || []).map(b => `<tr><td>${esc(b.course)}${b.outOf === 50 ? " (out of 50)" : ""}</td><td class="n">${b.hsc[1]} (${b.hsc[0]} to ${b.hsc[2]})</td><td class="n">${b.scaled[1]}</td><td class="n">${pct(b.counts)}</td></tr>`).join("");
    const recent = tasks.slice().sort((a, b) => (a.task_date < b.task_date ? 1 : -1)).slice(0, 6);
    const taskRows = recent.length
      ? `<table><thead><tr><th>Date</th><th>Subject</th><th>Task</th><th class="n">Mark</th><th class="n">Class avg</th><th class="n">Rank</th></tr></thead><tbody>${recent.map(t => `<tr><td>${fmtDate(t.task_date)}</td><td>${esc(t.course)}</td><td>${esc(t.title || "")}</td><td class="n">${Number(t.mark)}%</td><td class="n">${t.class_avg === null || t.class_avg === undefined ? "–" : Number(t.class_avg) + "%"}</td><td class="n">${t.rank ? t.rank + (t.cohort ? " of " + t.cohort : "") : "–"}</td></tr>`).join("")}</tbody></table>`
      : "<p>No tasks logged yet.</p>";
    const BAND = { safe: "Safe", likely: "Likely", reach: "Reach", long: "Long shot" };
    const courses = (r.courseChances || []).length
      ? `<section><h2>Course chances</h2><table><thead><tr><th>Preference</th><th>Course</th><th class="n">Selection rank</th><th class="n">Bonus points</th><th class="n">Chance</th><th></th></tr></thead><tbody>${r.courseChances.map((c, i) => `<tr><td>${i + 1}</td><td>${esc(c.name)}</td><td class="n">${f2(c.rank)}</td><td class="n">${c.adj || 0}</td><td class="n">${c.p < 0.01 ? "<1%" : c.p > 0.99 ? ">99%" : pct(c.p)}</td><td>${BAND[c.band]}${c.extra ? " (ATAR part only)" : ""}</td></tr>`).join("")}</tbody></table></section>`
      : "";
    const t = r.targets;
    const need = t && t.eligible && t.levels[0].reachable
      ? `<section><h2>Marks needed for ${f2(t.goal)}</h2><table><thead><tr><th>Subject</th><th class="n">Now (likely HSC mark)</th><th class="n">Even chance</th><th class="n">Strong chance</th></tr></thead><tbody>${t.now.map((n, i) => {
          const c = l => (l.reachable ? `${l.rows[i].hsc}${l.rows[i].rank ? `, rank ${l.rows[i].rank}` : ""}` : "out of reach");
          return `<tr><td>${esc(n.course)}${n.outOf === 50 ? " (out of 50)" : ""}</td><td class="n">${n.hsc}${n.rank ? `, rank ${n.rank} of ${n.cohort}` : ""}</td><td class="n">${c(t.levels[0])}</td><td class="n">${c(t.levels[1])}</td></tr>`;
        }).join("")}</tbody></table></section>`
      : "";
    const TS = window.STEPWISE_TUTOR_SUBJECTS;
    const SUBJ = TS ? Object.fromEntries(TS.SUBJECTS.map(x => [x.id, x.label])) : {};
    const monthAgo = Date.now() - 30 * 864e5;
    const recentChats = (chats || []).filter(c => new Date(c.updated_at).getTime() >= monthAgo);
    const bySubj = Object.entries(recentChats.reduce((m, c) => { m[c.subject] = (m[c.subject] || 0) + 1; return m; }, {})).map(([k, n]) => `${SUBJ[k] || k} ${n}`).join(", ");
    const tutor = recentChats.length
      ? `<section><h2>Ask the Actuary in the last 30 days</h2><p>${recentChats.length} chat${recentChats.length === 1 ? "" : "s"}: ${esc(bySubj)}.</p><ul>${recentChats.slice(0, 8).map(c => `<li>${fmtDate(c.updated_at)}, ${esc(SUBJ[c.subject] || "")}: ${esc(c.title)}</li>`).join("")}</ul></section>`
      : "";
    const trend = (history || []).slice(-4).map(h => `<li>${fmtDate(h.created_at)}: ${pct(Number(h.p))} chance of ${f2(h.goal)}, middle estimate ${f2(h.median)}</li>`).join("");

    $("report").innerHTML = `
      <h1>ATAR Actuary report</h1>
      <p class="meta">Prepared ${today}${email ? ` for ${esc(email)}` : ""}. Subjects: ${esc(subjects)}.</p>
      <div class="big">
        <div><b>${pct(r.base.p)}</b><span>chance of ${f2(r.goal)} or more</span></div>
        <div><b>${f2(r.base.median)}</b><span>middle estimate</span></div>
        <div><b>${f2(r.base.lo)}–${f2(r.base.hi)}</b><span>likely range (8 in 10)</span></div>
      </div>
      ${courses}
      ${need}
      <section><h2>Where study time counts most</h2><ol>${moves}</ol>
        ${r.combined ? `<p>Doing all of these together takes the chance from ${pct(r.base.p)} to ${pct(r.combined.p)}.</p>` : ""}</section>
      <section><h2>This week's hours</h2>${hours}</section>
      <section><h2>Subject by subject</h2><table><thead><tr><th>Subject</th><th class="n">Likely HSC mark</th><th class="n">Likely scaled mark</th><th class="n">Counts in ATAR</th></tr></thead><tbody>${bd}</tbody></table></section>
      <section><h2>Recent assessment results</h2>${taskRows}</section>
      ${tutor}
      ${trend ? `<section><h2>Chance over time</h2><ul>${trend}</ul></section>` : ""}
      <p class="fine">These are estimates for study planning, built from UAC's published scaling data for 2022 to 2026 and the marks and ranks entered. They are not a prediction or promise of any mark, ATAR or university offer. Course chances use the selection ranks and bonus points entered, which change every year. Scaling changes every year. ATAR Actuary by Stepwise Tutoring, not affiliated with UAC or NESA.</p>`;
    const done = () => { document.body.classList.remove("printing-report"); window.removeEventListener("afterprint", done); };
    window.addEventListener("afterprint", done);
    document.body.classList.add("printing-report");
    window.print();
    setTimeout(done, 1500); // some browsers don't fire afterprint
  }

  function setup(context) {
    ctx = context;
    addChange();
    // Keep each change's subject list in step with the subjects table (saved subjects load after this runs).
    const syncChanges = () => { for (const r of $("changes").children) if (r._refresh) r._refresh(); };
    new MutationObserver(syncChanges).observe($("rows"), { childList: true });
    $("rows").addEventListener("change", syncChanges);
    $("addChange").addEventListener("click", addChange);
    $("compare").addEventListener("click", compare);
    $("tDate").value = new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10); // today in the student's own time zone
    $("tCourse").addEventListener("focus", trackerCourses);
    trackerCourses();
    $("trackForm").addEventListener("submit", addTask);
    $("trackRows").addEventListener("click", e => { const b = e.target.closest("[data-del]"); if (b) deleteTask(Number(b.dataset.del)); });
    $("useLatest").addEventListener("click", () => ctx.applyLatest(latestBySubject(tasks)));
  }

  return { setup, renderHours, loadTasks, shareCard, printReport, latestBySubject, refreshCourses: trackerCourses };
})();
