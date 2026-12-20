// Read-only status for Marcus's daily watch (a scheduled Claude task that checks this page
// and messages his phone). Counts and dates only, never student details or message content.
// Also counts as Supabase activity, so the free project doesn't pause.
// GET /api/ops-status?t=<token>. The token's SHA-256 is below; the token itself isn't in the code.
import crypto from "node:crypto";
import rest from "./_lib/rest.js";
import core from "./_lib/daily-core.js";

const TOKEN_SHA256 = "6ca0ab005fccba21c2cc8d776fda3834769f95ea107b8342945d3284943fc3b1";
export const config = { path: "/api/ops-status" };
const json = (s, b) => new Response(JSON.stringify(b, null, 1), { status: s, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });

export default async req => {
  const t = new URL(req.url).searchParams.get("t") || "";
  if (crypto.createHash("sha256").update(t).digest("hex") !== TOKEN_SHA256) return json(404, {});
  const db = rest.createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  const now = new Date();
  const ping = await db.from("profiles").select("id").limit(1);
  if (ping.error) return json(200, { checkedAt: now.toISOString(), supabaseOk: false, action: "Supabase isn't answering: open supabase.com/dashboard and restore the stepwise project." });

  const since = new Date(now.getTime() - 26 * 3600e3).toISOString();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
  const [pros, spend, limit, billing, reports, flagged] = await Promise.all([
    db.from("profiles").select("plan,current_period_end").eq("plan", "pro").limit(10000),
    db.from("tutor_messages").select("usd").eq("role", "assistant").gte("created_at", monthStart).limit(100000),
    // The spend limit Marcus has actually set in the Claude Console (US$250 on 19 Dec 2026).
    // Update it in Supabase (ops_state, key console_limit) whenever he changes it.
    db.from("ops_state").select("value").eq("key", "console_limit").maybeSingle(),
    db.from("ops_state").select("value,updated_at").eq("key", "billing_error").maybeSingle(),
    db.from("tutor_reports").select("id", { count: "exact", head: true }).gte("created_at", since),
    db.from("tutor_conversations").select("id", { count: "exact", head: true }).eq("flagged", true).gte("updated_at", since),
  ]);
  const proStudents = core.countPro(pros.data || [], now);
  const spentThisMonth = (spend.data || []).reduce((a, r) => a + Number(r.usd || 0), 0);
  const consoleLimit = limit.data && limit.data.value && Number(limit.data.value.usd) || core.MIN_LIMIT_USD;
  const recommended = core.recommendedLimit(proStudents);
  const projected = core.projectedMonthSpend(spentThisMonth, now);
  const actions = [];
  if (recommended > consoleLimit) actions.push(`Raise the Claude Console monthly spend limit from US$${consoleLimit} to at least US$${recommended} (${proStudents} Pro students). Then tell Claude the new limit so this reminder stops.`);
  if (projected > consoleLimit * 0.8) actions.push(`Tutor spend is on track for about US$${projected.toFixed(0)} this month: raise the Claude Console limit to at least US$${Math.ceil(projected * 1.3 / 10) * 10}.`);
  const billingAt = billing.data && billing.data.updated_at;
  if (billingAt && billingAt >= since) actions.push("Ask the Actuary was blocked by Claude credit or the spend limit in the last day: check console.anthropic.com now (credit, auto-reload, limit).");
  if (reports.count) actions.push(`${reports.count} tutor answer(s) reported by students in the last day: review them in Supabase (table tutor_reports).`);
  if (flagged.count) actions.push(`${flagged.count} chat(s) flagged for a safety concern in the last day: review today in Supabase (tutor_conversations, flagged = true).`);
  return json(200, { checkedAt: now.toISOString(), supabaseOk: true, proStudents, spentThisMonthUsd: Number(spentThisMonth.toFixed(2)), projectedMonthUsd: Number(projected.toFixed(2)), recommendedLimitUsd: recommended, consoleLimitUsd: consoleLimit, actions });
};
