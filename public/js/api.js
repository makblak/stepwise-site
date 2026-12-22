// Talks to Supabase (sign-in, profile, history) and the Netlify functions (planner, billing).
window.StepwiseAPI = (function () {
  const cfg = window.STEPWISE_CONFIG || {};
  const configured = window.supabase && /^https:\/\//.test(cfg.supabaseUrl || "");
  // Supabase guards the saved sign-in with a browser lock shared by every tab. Its default waits
  // forever, so one stuck tab (asleep in the background, say) froze every button in the others.
  // This lock gives up waiting after 8 seconds and takes the lock over instead.
  async function authLock(name, timeout, fn) {
    const locks = typeof navigator !== "undefined" && navigator.locks;
    if (!locks) return fn();
    if (timeout === 0) {
      return locks.request(name, { ifAvailable: true }, async l => {
        if (!l) { const e = new Error("sign-in lock busy"); e.isAcquireTimeout = true; throw e; }
        return fn();
      });
    }
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), timeout > 0 ? timeout : 8000);
    let got = false;
    try {
      return await locks.request(name, { signal: ac.signal }, async () => { got = true; clearTimeout(timer); return fn(); });
    } catch (e) {
      if (got) throw e;
      clearTimeout(timer);
      return locks.request(name, { steal: true }, async () => fn());
    }
  }
  const sb = configured ? window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, { auth: { lock: authLock } }) : null;

  // Where a visitor came from (an ad's utm_source and utm_campaign), kept for 30 days from the first visit
  // and attached to a checkout, so Stripe shows which ad each subscriber came from.
  const REF_KEY = "stepwise_ref";
  try {
    const q = new URLSearchParams(location.search);
    const src = q.get("utm_source"), camp = q.get("utm_campaign");
    const old = JSON.parse(localStorage.getItem(REF_KEY) || "null");
    if (src && !(old && Date.now() - old.at < 30 * 864e5)) localStorage.setItem(REF_KEY, JSON.stringify({ source: src, campaign: camp || "", at: Date.now() }));
  } catch (e) { /* storage blocked: no attribution */ }
  function ref() {
    try { const r = JSON.parse(localStorage.getItem(REF_KEY) || "null"); return r && Date.now() - r.at < 30 * 864e5 ? { source: r.source, campaign: r.campaign } : null; }
    catch (e) { return null; }
  }

  async function token() {
    if (!sb) return null;
    const { data } = await sb.auth.getSession();
    return data.session ? data.session.access_token : null;
  }
  async function call(name, body) {
    const t = await token();
    const r = await fetch(`/.netlify/functions/${name}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(t ? { Authorization: `Bearer ${t}` } : {}) },
      body: JSON.stringify(body || {}),
    });
    let data = {};
    try { data = await r.json(); } catch (e) { /* empty body */ }
    return { status: r.status, data };
  }

  return {
    configured: !!sb,
    onUser(cb) {
      if (!sb) { cb(null); return; }
      sb.auth.getSession().then(({ data }) => cb(data.session ? data.session.user : null));
      sb.auth.onAuthStateChange((_e, s) => cb(s ? s.user : null));
    },
    async signIn(email) {
      if (!sb) throw new Error("Sign-in isn't set up yet.");
      const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: location.origin + location.pathname } });
      if (error) throw error;
    },
    async signOut() { if (sb) await sb.auth.signOut(); },
    async profile() {
      if (!sb) return null;
      const { data } = await sb.from("profiles").select("plan, strategist, current_period_end").maybeSingle();
      return data;
    },
    async history() {
      if (!sb) return [];
      const { data } = await sb.from("plan_history").select("created_at, goal, p, median, lo, hi, inputs, focus").order("created_at").limit(200);
      return data || [];
    },
    // Ask the Actuary: chats and messages are read straight from the database (own rows only).
    async tutorChats() {
      if (!sb) return [];
      const { data } = await sb.from("tutor_conversations").select("id, subject, title, updated_at").eq("hidden", false).order("updated_at", { ascending: false }).limit(60);
      return data || [];
    },
    async tutorMessages(id) {
      if (!sb) return [];
      const { data } = await sb.from("tutor_messages").select("role, content, had_image, created_at").eq("conversation_id", id).order("id").limit(200);
      return data || [];
    },
    // Practice marks from Ask the Actuary, last 60 days.
    async practice() {
      if (!sb) return [];
      const since = new Date(Date.now() - 60 * 864e5).toISOString();
      const { data } = await sb.from("practice_results").select("subject, topic, marks, out_of, created_at").gte("created_at", since).order("created_at", { ascending: false }).limit(1000);
      return data || [];
    },
    report(body) { return call("report", body); },
    deleteChat(id) { return call("tutor-chat", { id, action: "delete" }); },
    practiceLog(body) { return call("practice-log", body); },
    async tutorUsed() {
      if (!sb) return 0;
      const now = new Date(), start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
      // US$ of tutor usage this month (each reply stores what it cost).
      const { data } = await sb.from("tutor_messages").select("usd").eq("role", "assistant").gte("created_at", start).limit(5000);
      return (data || []).reduce((a, r) => a + Number(r.usd || 0), 0);
    },
    // Sends a question and calls onEvent for each streamed piece: {t:"meta"|"d"|"end"|"error"}.
    async tutor(body, onEvent) {
      const t = await token();
      const r = await fetch("/.netlify/functions/tutor", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(t ? { Authorization: `Bearer ${t}` } : {}) },
        body: JSON.stringify(body),
      });
      if (!r.ok || !r.body) {
        let data = {};
        try { data = await r.json(); } catch (e) { /* empty */ }
        return { status: r.status, data };
      }
      const reader = r.body.getReader(), dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
          if (line) { try { onEvent(JSON.parse(line)); } catch (e) { /* partial line */ } }
        }
      }
      if (buf.trim()) { try { onEvent(JSON.parse(buf)); } catch (e) { /* ignore */ } }
      return { status: 200, data: {} };
    },
    run: input => call("plan", input),
    whatIf: (input, changes) => call("whatif", { input, changes }),
    assessments: (action, extra) => call("assessments", { action, ...(extra || {}) }),
    checkout: plan => call("checkout", { ...(plan === "strategist" ? { plan: "strategist" } : {}), ...(ref() ? { ref: ref() } : {}) }),
    portal: () => call("portal"),
  };
})();
