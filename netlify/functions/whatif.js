// POST /.netlify/functions/whatif  (Pro)  body: { input, changes: [{ type, course, raw?, rank? }] }
const { db, json, bearer, userFromToken, isPro } = require("./_lib/server.js");
const { handleWhatIf } = require("./_lib/pro-core.js");

const deps = {
  getUser: userFromToken,
  isPro,
  async getProfile(id) {
    const { data } = await db().from("profiles").select("plan, current_period_end").eq("id", id).maybeSingle();
    return data;
  },
};

exports.handler = async event => {
  if (event.httpMethod !== "POST") return json(405, { error: "method" });
  let body;
  try { body = JSON.parse(event.body || "{}"); } catch { return json(400, { error: "input", message: "That request couldn't be read." }); }
  try {
    const r = await handleWhatIf({ token: bearer(event), body }, deps);
    return json(r.status, r.body);
  } catch (err) {
    console.error(err);
    return json(500, { error: "server", message: "The comparison couldn't run just now. Try again in a minute." });
  }
};
