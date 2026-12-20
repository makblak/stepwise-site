// "Practice with the Actuary" on the planner: marks from Ask the Actuary, by subject and topic.
(function () {
  const api = window.StepwiseAPI, TS = window.STEPWISE_TUTOR_SUBJECTS;
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  if (!$("pracRows") || !api || !api.practice) return;

  async function draw() {
    let rows = [];
    try { rows = await api.practice(); } catch (e) { return; }
    const by = {};
    for (const r of rows) {
      const s = by[r.subject] || (by[r.subject] = { marks: 0, outOf: 0, n: 0, topics: {} });
      s.marks += Number(r.marks); s.outOf += Number(r.out_of); s.n++;
      const t = s.topics[r.topic] || (s.topics[r.topic] = { marks: 0, outOf: 0 });
      t.marks += Number(r.marks); t.outOf += Number(r.out_of);
    }
    const ids = Object.keys(by);
    if (!ids.length) {
      $("pracRows").innerHTML = '<tr><td colspan="4" class="muted">No practice yet. Open Ask the Actuary and choose a subject, or use a Practise button in the marks you need.</td></tr>';
      return;
    }
    $("pracRows").innerHTML = ids.map(id => {
      const s = by[id], label = (TS.byId[id] || {}).label || id;
      const weak = Object.entries(s.topics).sort((a, b) => a[1].marks / a[1].outOf - b[1].marks / b[1].outOf).slice(0, 3)
        .map(([t, v]) => `${esc(t)} (${Math.round(100 * v.marks / v.outOf)}%)`).join(", ");
      const live = TS.byId[id] && TS.byId[id].live;
      return `<tr><th scope="row">${esc(label)}</th><td class="n" data-l="Marks, last 60 days"><b>${Math.round(100 * s.marks / s.outOf)}%</b><span class="rg">${s.marks} of ${s.outOf} marks, ${s.n} question${s.n === 1 ? "" : "s"}</span></td>` +
        `<td data-l="Weakest topics">${weak}</td><td>${live ? `<a class="btn line small" href="tutor.html?subject=${id}&start=practice">Practise</a>` : ""}</td></tr>`;
    }).join("");
  }
  // Drawn when Pro content shows (after sign-in), and again when the tab regains focus.
  const ready = () => { const el = document.querySelector("#pracSec [data-pro]"); return el && !el.hidden; };
  let tries = 0;
  const wait = setInterval(() => { if (ready()) { clearInterval(wait); draw(); } else if (++tries > 40) clearInterval(wait); }, 250);
  document.addEventListener("visibilitychange", () => { if (!document.hidden && ready()) draw(); });
})();
