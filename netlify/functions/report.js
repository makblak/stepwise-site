// POST /.netlify/functions/report  (signed in)  body: { conversationId?, subject, excerpt, note? }
// "Report this answer" on an Ask the Actuary reply. Stores the report and emails Stepwise.
const { db, json, bearer, userFromToken } = require("./_lib/server.js");
const { byId } = require("../../public/js/tutor-subjects.js");

const clip = (s, n) => String(s || "").replace(/\s+/g, " ").trim().slice(0, n);

exports.handler = async event => {
  if (event.httpMethod !== "POST") return json(405, { error: "method" });
  let body;
  try { body = JSON.parse(event.body || "{}"); } catch { return json(400, { error: "input" }); }
  try {
    const user = await userFromToken(bearer(event));
    if (!user) return json(401, { error: "signin", message: "Sign in first." });
    const subject = byId[body.subject] ? body.subject : null;
    const excerpt = clip(body.excerpt, 1500);
    if (!subject || !excerpt) return json(400, { error: "input", message: "That report couldn't be read." });
    const since = new Date(Date.now() - 864e5).toISOString();
    const { count } = await db().from("tutor_reports").select("id", { count: "exact", head: true }).eq("user_id", user.id).gte("created_at", since);
    if ((count || 0) >= 20) return json(429, { error: "limit", message: "You've sent a lot of reports today. Try again tomorrow." });
    const conv = Number.isInteger(body.conversationId) ? body.conversationId : null;
    const { error } = await db().from("tutor_reports").insert({ user_id: user.id, conversation_id: conv, subject, excerpt, note: clip(body.note, 500) || null });
    if (error) throw error;
    const key = process.env.RESEND_API_KEY, to = process.env.ALERT_EMAIL;
    if (key && to) {
      await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: process.env.ALERT_FROM || "ATAR Actuary <onboarding@resend.dev>", to: [to], subject: `Answer reported: ${byId[subject].label}`,
          text: `A student reported an Ask the Actuary answer in ${byId[subject].label}${conv ? ` (conversation ${conv})` : ""}.\n\nNote: ${clip(body.note, 500) || "(none)"}\n\nStart of the answer:\n${excerpt.slice(0, 600)}\n\nSee table tutor_reports in Supabase.` }),
      }).catch(e => console.error("report email", e));
    }
    return json(200, { ok: true });
  } catch (err) {
    console.error(err);
    return json(500, { error: "server", message: "The report couldn't be saved." });
  }
};
