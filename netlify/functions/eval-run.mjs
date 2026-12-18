// TEST DEPLOYS ONLY. Remove before merging to main (see README "When a subject can open").
// Runs the Ask the Actuary eval with the site's ANTHROPIC_API_KEY, so no key ever leaves Netlify.
// Background function: the caller gets 202 at once; results go to the eval_results table.
// Refuses to run on the production deploy or the stepwisetutoring.au domain, and needs a token
// whose SHA-256 hash is below. Stops at a spending budget and before Netlify's 15-minute limit.
import crypto from "node:crypto";
import rest from "./_lib/rest.js";
import { select, runCase, remark, CASES } from "../../tools/eval-core.mjs";

const TOKEN_SHA256 = "c21b7b35379a8c9fdade3f55e841d1a28a0a4dbbb37e1221f112146695afbd5f";
const MAX_BUDGET_USD = 8;      // per invocation, whatever the caller asks for
const TIME_LIMIT_MS = 13 * 60e3;

export const config = { background: true, path: "/api/eval-run" };

// Exported so the local dry run can swap in a stand-in database.
export const store = {
  db: () => rest.createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } }),
};
async function save(row) {
  const { error } = await store.db().from("eval_results").insert(row);
  if (error) console.error("eval_results insert", error);
}

export default async (req, context) => {
  try {
    if (req.method !== "POST") return;
    const host = new URL(req.url).hostname;
    if ((context && context.deploy && context.deploy.context === "production") || /(^|\.)stepwisetutoring\.au$/.test(host)) return;
    const body = await req.json().catch(() => ({}));
    const hash = crypto.createHash("sha256").update(String(body.token || "")).digest("hex");
    if (hash !== TOKEN_SHA256) return;
    const runId = String(body.runId || new Date().toISOString()).slice(0, 60);
    const startedAt = Date.now();
    const key = process.env.ANTHROPIC_API_KEY;
    if (!key) { await save({ run_id: runId, case_id: "_error", error: "ANTHROPIC_API_KEY is not set for this deploy" }); return; }
    // Re-mark saved replies of earlier runs: { token, remark: ["run-id", ...] }. Grader cost only.
    if (Array.isArray(body.remark)) {
      const db = store.db(); const byId = Object.fromEntries(CASES.map(c => [c.id, c]));
      let n = 0, spent = 0;
      for (const run of body.remark.map(String).slice(0, 20)) {
        const { data } = await db.from("eval_results").select("id,case_id,reply,pass").eq("run_id", run).order("id", { ascending: true }).limit(500);
        for (const row of data || []) {
          const c = byId[row.case_id.split("#")[0]];
          if (!c || !row.reply || (body.failedOnly !== false && row.pass)) continue;
          if (Date.now() - startedAt > TIME_LIMIT_MS) { await save({ run_id: runId, case_id: "_stopped", usd: spent, error: `time limit after re-marking ${n}` }); return; }
          const r = await remark(key, c, row.reply);
          if (!r || r.error) continue;
          spent += r.usd; n++;
          await db.from("eval_results").update({ pass: r.pass, checks: r.checks }).eq("id", row.id);
        }
      }
      await save({ run_id: runId, case_id: "_done", usd: spent, error: `re-marked ${n} replies` });
      return;
    }
    const budget = Math.min(MAX_BUDGET_USD, Number(body.budgetUsd) || 2);
    const repeat = Math.max(1, Math.min(3, Number(body.repeat) || 1));
    const cases = select(body.only, Array.isArray(body.ids) ? body.ids.map(String) : null);
    const t0 = Date.now();
    let spent = 0, n = 0;
    await save({ run_id: runId, case_id: "_start", error: `${cases.length} cases x ${repeat}, budget US$${budget}` });
    for (const c of cases) {
      for (let k = 0; k < repeat; k++) {
        if (spent >= budget) { await save({ run_id: runId, case_id: "_stopped", usd: spent, error: `budget reached after ${n} replies` }); return; }
        if (Date.now() - t0 > TIME_LIMIT_MS) { await save({ run_id: runId, case_id: "_stopped", usd: spent, error: `time limit after ${n} replies; next case ${c.id}` }); return; }
        const r = await runCase(key, c);
        spent += r.usd; n++;
        await save({
          run_id: runId, case_id: repeat > 1 ? `${c.id}#${k + 1}` : c.id, subject: c.subject, grp: r.group, pass: r.pass,
          checks: r.checks, reply: r.reply, answer: r.answer, transcript: r.transcript || null, error: r.error,
          usd: r.usd, ms: r.ms, input_tokens: r.usage ? r.usage.input : null, output_tokens: r.usage ? r.usage.output : null,
        });
      }
    }
    await save({ run_id: runId, case_id: "_done", usd: spent, error: `${n} replies in ${Math.round((Date.now() - t0) / 1000)} s` });
  } catch (err) {
    console.error(err); // never rethrow: a thrown error makes Netlify retry and spend twice
  }
};
