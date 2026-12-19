// TEST DEPLOYS ONLY. Remove before merging to main, with eval-run.mjs.
// Answers straight away with what the eval can see: settings present (yes/no only, never values),
// the deploy context, a test write to eval_results, and a one-word reply from the Claude API.
import crypto from "node:crypto";
import rest from "./_lib/rest.js";
import T from "./_lib/tutor-core.js";

const TOKEN_SHA256 = "c21b7b35379a8c9fdade3f55e841d1a28a0a4dbbb37e1221f112146695afbd5f";
export const config = { path: "/api/eval-check" };
const json = (s, b) => new Response(JSON.stringify(b, null, 1), { status: s, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

export default async (req, context) => {
  const host = new URL(req.url).hostname;
  const ctx = context && context.deploy ? context.deploy.context : null;
  if (ctx === "production" || /(^|\.)stepwisetutoring\.au$/.test(host)) return json(404, {});
  const body = await req.json().catch(() => ({}));
  if (crypto.createHash("sha256").update(String(body.token || "")).digest("hex") !== TOKEN_SHA256) return json(404, {});
  // Read back a run's results: { token, results: "run-id", full: true for replies }.
  if (body.results) {
    const db = rest.createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
    const cols = body.full ? "id,case_id,subject,grp,pass,checks,usd,ms,output_tokens,error,reply,answer" : "id,case_id,subject,grp,pass,checks,usd,ms,output_tokens,error";
    const r = await db.from("eval_results").select(cols).eq("run_id", String(body.results).slice(0, 60)).order("id", { ascending: true }).limit(1000);
    return json(r.error ? 500 : 200, r.error || r.data);
  }
  // Which app tables exist: { token, tables: true }. Row counts only, never contents.
  if (body.tables) {
    const db = rest.createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
    const names = ["profiles", "practice_log", "tutor_reports", "tutor_conversations", "tutor_messages", "practice_results", "eval_results"];
    const out = {};
    for (const n of names) {
      const r = await db.from(n).select("*", { count: "exact", head: true });
      out[n] = r.error ? { error: r.error.message || r.error } : { rows: r.count };
    }
    return json(200, out);
  }
  if (body.spend) {
    const db = rest.createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
    const r = await db.from("eval_results").select("run_id,usd").limit(5000);
    if (r.error) return json(500, r.error);
    const by = {}; let total = 0;
    for (const x of r.data) if (x.usd) { by[x.run_id] = (by[x.run_id] || 0) + Number(x.usd); total += Number(x.usd); }
    return json(200, { total, byRun: by });
  }
  const out = {
    context: ctx, host, node: process.version,
    has: { ANTHROPIC_API_KEY: !!process.env.ANTHROPIC_API_KEY, SUPABASE_URL: !!process.env.SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY: !!process.env.SUPABASE_SERVICE_ROLE_KEY },
    // Shape of the key only, never the key: catches a pasted name, quotes, spaces or a cut-off key.
    keyShape: (k => ({ length: k.length, startsWithSkAnt: k.startsWith("sk-ant-"), hasWhitespace: /\s/.test(k), hasQuotes: /["']/.test(k), hasEquals: k.includes("=") }))(process.env.ANTHROPIC_API_KEY || ""),
    supabaseVarNames: Object.keys(process.env).filter(n => /SUPABASE/i.test(n)),
    model: T.CONFIG.model, apiVersion: T.CONFIG.apiVersion,
  };
  try {
    const db = rest.createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
    const r = await db.from("eval_results").insert({ run_id: "check", case_id: "_check", error: "write test" });
    out.dbWrite = r.error ? r.error : "ok";
  } catch (e) { out.dbWrite = String(e.message || e); }
  if (body.api) {
    try {
      const r = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "x-api-key": process.env.ANTHROPIC_API_KEY || "", "anthropic-version": T.CONFIG.apiVersion, "content-type": "application/json" },
        body: JSON.stringify({ model: T.CONFIG.transcribeModel, max_tokens: 5, messages: [{ role: "user", content: "Say ok." }] }),
      });
      out.api = { status: r.status, body: (await r.text()).slice(0, 300) };
    } catch (e) { out.api = String(e.message || e); }
  }
  return json(200, out);
};
