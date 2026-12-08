// Shared helpers for the Netlify functions. Secrets come from Netlify environment variables.
// The .mjs functions swap in the fetch-based client in rest.js (useClient), because Netlify
// doesn't package @supabase/supabase-js for them; the other functions load supabase-js here.
let admin = null, factory = null;
function useClient(createClient) { factory = createClient; admin = null; }
function db() {
  if (!admin) {
    const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
    if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) throw new Error("Supabase environment variables are missing");
    const createClient = factory || require("@supabase/supabase-js").createClient;
    admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  }
  return admin;
}

const json = (statusCode, body) => ({
  statusCode,
  headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  body: JSON.stringify(body),
});

function bearer(event) {
  const h = event.headers || {};
  const v = h.authorization || h.Authorization || "";
  return v.startsWith("Bearer ") ? v.slice(7) : null;
}

async function userFromToken(token) {
  if (!token) return null;
  const { data, error } = await db().auth.getUser(token);
  return error ? null : data.user;
}

// Pro counts as active until the paid period ends, plus 3 days' grace for late renewals.
function isPro(profile, now = new Date()) {
  if (!profile || profile.plan !== "pro") return false;
  if (!profile.current_period_end) return true;
  return new Date(profile.current_period_end).getTime() + 3 * 864e5 > now.getTime();
}

// Pro sales are switched off until PRO_OPEN is set to "true" in Netlify (e.g. after UAC replies).
const proOpen = () => process.env.PRO_OPEN === "true";

const siteUrl = () => (process.env.SITE_URL || process.env.URL || "").replace(/\/$/, "");

module.exports = { db, useClient, json, bearer, userFromToken, isPro, siteUrl, proOpen };
