// POST /.netlify/functions/portal  -> { url } for Stripe's customer portal (cancel, change card, invoices)
const Stripe = require("stripe");
const { db, json, bearer, userFromToken, siteUrl } = require("./_lib/server.js");

exports.handler = async event => {
  if (event.httpMethod !== "POST") return json(405, { error: "method" });
  try {
    const user = await userFromToken(bearer(event));
    if (!user) return json(401, { error: "signin", message: "Sign in to manage your subscription." });
    const { data: profile } = await db().from("profiles").select("stripe_customer_id,plan").eq("id", user.id).maybeSingle();
    if (!profile || !profile.stripe_customer_id) return json(404, { error: "none", message: profile && profile.plan === "pro" ? "Your Pro access was set up by Stepwise, so there's no subscription or card to manage." : "There's no subscription on this account yet." });
    const stripe = Stripe(process.env.STRIPE_SECRET_KEY);
    const session = await stripe.billingPortal.sessions.create({ customer: profile.stripe_customer_id, return_url: `${siteUrl()}/atar-actuary.html` });
    return json(200, { url: session.url });
  } catch (err) {
    console.error(err);
    return json(500, { error: "server", message: "Couldn't open subscription settings. Try again in a minute." });
  }
};
