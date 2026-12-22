// POST /.netlify/functions/tutor  (Pro)  body: { subject, text?, image?, conversationId? }
// Streams the reply back as newline-delimited JSON: {t:"meta"}, then {t:"d", v:"text"}..., then {t:"end"}.
// Uses Netlify's streaming functions so long answers aren't cut off by the normal time limit.
import server from "./_lib/server.js";
import core from "./_lib/tutor-core.js";
import goals from "./_lib/goals.js";
import rest from "./_lib/rest.js";

server.useClient(rest.createClient);

const { db, bearer, userFromToken, isPro } = server;
const API = "https://api.anthropic.com/v1/messages";

function headers() {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new Error("ANTHROPIC_API_KEY is missing");
  return { "x-api-key": key, "anthropic-version": core.CONFIG.apiVersion, "content-type": "application/json" };
}

// One retry for a busy or briefly failing API, before any of the reply has been sent.
async function post(body) {
  for (let attempt = 0; ; attempt++) {
    const r = await fetch(API, { method: "POST", headers: headers(), body: JSON.stringify(body) });
    if (r.ok) return r;
    const text = await r.text().catch(() => "");
    if (attempt === 0 && (r.status === 429 || r.status === 529 || r.status >= 500)) { await new Promise(res => setTimeout(res, 1500)); continue; }
    throw new Error(`Claude API ${r.status}: ${text.slice(0, 300)}`);
  }
}

const deps = {
  getUser: userFromToken,
  isPro,
  async getProfile(id) {
    const { data } = await db().from("profiles").select("plan, current_period_end").eq("id", id).maybeSingle();
    return data;
  },
  // US$ of Claude usage this student has used since a time (stored on each reply).
  async spentSince(uid, iso) {
    const { data, error } = await db().from("tutor_messages").select("usd")
      .eq("user_id", uid).eq("role", "assistant").gte("created_at", iso).limit(5000);
    if (error) throw error;
    return (data || []).reduce((a, r) => a + Number(r.usd || 0), 0);
  },
  async getConversation(uid, id) {
    const { data } = await db().from("tutor_conversations").select("id, subject, title").eq("id", id).eq("user_id", uid).maybeSingle();
    return data;
  },
  async createConversation(uid, subject, title) {
    const { data, error } = await db().from("tutor_conversations").insert({ user_id: uid, subject, title }).select("id, subject, title").single();
    if (error) throw error;
    return data;
  },
  async listHistory(convId, n) {
    const { data } = await db().from("tutor_messages").select("role, content").eq("conversation_id", convId)
      .order("id", { ascending: false }).limit(n);
    return (data || []).reverse();
  },
  // What the planner knows: latest result, target marks, recent tasks and practice in this subject.
  async getContext(uid, subject) {
    const since = new Date(Date.now() - 60 * 864e5).toISOString();
    const [{ data: h }, { data: tasks }, { data: practice }, { data: papers }] = await Promise.all([
      db().from("plan_history").select("goal, p, median, inputs, focus").eq("user_id", uid).order("created_at", { ascending: false }).limit(1),
      db().from("assessments").select("course, title, task_date, mark, class_avg").eq("user_id", uid).order("task_date", { ascending: false }).limit(6),
      db().from("practice_results").select("topic, marks, out_of").eq("user_id", uid).eq("subject", subject).gte("created_at", since).limit(500),
      db().from("practice_log").select("title, done_on, marks, out_of, lost_concept, lost_working, lost_careless, lost_time, topics").eq("user_id", uid).eq("subject", subject).order("done_on", { ascending: false }).limit(5),
    ]);
    const last = h && h[0];
    // Practice totals by topic, weakest first.
    const byTopic = {};
    for (const r of practice || []) {
      const t = byTopic[r.topic] || (byTopic[r.topic] = { topic: r.topic, marks: 0, outOf: 0 });
      t.marks += Number(r.marks); t.outOf += Number(r.out_of);
    }
    const prac = Object.values(byTopic).sort((a, b) => a.marks / a.outOf - b.marks / b.outOf).slice(0, 8);
    if (!last && !(tasks && tasks.length) && !prac.length && !(papers && papers.length)) return null;
    let targets = null, top = [];
    if (last && last.inputs && last.inputs.subjects) {
      try {
        targets = goals.targetMarks({ ...last.inputs, goal: Number(last.goal) });
        // Subjects with the biggest gap to an even chance come first.
        const even = targets && targets.eligible && targets.levels[0];
        if (even && even.reachable) top = targets.now.map((n, i) => ({ c: n.course, gap: (even.rows[i].hsc - n.hsc) * (n.outOf === 50 ? 2 : 1) }))
          .filter(x => x.gap > 0).sort((a, b) => b.gap - a.gap).slice(0, 3).map(x => x.c);
      } catch (e) { console.error("targets", e); }
    }
    return {
      yearLevel: last && last.inputs && last.inputs.yearLevel, goal: last && Number(last.goal),
      p: last ? Number(last.p) : undefined, median: last && Number(last.median),
      subjects: last && last.inputs && (last.inputs.subjects || []).map(s => s.course), tasks: tasks || [],
      targets, top, practice: prac, papers: papers || [],
      focus: last && last.focus && Array.isArray(last.focus.rows) && last.focus.rows.length ? last.focus : null,
    };
  },
  async saveTurn({ uid, convId, subject, user, assistant, usage, usd, flagged, results }) {
    const { error } = await db().from("tutor_messages").insert([
      // Both rows carry the same columns, so the insert is valid whatever the database client does.
      { conversation_id: convId, user_id: uid, role: "user", content: user.content, had_image: !!user.hadImage, flagged: false,
        input_tokens: null, output_tokens: null, cache_read_tokens: null, usd: 0 },
      { conversation_id: convId, user_id: uid, role: "assistant", content: assistant.content, had_image: false, flagged: !!flagged,
        input_tokens: usage.input, output_tokens: usage.output, cache_read_tokens: usage.cacheRead, usd: Number((usd || 0).toFixed(6)) },
    ]);
    if (error) throw error;
    if (results && results.length) {
      const { error: e2 } = await db().from("practice_results").insert(results.map(r => ({ user_id: uid, conversation_id: convId, subject, topic: r.topic, marks: r.marks, out_of: r.outOf })));
      if (e2) console.error("practice_results", e2);
    }
    await db().from("tutor_conversations").update({ updated_at: new Date().toISOString(), flagged: flagged || undefined }).eq("id", convId);
    if (flagged) await alertConcern(convId);
  },
  async transcribe(image) {
    const r = await post({
      model: core.CONFIG.transcribeModel, max_tokens: 1200,
      messages: [{ role: "user", content: [{ type: "image", source: { type: "base64", ...image } }, { type: "text", text: core.TRANSCRIBE_PROMPT }] }],
    });
    const j = await r.json();
    const u = j.usage || {};
    return {
      text: (j.content || []).filter(b => b.type === "text").map(b => b.text).join("\n").trim(),
      usage: { input: u.input_tokens || 0, output: u.output_tokens || 0, cacheRead: u.cache_read_input_tokens || 0, cacheWrite: u.cache_creation_input_tokens || 0 },
    };
  },
  async nameChat(question, reply) {
    const r = await post({
      model: core.CONFIG.transcribeModel, max_tokens: 30,
      system: core.TITLE_PROMPT,
      messages: [{ role: "user", content: `<chat>\nStudent: ${String(question).slice(0, 1500)}\n\nTutor: ${String(reply).slice(0, 600)}\n</chat>\n\nTitle for this chat (2 to 6 words, title only):` }],
    });
    const j = await r.json();
    const u = j.usage || {};
    return { text: (j.content || []).filter(b => b.type === "text").map(b => b.text).join(" ").trim(),
      usage: { input: u.input_tokens || 0, output: u.output_tokens || 0, cacheRead: 0, cacheWrite: 0 } };
  },
  async setTitle(uid, convId, title) {
    await db().from("tutor_conversations").update({ title }).eq("id", convId).eq("user_id", uid);
  },
  alertBilling,
  async streamClaude(body) {
    const r = await post(body);
    const decoder = new TextDecoder();
    return (async function* () {
      for await (const part of r.body) yield decoder.decode(part, { stream: true });
    })();
  },
};

// A flagged conversation emails Stepwise (no message content, just where to look).
// Needs RESEND_API_KEY and ALERT_EMAIL in Netlify; skipped quietly if they're not set.
async function alertConcern(convId) {
  const key = process.env.RESEND_API_KEY, to = process.env.ALERT_EMAIL;
  if (!key || !to) return;
  try {
    await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: process.env.ALERT_FROM || "ATAR Actuary <onboarding@resend.dev>", to: [to],
        subject: "Ask the Actuary chat flagged for review",
        text: `An Ask the Actuary reply included safety information. Review conversation ${convId} in Supabase (table tutor_conversations, flagged = true) today.`,
      }),
    });
  } catch (e) { console.error("alert failed", e); }
}

// The Claude API refused a reply because the account is out of credit or over its spend
// limit, so every student is blocked. Emails at most once an hour per function instance.
let lastBillingAlert = 0;
async function alertBilling(detail) {
  // Recorded for the ops-status page (read by Marcus's watch), then emailed if email is set up.
  try {
    const value = { detail: String(detail).slice(0, 300) }, at = new Date().toISOString();
    const r = await db().from("ops_state").update({ value, updated_at: at }).eq("key", "billing_error").select("key");
    if (!r.data || !r.data.length) await db().from("ops_state").insert({ key: "billing_error", value, updated_at: at });
  } catch (e) { console.error("billing_error record failed", e); }
  const key = process.env.RESEND_API_KEY, to = process.env.ALERT_EMAIL;
  if (!key || !to || Date.now() - lastBillingAlert < 3600e3) return;
  lastBillingAlert = Date.now();
  try {
    await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: process.env.ALERT_FROM || "ATAR Actuary <onboarding@resend.dev>", to: [to],
        subject: "Action needed: Ask the Actuary is down (Claude credit or spend limit)",
        text: `The Claude API refused a tutor reply, so students can't use Ask the Actuary right now.\n\nFix: open console.anthropic.com, then add credit or raise the monthly spend limit.\n\nWhat the API said: ${String(detail).slice(0, 400)}`,
      }),
    });
  } catch (e) { console.error("billing alert failed", e); }
}

const jsonResponse = (status, body) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

export default async req => {
  if (req.method !== "POST") return jsonResponse(405, { error: "method" });
  let body;
  try { body = await req.json(); } catch { return jsonResponse(400, { error: "input", message: "That request couldn't be read." }); }
  const event = { headers: Object.fromEntries(req.headers) };
  let r;
  try { r = await core.handleTutor({ token: bearer(event), body }, deps); }
  catch (err) { console.error(err); return jsonResponse(500, { error: "server", message: "The tutor couldn't start just now. Try again in a minute." }); }
  if (r.status !== 200) return jsonResponse(r.status, r.body);

  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      try {
        for await (const ev of r.events) controller.enqueue(enc.encode(JSON.stringify(ev) + "\n"));
      } catch (err) {
        console.error(err);
        controller.enqueue(enc.encode(JSON.stringify({ t: "error", message: "Something went wrong saving that reply. Try again." }) + "\n"));
      } finally { controller.close(); }
    },
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" } });
};
