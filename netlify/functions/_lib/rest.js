// A small Supabase client that talks to Supabase's REST and Auth APIs with fetch.
// Used by every server function: Netlify doesn't package @supabase/supabase-js for the .mjs
// functions, and old supabase-js versions send Supabase's newer secret keys in the Authorization
// header, which Supabase rejects. It covers only what the functions need:
//   from(t).select(cols, { count: "exact", head: true }).eq().gte().lt().order().limit(), delete()
//   .maybeSingle() / .single(), insert(rows).select(cols).single(), update(obj).eq(),
//   and auth.getUser(token).
// Every call resolves to { data, error, count } like supabase-js; it never throws.

class Query {
  constructor(client, table) {
    this.c = client; this.table = table;
    this.method = "GET"; this.params = []; this.body = undefined;
    this.cols = null; this.countMode = null; this.head = false; this.one = null; this.returning = false;
  }
  select(cols, opts) {
    this.cols = cols || "*";
    if (this.method === "GET") { this.countMode = opts && opts.count; this.head = !!(opts && opts.head); }
    else this.returning = true;
    return this;
  }
  insert(rows) {
    this.method = "POST"; this.body = rows;
    // Rows with different keys in one insert: PostgREST needs ?columns= listing them all
    // (supabase-js adds this too), or it refuses with "All object keys must match".
    if (Array.isArray(rows) && rows.length > 1) {
      const keys = [...new Set(rows.flatMap(r => Object.keys(r || {})))];
      this.params.push(["columns", keys.map(k => `"${k}"`).join(",")]);
    }
    return this;
  }
  update(obj) {
    this.method = "PATCH";
    // supabase-js drops undefined values; JSON.stringify does the same.
    this.body = obj; return this;
  }
  eq(col, v) { this.params.push([col, `eq.${v}`]); return this; }
  gte(col, v) { this.params.push([col, `gte.${v}`]); return this; }
  lt(col, v) { this.params.push([col, `lt.${v}`]); return this; }
  delete() { this.method = "DELETE"; return this; }
  order(col, opts) { this.params.push(["order", `${col}.${opts && opts.ascending === false ? "desc" : "asc"}`]); return this; }
  limit(n) { this.params.push(["limit", String(n)]); return this; }
  single() { this.one = "single"; return this; }
  maybeSingle() { this.one = "maybe"; return this; }

  async run() {
    const qs = new URLSearchParams();
    if (this.cols && (this.method === "GET" || this.returning)) qs.set("select", this.cols.replace(/\s+/g, ""));
    for (const [k, v] of this.params) qs.append(k, v);
    const prefer = [];
    if (this.countMode) prefer.push(`count=${this.countMode}`);
    if (this.method !== "GET") prefer.push(this.returning ? "return=representation" : "return=minimal");
    // With ?columns=, a key a row leaves out would be sent as null; use the column default instead.
    if (this.params.some(([k]) => k === "columns")) prefer.push("missing=default");
    const headers = { ...this.c.headers, "Content-Type": "application/json" };
    if (prefer.length) headers.Prefer = prefer.join(",");
    try {
      const r = await this.c.fetch(`${this.c.url}/rest/v1/${this.table}${qs.toString() ? "?" + qs : ""}`, {
        method: this.head ? "HEAD" : this.method, headers, body: this.body === undefined ? undefined : JSON.stringify(this.body),
      });
      let count = null;
      const range = r.headers.get("content-range");
      if (range && range.includes("/")) { const n = range.split("/")[1]; count = n === "*" ? null : Number(n); }
      if (!r.ok) {
        const text = this.head ? "" : await r.text().catch(() => "");
        let error; try { error = JSON.parse(text); } catch { error = { message: text || `HTTP ${r.status}` }; }
        return { data: null, error: { status: r.status, ...error }, count };
      }
      if (this.head || r.status === 204) return { data: null, error: null, count };
      const text = await r.text();
      let data = text ? JSON.parse(text) : null;
      if (this.one) {
        const rows = Array.isArray(data) ? data : data ? [data] : [];
        if (rows.length > 1) return { data: null, error: { message: "more than one row" }, count };
        if (!rows.length) return this.one === "single" ? { data: null, error: { message: "no rows" }, count } : { data: null, error: null, count };
        data = rows[0];
      }
      return { data, error: null, count };
    } catch (err) {
      return { data: null, error: { message: String(err.message || err) }, count: null };
    }
  }
  then(resolve, reject) { return this.run().then(resolve, reject); }
}

function createClient(url, key, opts) {
  const c = {
    url: String(url || "").replace(/\/$/, ""),
    // Legacy service_role keys are JWTs and also go in Authorization. Supabase's newer secret keys
    // (sb_secret_...) are not JWTs and belong only in the apikey header.
    headers: /^[\w-]+\.[\w-]+\.[\w-]+$/.test(String(key)) ? { apikey: key, Authorization: `Bearer ${key}` } : { apikey: key },
    fetch: (opts && opts.fetch) || ((...a) => fetch(...a)),
  };
  return {
    from: table => new Query(c, table),
    auth: {
      async getUser(token) {
        try {
          const r = await c.fetch(`${c.url}/auth/v1/user`, { headers: { apikey: key, Authorization: `Bearer ${token}` } });
          if (!r.ok) return { data: { user: null }, error: { status: r.status, message: await r.text().catch(() => "") } };
          return { data: { user: await r.json() }, error: null };
        } catch (err) { return { data: { user: null }, error: { message: String(err.message || err) } }; }
      },
    },
  };
}

module.exports = { createClient };
