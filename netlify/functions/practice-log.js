// POST /.netlify/functions/practice-log  (Pro)  body: { action: "list" | "add" | "delete", row?, id? }
// The practice tracker: past papers, trials, topic tests and practice sets the student has done.
const { db, json, bearer, userFromToken, isPro } = require("./_lib/server.js");
const { handlePracticeLog } = require("./_lib/pro-core.js");

const COLS = "id, subject, kind, title, done_on, marks, out_of, minutes, lost_concept, lost_working, lost_careless, lost_time, topics, created_at";
const deps = {
  getUser: userFromToken,
  isPro,
  async getProfile(id) {
    const { data } = await db().from("profiles").select("plan, current_period_end").eq("id", id).maybeSingle();
    return data;
  },
  async listLog(uid) {
    const { data, error } = await db().from("practice_log").select(COLS).eq("user_id", uid).order("done_on", { ascending: false }).order("id", { ascending: false }).limit(500);
    if (error) throw error;
    return data || [];
  },
  async countLog(uid) {
    const { count, error } = await db().from("practice_log").select("id", { count: "exact", head: true }).eq("user_id", uid);
    if (error) throw error;
    return count || 0;
  },
  async insertLog(uid, row) {
    const { error } = await db().from("practice_log").insert({ user_id: uid, ...row });
    if (error) throw error;
  },
  async deleteLog(uid, id) {
    const { error } = await db().from("practice_log").delete().eq("user_id", uid).eq("id", id);
    if (error) throw error;
  },
};

exports.handler = async event => {
  if (event.httpMethod !== "POST") return json(405, { error: "method" });
  let body;
  try { body = JSON.parse(event.body || "{}"); } catch { return json(400, { error: "input", message: "That request couldn't be read." }); }
  try {
    const r = await handlePracticeLog({ token: bearer(event), body }, deps);
    return json(r.status, r.body);
  } catch (err) {
    console.error(err);
    return json(500, { error: "server", message: "Your practice log couldn't be saved just now. Try again in a minute." });
  }
};
