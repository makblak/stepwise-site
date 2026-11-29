// POST /.netlify/functions/assessments  (Pro)  body: { action: "list" | "add" | "delete", row?, id? }
const { db, json, bearer, userFromToken, isPro } = require("./_lib/server.js");
const { handleAssessments } = require("./_lib/pro-core.js");

const COLS = "id, course, task_date, title, mark, class_avg, rank, cohort, weight, created_at";
const deps = {
  getUser: userFromToken,
  isPro,
  async getProfile(id) {
    const { data } = await db().from("profiles").select("plan, current_period_end").eq("id", id).maybeSingle();
    return data;
  },
  async listAssessments(uid) {
    const { data, error } = await db().from("assessments").select(COLS).eq("user_id", uid).order("task_date").order("id").limit(300);
    if (error) throw error;
    return data || [];
  },
  async countAssessments(uid) {
    const { count, error } = await db().from("assessments").select("id", { count: "exact", head: true }).eq("user_id", uid);
    if (error) throw error;
    return count || 0;
  },
  async insertAssessment(uid, row) {
    const { error } = await db().from("assessments").insert({ user_id: uid, ...row });
    if (error) throw error;
  },
  async deleteAssessment(uid, id) {
    const { error } = await db().from("assessments").delete().eq("user_id", uid).eq("id", id);
    if (error) throw error;
  },
};

exports.handler = async event => {
  if (event.httpMethod !== "POST") return json(405, { error: "method" });
  let body;
  try { body = JSON.parse(event.body || "{}"); } catch { return json(400, { error: "input", message: "That request couldn't be read." }); }
  try {
    const r = await handleAssessments({ token: bearer(event), body }, deps);
    return json(r.status, r.body);
  } catch (err) {
    console.error(err);
    return json(500, { error: "server", message: "Your tasks couldn't be saved just now. Try again in a minute." });
  }
};
