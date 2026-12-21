// POST /.netlify/functions/tutor-chat  (signed in)  body: { id, action: "delete" }
// Deletes one of the student's Ask the Actuary chats from their list. The chat is hidden, not erased,
// so its cost still counts towards the month's allowance and flagged chats can still be reviewed.
const { db, json, bearer, userFromToken } = require("./_lib/server.js");

exports.handler = async event => {
  if (event.httpMethod !== "POST") return json(405, { error: "method" });
  let body;
  try { body = JSON.parse(event.body || "{}"); } catch { return json(400, { error: "input" }); }
  try {
    const user = await userFromToken(bearer(event));
    if (!user) return json(401, { error: "signin", message: "Sign in first." });
    const id = Number(body.id);
    if (!Number.isInteger(id) || id <= 0 || body.action !== "delete") return json(400, { error: "input", message: "That chat couldn't be found." });
    const { data, error } = await db().from("tutor_conversations").update({ hidden: true }).eq("id", id).eq("user_id", user.id).select("id");
    if (error) throw error;
    if (!data || !data.length) return json(404, { error: "missing", message: "That chat couldn't be found." });
    return json(200, { ok: true });
  } catch (err) {
    console.error(err);
    return json(500, { error: "server", message: "The chat couldn't be deleted. Try again." });
  }
};
