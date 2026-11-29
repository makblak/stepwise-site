// POST /.netlify/functions/plan  (Authorization: Bearer <Supabase access token>)
const { db, json, bearer, userFromToken, isPro } = require("./_lib/server.js");
const crypto = require("crypto");
const { handlePlan } = require("./_lib/plan-core.js");

// One-way hash of the visitor's network address, salted with a server secret, so the
// guest cap works without storing anyone's IP address.
function guestKey(event) {
  const h = event.headers || {};
  const ip = h["x-nf-client-connection-ip"] || (h["x-forwarded-for"] || "").split(",")[0].trim();
  if (!ip) return null;
  return crypto.createHash("sha256").update(`${process.env.SUPABASE_SERVICE_ROLE_KEY || ""}|${ip}`).digest("hex");
}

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
  async countGuestRunsSince(key, iso) {
    const { count, error } = await db().from("guest_runs").select("id", { count: "exact", head: true }).eq("key", key).gte("created_at", iso);
    if (error) throw error;
    return count || 0;
  },
  async insertGuestRun(key) {
    const { error } = await db().from("guest_runs").insert({ key });
    if (error) throw error;
    // Housekeeping: guest rows are only needed for the daily cap.
    await db().from("guest_runs").delete().lt("created_at", new Date(Date.now() - 2 * 864e5).toISOString());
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
    const r = await handlePlan({ token: bearer(event), body, guestKey: guestKey(event) }, deps);
    return json(r.status, r.body);
  } catch (err) {
    console.error(err);
    return json(500, { error: "server", message: "The planner couldn't run just now. Try again in a minute." });
  }
};
