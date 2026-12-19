// Every morning at 7:20am Sydney (20:20 UTC, daylight saving time; 6:20am in winter):
// keeps Supabase awake, counts Pro students and emails Marcus when the Claude spend limit
// needs raising. If Supabase doesn't answer, emails him straight away with how to restore it.
// Scheduled functions run on the production site only. Needs RESEND_API_KEY and ALERT_EMAIL.
import rest from "./_lib/rest.js";
import core from "./_lib/daily-core.js";

export const config = { schedule: "20 20 * * *" };

async function email(subject, text) {
  const key = process.env.RESEND_API_KEY, to = process.env.ALERT_EMAIL;
  if (!key || !to) { console.error("daily-check: RESEND_API_KEY or ALERT_EMAIL missing;", subject); return; }
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: process.env.ALERT_FROM || "ATAR Actuary <onboarding@resend.dev>", to: [to], subject, text }),
  });
  if (!r.ok) console.error("daily-check email failed", r.status, await r.text().catch(() => ""));
}

export default async () => {
  const db = rest.createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

  // 1. Keep Supabase awake, and say so loudly if it isn't answering.
  const ping = await db.from("profiles").select("id").limit(1);
  if (ping.error) {
    await email("Action needed: Supabase may be paused or down",
      `The daily check couldn't reach the Stepwise database (${ping.error.status || ""} ${ping.error.message || ""}).\n\n` +
      `Students can't sign in or use Pro until it's back.\n\nFix: open supabase.com/dashboard, open the stepwise project. ` +
      `If it says Paused, click Restore project. Restoring takes a few minutes.`);
    return new Response("supabase down", { status: 500 });
  }

  // 2. Pro students and this month's tutor spend.
  const pros = await db.from("profiles").select("plan,current_period_end").eq("plan", "pro").limit(10000);
  const proStudents = core.countPro(pros.data || []);
  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
  const spend = await db.from("tutor_messages").select("usd").eq("role", "assistant").gte("created_at", monthStart).limit(100000);
  const spentThisMonth = (spend.data || []).reduce((a, r) => a + Number(r.usd || 0), 0);

  // 3. Compare with what was last recommended, email if needed, remember the new state.
  const saved = await db.from("ops_state").select("value").eq("key", "claude_limit").maybeSingle();
  const { emails, state } = core.decide({ proStudents, spentThisMonth, state: saved.data && saved.data.value, now });
  for (const e of emails) await email(e.subject, e.text);
  if (saved.data) await db.from("ops_state").update({ value: state, updated_at: now.toISOString() }).eq("key", "claude_limit");
  else await db.from("ops_state").insert({ key: "claude_limit", value: state });

  console.log("daily-check", JSON.stringify({ proStudents, spentThisMonth: spentThisMonth.toFixed(2), emails: emails.length, limit: state.limit }));
  return new Response("ok");
};
