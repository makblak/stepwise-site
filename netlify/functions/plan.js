// POST /.netlify/functions/plan  (Authorization: Bearer <Supabase access token>)
const { db, json, bearer, userFromToken, isPro } = require("./_lib/server.js");
const { handlePlan } = require("./_lib/plan-core.js");

const deps = {
  getUser: userFromToken,
  isPro,
  async getProfile(id) {
    const { data } = await db().from("profiles").select("plan, current_period_end").eq("id", id).maybeSingle();
    return data;
  },
  async countRunsSince(id, iso) {
    const { count, error } = await db().from("runs").select("id", { count: "exact", head: true }).eq("user_id", id).gte("created_at", iso);
    if (error) throw error;
    return count || 0;
  },
  async insertRun(id) {
    const { error } = await db().from("runs").insert({ user_id: id });
    if (error) throw error;
  },
  async insertHistory(id, row) {
    const { error } = await db().from("plan_history").insert({ user_id: id, ...row });
    if (error) throw error;
  },
};

exports.handler = async event => {
  if (event.httpMethod !== "POST") return json(405, { error: "method" });
  let body;
  try { body = JSON.parse(event.body || "{}"); } catch { return json(400, { error: "input", message: "That request couldn't be read." }); }
  try {
    const r = await handlePlan({ token: bearer(event), body }, deps);
    return json(r.status, r.body);
  } catch (err) {
    console.error(err);
    return json(500, { error: "server", message: "The planner couldn't run just now. Try again in a minute." });
  }
};
