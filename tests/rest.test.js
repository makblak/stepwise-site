// The fetch-based Supabase client used by the .mjs functions: checks the requests it builds
// for every query pattern tutor.mjs and eval-run.mjs use, and how it reads responses.
const { createClient } = require("../netlify/functions/_lib/rest.js");
let pass = 0, fail = 0;
const ok = (c, m) => { c ? pass++ : (fail++, console.log("FAIL " + m)); console.log((c ? "PASS  " : "FAIL  ") + m); };
const seen = [];
let reply = () => new Response("[]", { status: 200 });
const db = createClient("https://x.supabase.co/", "SER.VI.CE", { fetch: async (url, init) => { seen.push({ url: decodeURIComponent(url), init }); return reply(url, init); } });
const last = () => seen[seen.length - 1];

(async () => {
  reply = () => new Response(JSON.stringify([{ plan: "pro", current_period_end: null }]), { status: 200 });
  let r = await db.from("profiles").select("plan, current_period_end").eq("id", "u1").maybeSingle();
  ok(last().url === "https://x.supabase.co/rest/v1/profiles?select=plan,current_period_end&id=eq.u1", "select + eq URL");
  ok(last().init.headers.apikey === "SER.VI.CE" && last().init.headers.Authorization === "Bearer SER.VI.CE", "service key headers");
  ok(r.data && r.data.plan === "pro" && !r.error, "maybeSingle returns the row");

  reply = () => new Response("[]", { status: 200 });
  r = await db.from("tutor_conversations").select("id").eq("id", 5).eq("user_id", "u1").maybeSingle();
  ok(r.data === null && r.error === null, "maybeSingle with no rows gives null, no error");
  r = await db.from("x").select("id").single();
  ok(r.error && r.data === null, "single with no rows is an error");

  reply = () => new Response(null, { status: 200, headers: { "content-range": "0-9/42" } });
  r = await db.from("tutor_messages").select("id", { count: "exact", head: true }).eq("user_id", "u1").eq("role", "user").gte("created_at", "2026-12-01T00:00:00.000Z");
  ok(last().init.method === "HEAD" && /count=exact/.test(last().init.headers.Prefer), "count uses HEAD and Prefer count=exact");
  ok(last().url.includes("created_at=gte.2026-12-01T00:00:00.000Z") && last().url.includes("role=eq.user"), "gte and eq filters");
  ok(r.count === 42 && !r.error, "count read from content-range");

  reply = () => new Response(JSON.stringify([{ id: 9, subject: "chemistry", title: "t" }]), { status: 201 });
  r = await db.from("tutor_conversations").insert({ user_id: "u1", subject: "chemistry", title: "t" }).select("id, subject, title").single();
  ok(last().init.method === "POST" && last().init.headers.Prefer === "return=representation", "insert + select asks for the row back");
  ok(last().url.endsWith("tutor_conversations?select=id,subject,title"), "insert URL has select");
  ok(r.data && r.data.id === 9, "insert().select().single() returns the row");

  reply = () => new Response(null, { status: 201 });
  r = await db.from("tutor_messages").insert([{ a: 1 }, { a: 2 }]);
  ok(/^return=minimal(,missing=default)?$/.test(last().init.headers.Prefer) && JSON.parse(last().init.body).length === 2 && !r.error, "bulk insert, minimal return");
  r = await db.from("tutor_messages").insert([{ role: "user", content: "q" }, { role: "assistant", content: "a", usd: 0.01, input_tokens: 5 }]);
  ok(last().url.includes('columns="role","content","usd","input_tokens"'), "rows with different keys list every column (PostgREST needs it)");
  ok(/missing=default/.test(last().init.headers.Prefer), "left-out keys use the column default, not null");
  r = await db.from("t").insert({ a: 1 });
  ok(!last().url.includes("columns="), "single-row insert has no columns list");

  reply = () => new Response(JSON.stringify([{ role: "assistant", content: "b" }, { role: "user", content: "a" }]), { status: 200 });
  r = await db.from("tutor_messages").select("role, content").eq("conversation_id", 9).order("id", { ascending: false }).limit(12);
  ok(last().url.includes("order=id.desc") && last().url.includes("limit=12"), "order desc and limit");
  ok(Array.isArray(r.data) && r.data.length === 2, "list returns an array");

  reply = () => new Response(null, { status: 204 });
  r = await db.from("tutor_conversations").update({ updated_at: "now", flagged: undefined }).eq("id", 9);
  ok(last().init.method === "PATCH" && !("flagged" in JSON.parse(last().init.body)) && last().url.endsWith("?id=eq.9"), "update drops undefined and filters by id");
  ok(!r.error, "update with 204 is fine");

  reply = () => new Response(null, { status: 204 });
  r = await db.from("guest_runs").delete().lt("created_at", "2026-12-01T00:00:00.000Z");
  ok(last().init.method === "DELETE" && last().url.endsWith("guest_runs?created_at=lt.2026-12-01T00:00:00.000Z") && !r.error, "delete with lt filter");
  r = await db.from("assessments").delete().eq("user_id", "u1").eq("id", 7);
  ok(last().init.method === "DELETE" && last().url.includes("user_id=eq.u1&id=eq.7"), "delete with eq filters");

  reply = () => new Response(JSON.stringify({ code: "42P01", message: "relation does not exist" }), { status: 404 });
  r = await db.from("nope").select("*");
  ok(r.error && r.error.message === "relation does not exist" && r.error.status === 404, "errors come back, not thrown");

  reply = () => new Response(JSON.stringify({ id: "u1", email: "a@b.c" }), { status: 200 });
  r = await db.auth.getUser("USERTOKEN");
  ok(last().url === "https://x.supabase.co/auth/v1/user" && last().init.headers.Authorization === "Bearer USERTOKEN", "getUser sends the user's token");
  ok(r.data.user.id === "u1" && !r.error, "getUser returns the user");
  reply = () => new Response("bad jwt", { status: 401 });
  r = await db.auth.getUser("x");
  ok(r.error && r.data.user === null, "bad token gives an error");

  const newKey = createClient("https://x.supabase.co", "sb_secret_abc123", { fetch: async (url, init) => { seen.push({ url, init }); return new Response("[]", { status: 200 }); } });
  await newKey.from("t").select("*");
  ok(last().init.headers.apikey === "sb_secret_abc123" && !("Authorization" in last().init.headers), "new secret keys go only in the apikey header");
  const jwtKey = createClient("https://x.supabase.co", "aaa.bbb.ccc", { fetch: async (url, init) => { seen.push({ url, init }); return new Response("[]", { status: 200 }); } });
  await jwtKey.from("t").select("*");
  ok(last().init.headers.Authorization === "Bearer aaa.bbb.ccc", "legacy JWT keys also go in Authorization");

  const thrower = createClient("https://x.supabase.co", "K", { fetch: async () => { throw new Error("network down"); } });
  r = await thrower.from("t").select("*");
  ok(r.error && /network down/.test(r.error.message), "network failure becomes an error result");

  console.log(`rest: ${pass} PASS, ${fail} FAIL`);
  process.exit(fail ? 1 : 0);
})();
