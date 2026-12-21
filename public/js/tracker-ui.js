// Practice tracker on the planner: log past papers, trials, topic tests and practice sets,
// then see the trend, where lost marks go, and the topics flagged in each subject.
(function () {
  const api = window.StepwiseAPI, TS = window.STEPWISE_TUTOR_SUBJECTS;
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  if (!$("logForm") || !api || !api.practiceLog || !TS) return;
  const KIND = { hsc: "Past HSC paper", trial: "Trial", topic: "Topic test", set: "Practice set" };
  const LOST = [["lost_concept", "concept"], ["lost_working", "working"], ["lost_careless", "careless"], ["lost_time", "time"]];
  const pct = r => (100 * Number(r.marks)) / Number(r.out_of);
  let rows = [];

  // Subjects: the student's own planner subjects first, then the rest.
  function fillSubjects() {
    const mine = [];
    document.querySelectorAll("#rows tr").forEach(tr => {
      const el = tr.querySelector('[id^="c-"]');
      const id = el && TS.fromCourse(el.value);
      if (id && !mine.includes(id)) mine.push(id);
    });
    const opt = s => `<option value="${s.id}">${esc(s.label)}</option>`;
    const rest = TS.SUBJECTS.filter(s => !mine.includes(s.id));
    const prev = $("lgSubj").value;
    $("lgSubj").innerHTML = (mine.length ? `<optgroup label="Your subjects">${mine.map(id => opt(TS.byId[id])).join("")}</optgroup><optgroup label="All subjects">` : "") + rest.map(opt).join("") + (mine.length ? "</optgroup>" : "");
    if (prev) $("lgSubj").value = prev;
  }

  function summary() {
    const by = {};
    for (const r of rows) (by[r.subject] = by[r.subject] || []).push(r);
    const ids = Object.keys(by);
    if (!ids.length) { $("logSum").innerHTML = '<tr><td colspan="6" class="muted">Nothing logged yet. Add your first paper above.</td></tr>'; return; }
    $("logSum").innerHTML = ids.map(id => {
      const list = by[id].slice().sort((a, b) => (a.done_on < b.done_on ? -1 : 1)); // oldest first
      const avg = list.reduce((a, r) => a + pct(r), 0) / list.length;
      // Trend: average of the latest three against the three before them.
      let trend = '<span class="muted">Needs 2+ papers</span>';
      if (list.length >= 2) {
        const recent = list.slice(-3), before = list.slice(-6, -3).length ? list.slice(-6, -3) : list.slice(0, -recent.length).length ? list.slice(0, -recent.length) : list.slice(0, 1);
        const d = recent.reduce((a, r) => a + pct(r), 0) / recent.length - before.reduce((a, r) => a + pct(r), 0) / before.length;
        trend = `<span class="${d >= 0.5 ? "up" : d <= -0.5 ? "down" : ""}">${d >= 0 ? "+" : ""}${d.toFixed(1)} pts</span>`;
      }
      const lost = {}; let lostTotal = 0;
      for (const r of list) for (const [k, name] of LOST) if (r[k] !== null && r[k] !== undefined) { lost[name] = (lost[name] || 0) + Number(r[k]); lostTotal += Number(r[k]); }
      const where = lostTotal ? Object.entries(lost).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).map(([n, v]) => `${n} ${Math.round((100 * v) / lostTotal)}%`).join(", ") : '<span class="muted">Not recorded</span>';
      const topics = [...new Set(list.slice().reverse().flatMap(r => (r.topics || "").split(/[,;]/).map(t => t.trim()).filter(Boolean)))].slice(0, 5);
      const s = TS.byId[id] || { label: id };
      return `<tr><th scope="row">${esc(s.label)}<span class="rg">${list.length} paper${list.length === 1 ? "" : "s"}</span></th>` +
        `<td class="n" data-l="Average"><b>${avg.toFixed(1)}%</b></td><td class="n" data-l="Trend">${trend}</td>` +
        `<td data-l="Where marks go">${where}</td><td data-l="Topics to revisit">${topics.length ? esc(topics.join(", ")) : '<span class="muted">None flagged</span>'}</td>` +
        `<td>${s.live ? `<a class="btn line small" href="tutor.html?subject=${id}&start=practice">Practise</a>` : ""}</td></tr>`;
    }).join("");
  }

  function list() {
    $("logRows").innerHTML = rows.length ? rows.map(r => {
      const s = TS.byId[r.subject] || { label: r.subject };
      return `<tr><td data-l="Date">${esc(new Date(String(r.done_on).slice(0, 10) + "T00:00:00").toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" }))}</td><td data-l="Subject">${esc(s.label)}</td><td data-l="Paper">${esc(r.title)}<span class="rg">${KIND[r.kind] || ""}${r.minutes ? `, ${r.minutes} min` : ""}</span></td>` +
        `<td class="n" data-l="Mark"><b>${Number(r.marks)}/${Number(r.out_of)}</b><span class="rg">${pct(r).toFixed(1)}%</span></td><td data-l="Topics">${esc(r.topics || "")}</td>` +
        `<td><button class="x" type="button" data-del="${r.id}" aria-label="Delete ${esc(r.title)}">×</button></td></tr>`;
    }).join("") : '<tr><td colspan="6" class="muted">Nothing logged yet.</td></tr>';
  }

  function draw() { summary(); list(); }

  async function load() {
    const r = await api.practiceLog({ action: "list" });
    if (r.status === 200) { rows = (r.data && r.data.rows) || []; draw(); }
  }

  $("logForm").addEventListener("submit", async e => {
    e.preventDefault();
    const v = id => $(id).value.trim();
    const n = id => (v(id) === "" ? null : Number(v(id)));
    const row = { subject: v("lgSubj"), kind: v("lgKind"), title: v("lgTitle"), done_on: v("lgDate"), marks: n("lgMarks"), out_of: n("lgOut"), minutes: n("lgMin"),
      lost_concept: n("lgC"), lost_working: n("lgW"), lost_careless: n("lgK"), lost_time: n("lgT"), topics: v("lgTopics") };
    const msg = $("lgMsg");
    if (!row.done_on || row.marks === null || !row.out_of) { msg.className = "msg err"; msg.textContent = "Add the date, your mark and what it was out of."; return; }
    if (row.marks > row.out_of) { msg.className = "msg err"; msg.textContent = "Your mark is higher than the total."; return; }
    if (row.done_on > new Date(Date.now() + 864e5).toISOString().slice(0, 10)) { msg.className = "msg err"; msg.textContent = "That date is in the future. Log a paper once you've done it."; return; }
    const lostSum = ["lost_concept", "lost_working", "lost_careless", "lost_time"].reduce((a, k) => a + (row[k] || 0), 0);
    if (lostSum > row.out_of - row.marks + 1e-9) { msg.className = "msg err"; msg.textContent = `The lost marks add up to ${lostSum}, but you lost ${row.out_of - row.marks}.`; return; }
    msg.className = "msg"; msg.textContent = "Saving…";
    const r = await api.practiceLog({ action: "add", row });
    if (r.status === 200) {
      rows = (r.data && r.data.rows) || []; draw();
      ["lgTitle", "lgMarks", "lgOut", "lgMin", "lgC", "lgW", "lgK", "lgT", "lgTopics"].forEach(id => { $(id).value = ""; });
      msg.textContent = "Added.";
    } else { msg.className = "msg err"; msg.textContent = (r.data && r.data.message) || "That couldn't be saved. Try again."; }
  });

  $("logRows").addEventListener("click", async e => {
    const b = e.target.closest("[data-del]");
    if (!b) return;
    b.disabled = true;
    const r = await api.practiceLog({ action: "delete", id: Number(b.dataset.del) });
    if (r.status === 200) { rows = (r.data && r.data.rows) || []; draw(); } else b.disabled = false;
  });

  $("lgDate").value = new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10); // today in the student's own time zone
  const ready = () => { const el = document.querySelector("#pracSec [data-pro]"); return el && !el.hidden; };
  let tries = 0;
  const wait = setInterval(() => { if (ready()) { clearInterval(wait); fillSubjects(); load(); } else if (++tries > 40) clearInterval(wait); }, 250);
  $("lgSubj").addEventListener("focus", fillSubjects);
})();
