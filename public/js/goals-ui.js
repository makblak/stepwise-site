// ATAR Actuary: the courses a student is aiming for (inputs and chances) and the marks
// they need for their goal. app.js wires these up; the server decides what each plan sees.
window.StepwiseGoals = (function () {
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const f2 = x => Number(x).toFixed(2);
  const MAX = 5;
  const BAND = { safe: "Safe", likely: "Likely", reach: "Reach", long: "Long shot" };
  let onChange = () => {};

  /* ---------- course inputs ---------- */
  const val = v => (v === undefined || v === null ? "" : v);
  function syncAdd() { $("addCourse").hidden = $("crsRows").children.length >= MAX; }
  function addRow(d) {
    d = d || {};
    if ($("crsRows").children.length >= MAX) return;
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td data-l="Course"><input type="text" maxlength="60" placeholder="e.g. Commerce at UNSW" aria-label="Course name" value="${esc(val(d.name))}"></td>
      <td class="n" data-l="Selection rank"><input type="number" inputmode="decimal" min="30" max="99.95" step="0.05" placeholder="e.g. 90.00" aria-label="Selection rank" value="${val(d.rank)}"></td>
      <td class="n" data-l="Bonus points"><input type="number" inputmode="decimal" min="0" max="15" step="0.5" aria-label="Bonus points you expect" value="${val(d.adj === undefined ? 0 : d.adj)}"></td>
      <td class="chk"><label><input type="checkbox" aria-label="Also uses UCAT, interview or portfolio"${d.extra ? " checked" : ""}><span class="lbl">Also uses UCAT, an interview or a portfolio</span></label></td>
      <td><button type="button" class="x" aria-label="Remove course">×</button></td>`;
    tr.querySelector(".x").addEventListener("click", () => { tr.remove(); syncAdd(); onChange(); });
    tr.addEventListener("input", () => onChange());
    $("crsRows").appendChild(tr);
    syncAdd();
  }
  function setCourses(list) {
    $("crsRows").innerHTML = "";
    (list || []).slice(0, MAX).forEach(addRow);
    if (!$("crsRows").children.length) addRow();
  }
  function readCourses() {
    const out = [];
    $("crsRows").querySelectorAll("tr").forEach(tr => {
      const [name, rank, adj, extra] = tr.querySelectorAll("input");
      if (!name.value.trim() || rank.value === "") return;
      out.push({ name: name.value.trim(), rank: Number(rank.value), adj: adj.value === "" ? 0 : Number(adj.value), extra: extra.checked });
    });
    return out;
  }

  /* ---------- course chances ---------- */
  const chance = p => (p < 0.01 ? "<1%" : p > 0.99 ? ">99%" : Math.round(p * 100) + "%");
  function renderCourses(r) {
    const list = r.courseChances || [], locked = r.lockedCourses || 0;
    $("crsSec").hidden = !list.length && !locked;
    if ($("crsSec").hidden) return;
    const items = list.map((c, i) => {
      const need = c.adj ? `Selection rank ${f2(c.rank)}, less ${c.adj} bonus point${c.adj === 1 ? "" : "s"}: you need an ATAR of ${f2(c.atarNeeded)}.` : `Selection rank ${f2(c.rank)}.`;
      return `<li><span class="i">${i + 1}</span><span class="what"><b>${esc(c.name)}<span class="chip ${c.band}">${BAND[c.band]}</span></b>` +
        `<span>${need}${c.extra ? " Chance covers the ATAR part only." : ""}</span></span><span class="gain">${chance(c.p)}<small>chance</small></span></li>`;
    });
    for (let k = 0; k < locked; k++) {
      items.push(`<li class="locked" aria-label="Hidden on the free plan"><span class="i">${list.length + k + 1}</span><span class="what"><b>Hidden course</b><span>Available on Pro.</span></span><span class="gain">00%<small>chance</small></span></li>`);
    }
    $("crsOut").innerHTML = items.join("");
    $("crsUnlock").hidden = !locked;
    const prefs = r.prefs || [];
    $("prefs").hidden = !prefs.length;
    $("prefs").innerHTML = prefs.map(n => `<li${n.kind === "warn" ? ' class="warn"' : ""}>${esc(n.text)}</li>`).join("");
  }

  /* ---------- marks you need ---------- */
  const about = g => (Math.abs(g) < 1 ? "less than 1 HSC mark" : `about ${Math.round(Math.abs(g))} HSC mark${Math.round(Math.abs(g)) === 1 ? "" : "s"}`);
  function summary(t) {
    const [even, strong] = t.levels;
    const goal = f2(t.goal);
    if (!even.reachable) return `${goal} is out of reach on these subjects, even with very large gains in every one. Try a lower goal, or compare adding or dropping a subject.`;
    if (strong.already) return `You already have a strong chance of ${goal} on your current marks. You could slip ${about(even.gap)} per subject and still keep an even chance.`;
    if (even.already) return strong.reachable
      ? `You already have an even chance of ${goal}. For a strong chance, lift every subject by ${about(strong.gap)}.`
      : `You already have an even chance of ${goal}. A strong chance is out of reach on these subjects.`;
    if (!strong.reachable) return `For an even chance of ${goal}, lift every subject by ${about(even.gap)}. A strong chance is out of reach on these subjects.`;
    return `For an even chance of ${goal}, lift every subject by ${about(even.gap)}. For a strong chance, ${about(strong.gap)}.`;
  }
  function cell(row, now, outOf) {
    if (!row) return '<td class="n">–</td>';
    const up = now && row.hsc > now.hsc ? `<span class="up">+${row.hsc - now.hsc}</span>` : "";
    const rank = row.rank ? `<span class="sub">Rank ${row.rank}${now && now.cohort ? ` of ${now.cohort}` : ""}</span>` : "";
    const task = row.task !== null && row.task !== undefined ? `<span class="sub">Task mark ${row.task}%</span>` : "";
    return `<b>${row.hsc}</b>${up}${outOf === 50 ? '<span class="sub">out of 50</span>' : ""}${rank}${task}`;
  }
  function renderNeed(r) {
    $("needGoal").textContent = f2(r.goal);
    const t = r.targets;
    if (!t) { $("needSummary").textContent = "Run your plan to see the marks you need."; $("needRows").innerHTML = ""; return; }
    if (!t.eligible) {
      $("needSummary").textContent = "An ATAR needs at least 10 units, including 2 units of English. Add your remaining subjects to see the marks you need.";
      $("needRows").innerHTML = ""; return;
    }
    $("needSummary").textContent = summary(t);
    const [even, strong] = t.levels;
    $("needRows").innerHTML = t.now.map((n, i) => {
      const nowCell = `<b>${n.hsc}</b>${n.outOf === 50 ? '<span class="sub">out of 50</span>' : ""}${n.rank ? `<span class="sub">Rank ${n.rank} of ${n.cohort}</span>` : ""}${n.task !== null ? `<span class="sub">Task mark ${n.task}%</span>` : ""}`;
      const lv = l => (l.reachable ? cell(l.rows[i], n, n.outOf) : '<span class="sub">Out of reach</span>');
      const TS = window.STEPWISE_TUTOR_SUBJECTS, id = TS && TS.fromCourse(n.course), live = id && TS.byId[id].live;
      const go = live ? `<a class="btn line small" href="tutor.html?subject=${id}&start=practice">Practise</a>` : "";
      return `<tr><th scope="row">${esc(n.course)}</th><td class="n now" data-l="Now">${nowCell}</td>` +
        `<td class="n" data-l="Even chance">${lv(even)}</td><td class="n" data-l="Strong chance">${lv(strong)}</td><td class="go">${go}</td></tr>`;
    }).join("");
  }

  function render(r) { renderCourses(r); renderNeed(r); }
  function setup(ctx) {
    onChange = ctx.onChange || onChange;
    $("addCourse").addEventListener("click", () => { addRow(); onChange(); });
  }
  return { setup, setCourses, readCourses, render };
})();
