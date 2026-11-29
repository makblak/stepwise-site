// Talks to Supabase (sign-in, profile, history) and the Netlify functions (planner, billing).
window.StepwiseAPI = (function () {
  const cfg = window.STEPWISE_CONFIG || {};
  const configured = window.supabase && /^https:\/\//.test(cfg.supabaseUrl || "");
  const sb = configured ? window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey) : null;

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
      const { data } = await sb.from("profiles").select("plan, current_period_end").maybeSingle();
      return data;
    },
    async history() {
      if (!sb) return [];
      const { data } = await sb.from("plan_history").select("created_at, goal, p, median, lo, hi, inputs").order("created_at").limit(200);
      return data || [];
    },
    run: input => call("plan", input),
    whatIf: (input, changes) => call("whatif", { input, changes }),
    assessments: (action, extra) => call("assessments", { action, ...(extra || {}) }),
    checkout: interval => call("checkout", { interval: interval === "year" ? "year" : "month" }),
    portal: () => call("portal"),
  };
})();
