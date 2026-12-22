// Ask the Actuary: the ATAR Actuary's tutor page. Account, chats, streaming replies, photos, practice.
(function () {
  const api = window.StepwiseAPI, R = window.StepwiseRender;
  const $ = id => document.getElementById(id);
  const cfg = window.STEPWISE_CONFIG || {};
  const proOpen = !!window.STEPWISE_PREVIEW || !!cfg.proOpen;
  const MONTHLY_USD = 13.5; // must match LIMITS.monthlyUsd in tutor-core.js
  const TS = window.STEPWISE_TUTOR_SUBJECTS;
  const label = id => (TS.byId[id] || {}).label || "";
  const PHOTO_MARK = "\n\n[Photo transcription]\n";
  const state = { user: null, pro: false, subject: "mathematics-advanced", conv: null, chats: [], sending: false, image: null, used: 0 };

  // Render the example conversation on the intro.
  document.querySelectorAll(".tut-sample .bubble").forEach(b => { b.innerHTML = R.render(b.textContent); });

  /* ---------- account ---------- */
  function renderAccount() {
    const a = $("acct");
    if (!state.user) { a.innerHTML = '<button class="btn line small" type="button" data-signin>Sign in</button>'; return; }
    a.innerHTML = `<span class="who">${R.esc(state.user.email)}</span><button class="textbtn" type="button" data-signout>Sign out</button>`;
  }
  async function refresh() {
    const prof = state.user ? await api.profile() : null;
    state.pro = !!(prof && prof.plan === "pro");
    renderAccount();
    $("intro").hidden = state.pro;
    $("app").hidden = !state.pro;
    $("introSignin").hidden = !!state.user;
    const proBtn = $("introPro");
    if (!proOpen) { proBtn.disabled = true; proBtn.textContent = "Pro opens soon"; }
    if (state.pro) { await fillSubjects(); await loadChats(); await updateUsed(); }
  }
  api.onUser(user => { state.user = user; refresh(); });

  /* ---------- chats ---------- */
  async function loadChats() {
    state.chats = await api.tutorChats();
    $("chats").innerHTML = state.chats.length
      ? state.chats.map(c => `<li><button type="button" data-chat="${c.id}"${state.conv && state.conv.id === c.id ? ' aria-current="true"' : ""}><span class="s">${R.esc(label(c.subject))}</span>${R.esc(c.title)}</button><button type="button" class="del" data-del="${c.id}" aria-label="Delete chat: ${R.esc(c.title)}" title="Delete chat">×</button></li>`).join("")
      : '<li class="none">Your chats will appear here.</li>';
  }
  async function updateUsed() {
    state.used = await api.tutorUsed();
    showUsed(Math.min(100, Math.round((state.used / MONTHLY_USD) * 100)));
  }
  function showUsed(pct) {
    if (typeof pct !== "number" || isNaN(pct)) return;
    $("used").textContent = `${pct}% of this month's tutor allowance used`;
  }
  // Subject list: the student's own subjects (from their latest planner run) first.
  const practiceAsk = (id, topic) => `Give me an HSC-style practice question in ${label(id)} on ${topic || "the topic most worth my time for my target marks"}.`;
  async function fillSubjects() {
    let mine = [], last = null, practice = [];
    try {
      const [h, p] = await Promise.all([api.history(), api.practice ? api.practice() : []]);
      last = h && h[h.length - 1];
      practice = p || [];
      mine = [...new Set(((last && last.inputs && last.inputs.subjects) || []).map(x => TS.fromCourse(x.course)).filter(Boolean))];
    } catch (e) { /* no history yet */ }
    const tag = s => (s.live ? "" : " (opening soon)");
    const opt = s => `<option value="${s.id}"${s.live || window.STEPWISE_PREVIEW_ALL ? "" : " disabled"}>${R.esc(s.label)}${tag(s)}</option>`;
    mine = mine.filter(id => TS.byId[id].live);
    let html = mine.length ? `<optgroup label="Your subjects">${mine.map(id => opt(TS.byId[id])).join("")}</optgroup>` : "";
    const groups = [...new Set(TS.SUBJECTS.map(s => s.group))];
    html += groups.map(g => `<optgroup label="${R.esc(g)}">${TS.SUBJECTS.filter(s => s.group === g && !mine.includes(s.id)).map(opt).join("")}</optgroup>`).join("");
    $("subjPick").innerHTML = html;
    const plan = renderFocus(last, practice);
    const params = new URLSearchParams(location.search);
    const want = params.get("subject");
    // Open on the subject the plan puts first, unless a link asked for another.
    setSubject(want && TS.byId[want] && TS.byId[want].live ? want : plan[0] || mine[0] || state.subject, false);
    if (params.get("start") === "practice" && !startedFromLink) {
      // One tap from the planner: start the session straight away, then tidy the address so a reload doesn't repeat it.
      startedFromLink = true;
      try { history.replaceState(null, "", location.pathname); } catch (e) { /* older browsers */ }
      const card = focusData.find(f => f.id === state.subject);
      send(practiceAsk(state.subject, card && card.weak && card.weak.topic));
    }
  }

  /* ---------- this week's plan, from the planner ---------- */
  let focusData = [];
  // Practice in one subject: weakest topic (last 60 days) and this week's totals.
  function practiceSummary(practice, id) {
    const rows = practice.filter(r => r.subject === id);
    const weekAgo = Date.now() - 7 * 864e5;
    const week = rows.filter(r => new Date(r.created_at).getTime() >= weekAgo);
    const by = {};
    for (const r of rows) { const t = by[r.topic] || (by[r.topic] = { topic: r.topic, marks: 0, outOf: 0 }); t.marks += Number(r.marks) || 0; t.outOf += Number(r.out_of) || 0; }
    const weak = Object.values(by).filter(t => t.outOf > 0).sort((a, b) => a.marks / a.outOf - b.marks / b.outOf)[0] || null;
    return {
      weak: weak && weak.marks / weak.outOf < 0.85 ? { topic: weak.topic, pct: Math.round((weak.marks / weak.outOf) * 100) } : null,
      week: { questions: week.length, marks: week.reduce((a, r) => a + (Number(r.marks) || 0), 0), outOf: week.reduce((a, r) => a + (Number(r.out_of) || 0), 0) },
    };
  }
  function renderFocus(last, practice) {
    const box = $("focus");
    focusData = [];
    const rows = last && last.focus && Array.isArray(last.focus.rows) ? last.focus.rows : [];
    const when = last ? new Date(last.created_at).toLocaleDateString("en-AU", { day: "numeric", month: "short" }) : "";
    if (!rows.length) {
      box.innerHTML = `<h2>This week's plan</h2><p>${last ? "Run your plan again to get this week's hour split, and it will appear here as sessions you can start." : "Run your plan first, and Ask the Actuary will turn it into this week's sessions."}</p>` +
        `<p><a class="btn line small" href="atar-actuary.html">${last ? "Update your plan" : "Run your plan"}</a></p>`;
      box.hidden = false; $("emptyHead").textContent = "Or ask about anything";
      return [];
    }
    focusData = rows.slice(0, 4).map(r => {
      const id = TS.fromCourse(r.course);
      const live = !!(id && TS.byId[id] && TS.byId[id].live);
      return { ...r, id: live ? id : null, ...(live ? practiceSummary(practice, id) : { weak: null, week: null }) };
    });
    const chance = typeof last.p === "number" || last.p ? ` Chance of ${Number(last.goal).toFixed(2)}: ${Math.round(Number(last.p) * 100)}%.` : "";
    box.innerHTML = `<h2>This week's plan</h2><p class="sub">From your plan on ${R.esc(when)}.${chance} Start where your hours count most. <a href="atar-actuary.html">Update your plan</a></p>` +
      `<ol class="focus-list">${focusData.map((f, i) => {
        const wk = !f.week ? "" : f.week.questions ? `This week: ${f.week.questions} question${f.week.questions === 1 ? "" : "s"}, ${f.week.marks}/${f.week.outOf} marks` : "Not started this week";
        const weak = f.weak ? `Weakest so far: ${R.esc(f.weak.topic)} (${f.weak.pct}%)` : "";
        const btn = f.id ? `<button class="btn ${i === 0 ? "go" : "line"} small" type="button" data-focus="${f.id}">Start ${R.esc(label(f.id))} session</button>` : `<span class="small muted">Not in Ask the Actuary yet</span>`;
        return `<li><div class="fh"><b>${R.esc(f.course)}</b><span class="h">${f.hours} h</span></div><p class="why">${R.esc(f.why || "")}</p>` +
          `${weak || wk ? `<p class="meta">${[weak, wk].filter(Boolean).join(" · ")}</p>` : ""}${btn}</li>`;
      }).join("")}</ol>`;
    box.hidden = false; $("emptyHead").textContent = "Or ask about anything";
    if (!state.conv) $("thread").scrollTop = 0; // show the plan from its first card
    return focusData.filter(f => f.id).map(f => f.id);
  }
  $("focus").addEventListener("click", e => {
    const b = e.target.closest("[data-focus]");
    if (!b || state.sending) return;
    const card = focusData.find(f => f.id === b.dataset.focus);
    setSubject(b.dataset.focus, false);
    send(practiceAsk(b.dataset.focus, card && card.weak && card.weak.topic));
  });
  function setSubject(s, locked) {
    state.subject = s;
    $("subjPick").value = s;
    $("subjPick").classList.toggle("locked", !!locked);
  }
  function newChat(subject) {
    state.conv = null;
    $("thread").innerHTML = "";
    $("thread").appendChild(emptyEl);
    $("chatTitle").textContent = "";
    $("quick").hidden = true;
    setSubject(subject || state.subject, false);
    loadChats();
    closeSide();
    refreshFocus();
    $("text").focus();
  }
  // Practice done since the page opened changes this week's totals, so redraw the plan cards.
  async function refreshFocus() {
    try {
      const [h, p] = await Promise.all([api.history(), api.practice ? api.practice() : []]);
      if (!state.conv) renderFocus(h && h[h.length - 1], p || []);
    } catch (e) { /* keep what is shown */ }
  }
  async function openChat(id) {
    const c = state.chats.find(x => x.id === id);
    if (!c) return;
    state.conv = { id: c.id, subject: c.subject, title: c.title };
    setSubject(c.subject, true);
    $("chatTitle").textContent = c.title;
    $("thread").innerHTML = '<p class="loading">Loading…</p>';
    const msgs = await api.tutorMessages(id);
    $("thread").innerHTML = "";
    msgs.forEach(m => addBubble(m.role, m.content, m.had_image));
    $("quick").hidden = !msgs.length;
    scrollDown();
    loadChats();
    closeSide();
  }
  const emptyEl = $("empty");
  let startedFromLink = false;
  $("startPractice").addEventListener("click", () => send(`Give me an HSC-style practice question in ${label(state.subject)} on the topic most worth my time for my target marks.`));

  /* ---------- messages ---------- */
  function addBubble(role, content, hadImage, imgSrc) {
    const row = document.createElement("div");
    row.className = `msg-row ${role === "user" ? "user" : "ai"}`;
    const b = document.createElement("div");
    b.className = "bubble";
    if (role === "user") {
      const [text, transcript] = String(content || "").split(PHOTO_MARK);
      let html = "";
      if (imgSrc) html += `<img class="sent-photo" src="${imgSrc}" alt="Photo you sent">`;
      else if (hadImage) html += `<span class="photo-chip">Photo</span>`;
      if (text && text !== "(photo only)") html += R.render(text);
      if (transcript) html += `<details class="transcript"><summary>What the tutor read from the photo</summary>${R.render(transcript)}</details>`;
      b.innerHTML = html;
    } else {
      b.innerHTML = content ? R.render(content) : '<span class="typing" aria-label="Thinking"><i></i><i></i><i></i></span>';
    }
    row.appendChild(b);
    if (role !== "user" && content) row.appendChild(reportBtn(b));
    if (emptyEl.parentNode) emptyEl.remove();
    $("thread").appendChild(row);
    return b;
  }
  // "Report this answer": a short note sent to Stepwise with the start of the reply, so wrong
  // answers get fixed. Inline form, no browser dialogs.
  function reportBtn(bubble) {
    const wrap = document.createElement("div");
    wrap.className = "report";
    wrap.innerHTML = '<button type="button" class="textbtn small">Report this answer</button>';
    wrap.querySelector("button").addEventListener("click", () => {
      wrap.innerHTML = '<form class="report-form"><label class="sr" for="rn">What looks wrong?</label>' +
        '<input type="text" maxlength="500" placeholder="What looks wrong? (optional)" aria-label="What looks wrong?">' +
        '<button class="btn line small" type="submit">Send report</button><button class="textbtn small" type="button" data-x>Cancel</button></form>';
      const f = wrap.querySelector("form");
      f.querySelector("[data-x]").addEventListener("click", () => { wrap.replaceWith(reportBtn(bubble)); });
      f.addEventListener("submit", async e => {
        e.preventDefault();
        f.querySelector("[type=submit]").disabled = true;
        const r = await api.report({ conversationId: state.conv ? state.conv.id : null, subject: state.subject, excerpt: bubble.textContent.slice(0, 1500), note: f.querySelector("input").value });
        wrap.innerHTML = r.status === 200 ? '<p class="muted small">Thanks. Stepwise will check this answer.</p>' : '<p class="msg err">The report couldn\'t be sent. Try again later.</p>';
      });
      f.querySelector("input").focus();
    });
    return wrap;
  }
  function scrollDown() { const t = $("thread"); t.scrollTop = t.scrollHeight; }
  const nearBottom = () => { const t = $("thread"); return t.scrollHeight - t.scrollTop - t.clientHeight < 120; };

  async function send(text) {
    if (state.sending) return;
    text = (text || "").trim();
    const image = state.image;
    if (!text && !image) { $("text").focus(); return; }
    state.sending = true; $("send").disabled = true; $("tutMsg").textContent = ""; $("tutMsg").className = "msg";
    addBubble("user", text || "(photo only)", false, image);
    $("text").value = ""; autosize(); clearImage();
    const bubble = addBubble("assistant", "");
    scrollDown();
    let reply = "", frame = 0, failed = null, results = [];
    const paint = () => { frame = 0; const stick = nearBottom(); bubble.innerHTML = R.render(reply) || bubble.innerHTML; if (stick) scrollDown(); };
    try {
      const res = await api.tutor({ subject: state.subject, text, image, conversationId: state.conv ? state.conv.id : null }, ev => {
        if (ev.t === "meta") {
          state.conv = { id: ev.conversationId, subject: state.subject, title: ev.title };
          setSubject(state.subject, true);
          $("chatTitle").textContent = ev.title || "";
          showUsed(ev.usedPct);
        } else if (ev.t === "d") {
          reply += ev.v;
          if (!frame) frame = requestAnimationFrame(paint);
        } else if (ev.t === "error") failed = ev.message;
        else if (ev.t === "end") {
          showUsed(ev.usedPct);
          if (ev.results && ev.results.length) results = ev.results;
          if (ev.title && state.conv) { state.conv.title = ev.title; $("chatTitle").textContent = ev.title; }
        }
      });
      if (res.status !== 200) failed = (res.data && res.data.message) || "The tutor couldn't answer just now. Try again in a minute.";
      if (res.status === 401) openSignin("Your sign-in has expired. Enter your email to get a new link.");
    } catch (e) {
      failed = "Couldn't reach the tutor. Check your connection and try again.";
    }
    if (frame) cancelAnimationFrame(frame);
    paint();
    if (failed) {
      if (!reply) bubble.closest(".msg-row").remove();
      $("tutMsg").textContent = failed; $("tutMsg").className = "msg err";
    }
    if (results.length) {
      const chip = document.createElement("p");
      chip.className = "logged";
      chip.textContent = results.map(r => `Recorded in your plan: ${r.topic}, ${r.marks}/${r.outOf}`).join(" · ");
      bubble.appendChild(chip);
    }
    if (reply) bubble.closest(".msg-row").appendChild(reportBtn(bubble));
    $("quick").hidden = !reply;
    state.sending = false; $("send").disabled = false;
    loadChats();
  }

  /* ---------- photos: shrunk in the browser before sending ---------- */
  async function shrink(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
      const max = 1600, k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement("canvas");
      c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
      const g = c.getContext("2d");
      g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
      g.drawImage(img, 0, 0, c.width, c.height);
      return c.toDataURL("image/jpeg", 0.85);
    } finally { URL.revokeObjectURL(url); }
  }
  function clearImage() { state.image = null; $("attach").hidden = true; $("photo").value = ""; }
  $("photo").addEventListener("change", async e => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    try {
      state.image = await shrink(f);
      $("attachImg").src = state.image; $("attach").hidden = false;
    } catch (err) {
      clearImage(); $("tutMsg").textContent = "That photo couldn't be opened. Try a JPEG or PNG."; $("tutMsg").className = "msg err";
    }
  });
  $("attachX").addEventListener("click", clearImage);

  /* ---------- composer ---------- */
  function autosize() { const t = $("text"); t.style.height = "auto"; t.style.height = Math.min(200, t.scrollHeight) + "px"; }
  $("text").addEventListener("input", autosize);
  const touch = matchMedia("(pointer: coarse)").matches;
  $("text").addEventListener("keydown", e => {
    if (e.key === "Enter" && !e.shiftKey && !touch && !e.isComposing) { e.preventDefault(); send($("text").value); }
  });
  $("composer").addEventListener("submit", e => { e.preventDefault(); send($("text").value); });
  $("quick").addEventListener("click", e => {
    const b = e.target.closest("[data-quick]");
    if (!b) return;
    const q = b.dataset.quick;
    if (q.endsWith(" ")) { $("text").value = q; autosize(); $("text").focus(); } // "Check my answer": student adds their answer
    else send(q);
  });
  // Changing subject during a chat starts a new chat in that subject.
  $("subjPick").addEventListener("change", e => {
    const v = e.target.value;
    if (state.conv) newChat(v); else setSubject(v, false);
  });
  $("newChat").addEventListener("click", () => newChat());
  $("chats").addEventListener("click", async e => {
    const del = e.target.closest("[data-del]");
    if (del) {
      // First tap asks, second tap deletes.
      if (!del.classList.contains("confirm")) {
        $("chats").querySelectorAll(".del.confirm").forEach(x => { x.classList.remove("confirm"); x.textContent = "×"; });
        del.classList.add("confirm"); del.textContent = "Delete"; return;
      }
      const id = Number(del.dataset.del);
      del.disabled = true;
      const r = await api.deleteChat(id);
      if (r.status !== 200) { del.disabled = false; del.textContent = "Try again"; return; }
      if (state.conv && state.conv.id === id) newChat(state.subject);
      await loadChats();
      return;
    }
    const b = e.target.closest("[data-chat]"); if (b) openChat(Number(b.dataset.chat));
  });

  // Chats drawer on phones
  function closeSide() { $("side").classList.remove("open"); $("sideToggle").setAttribute("aria-expanded", "false"); }
  $("sideToggle").addEventListener("click", () => {
    const open = !$("side").classList.contains("open");
    $("side").classList.toggle("open", open); $("sideToggle").setAttribute("aria-expanded", String(open));
  });

  /* ---------- sign-in and upgrade ---------- */
  function openSignin(note) { $("signin").hidden = false; $("signinMsg").textContent = note || ""; setTimeout(() => $("email").focus(), 30); }
  const closeSignin = () => { $("signin").hidden = true; };
  async function upgrade(interval) {
    if (!proOpen) return;
    if (!state.user) { openSignin("Sign in first, then you can get Pro."); return; }
    const { status, data } = await api.checkout(interval);
    if (status === 200 && data.url) location.href = data.url;
    else { $("introNote").textContent = data.message || "Checkout couldn't start. Try again in a minute."; }
  }
  document.addEventListener("click", e => {
    const t = e.target.closest("[data-signin],[data-upgrade],[data-signout]");
    if (!t) return;
    if (t.hasAttribute("data-signin")) openSignin();
    if (t.hasAttribute("data-upgrade")) upgrade(t.getAttribute("data-upgrade"));
    if (t.hasAttribute("data-signout")) api.signOut();
  });
  $("signinClose").addEventListener("click", closeSignin);
  $("signin").addEventListener("click", e => { if (e.target === $("signin")) closeSignin(); });
  document.addEventListener("keydown", e => { if (e.key === "Escape") { closeSignin(); closeSide(); } });
  $("signinForm").addEventListener("submit", async e => {
    e.preventDefault();
    const m = $("signinMsg");
    try { await api.signIn($("email").value.trim()); m.textContent = "Check your email for the sign-in link."; m.className = "msg"; }
    catch (err) { m.textContent = err.message || "That didn't work. Check the email address and try again."; m.className = "msg err"; }
  });
})();
