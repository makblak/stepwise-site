// POST /.netlify/functions/checkout  body: { interval: "month" | "year" }  -> { url } for Stripe Checkout
const Stripe = require("stripe");
const { db, json, bearer, userFromToken, siteUrl, proOpen } = require("./_lib/server.js");

exports.handler = async event => {
  if (event.httpMethod !== "POST") return json(405, { error: "method" });
  try {
    const user = await userFromToken(bearer(event));
    if (!user) return json(401, { error: "signin", message: "Sign in before upgrading." });
    if (!proOpen()) return json(503, { error: "closed", message: "Pro isn't open yet. The free planner works in the meantime." });
    let body = {};
    try { body = JSON.parse(event.body || "{}"); } catch { /* default to monthly */ }
    const yearly = body.interval === "year";
    const price = yearly ? process.env.STRIPE_PRICE_ID_YEARLY : process.env.STRIPE_PRICE_ID;
    if (!price) return json(500, { error: "server", message: "That plan isn't set up yet." });
    const stripe = Stripe(process.env.STRIPE_SECRET_KEY);

    const { data: profile } = await db().from("profiles").select("stripe_customer_id").eq("id", user.id).maybeSingle();
    let customer = profile && profile.stripe_customer_id;
    if (!customer) {
      const c = await stripe.customers.create({ email: user.email, metadata: { user_id: user.id } });
      customer = c.id;
      await db().from("profiles").update({ stripe_customer_id: customer }).eq("id", user.id);
    }

    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer,
      client_reference_id: user.id,
      line_items: [{ price, quantity: 1 }],
      subscription_data: { metadata: { user_id: user.id } },
      allow_promotion_codes: true,
      success_url: `${siteUrl()}/atar-actuary.html?upgraded=1`,
      cancel_url: `${siteUrl()}/atar-actuary.html#pricing`,
    });
    return json(200, { url: session.url });
  } catch (err) {
    console.error(err);
    return json(500, { error: "server", message: "Checkout couldn't start. Try again in a minute." });
  }
};
