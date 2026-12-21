// POST /.netlify/functions/checkout  { plan?: "strategist" } -> { url } for Stripe Checkout (monthly)
const Stripe = require("stripe");
const { db, json, bearer, userFromToken, siteUrl, proOpen } = require("./_lib/server.js");

exports.handler = async event => {
  if (event.httpMethod !== "POST") return json(405, { error: "method" });
  try {
    const user = await userFromToken(bearer(event));
    if (!user) return json(401, { error: "signin", message: "Sign in before upgrading." });
    if (!proOpen()) return json(503, { error: "closed", message: "Pro isn't open yet. The free planner works in the meantime." });
    let body = {};
    try { body = JSON.parse(event.body || "{}"); } catch (e) { /* default to Pro */ }
    const strategist = body.plan === "strategist";
    // Which ad the student came from, if any (utm_source / utm_campaign), shown on the subscription in Stripe.
    const tag = v => String(v || "").replace(/[^A-Za-z0-9_.-]/g, "").slice(0, 40);
    const ref = body.ref && typeof body.ref === "object" ? { source: tag(body.ref.source), campaign: tag(body.ref.campaign) } : null;
    const refMeta = ref && ref.source ? { source: ref.source, ...(ref.campaign ? { campaign: ref.campaign } : {}) } : {};
    const price = strategist ? process.env.STRATEGIST_PRICE_ID : process.env.STRIPE_PRICE_ID;
    if (!price) return json(500, { error: "server", message: "That plan isn't set up yet." });
    const stripe = Stripe(process.env.STRIPE_SECRET_KEY);

    const { data: profile } = await db().from("profiles").select("stripe_customer_id,strategist,plan").eq("id", user.id).maybeSingle();
    // Never start a second Pro subscription for an account that already has Pro.
    if (!strategist && profile && profile.plan === "pro") return json(409, { error: "already", message: "You already have Pro. Use Manage to change or cancel it." });
    if (strategist) {
      if (profile && profile.strategist) return json(409, { error: "already", message: "You're already on Strategist." });
      // Places are limited (STRATEGIST_PLACES, default 5).
      const places = Number(process.env.STRATEGIST_PLACES || 5);
      const { count } = await db().from("profiles").select("id", { count: "exact", head: true }).eq("strategist", true);
      if ((count || 0) >= places) return json(409, { error: "full", message: "Strategist places are full for now. Use the enquiry form and we'll tell you when one opens." });
    }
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
      subscription_data: { metadata: { user_id: user.id, ...(strategist ? { plan: "strategist" } : {}), ...refMeta } },
      metadata: refMeta,
      allow_promotion_codes: true,
      ...(strategist ? { custom_text: { submit: { message: "After you pay, your strategist will email you within two school days to arrange a free first meeting. Check your inbox for a welcome email explaining how Strategist works." } } } : {}),
      success_url: `${siteUrl()}/atar-actuary.html?upgraded=${strategist ? "strategist" : "1"}`,
      cancel_url: `${siteUrl()}/atar-actuary.html#pricing`,
    });
    return json(200, { url: session.url });
  } catch (err) {
    console.error(err);
    return json(500, { error: "server", message: "Checkout couldn't start. Try again in a minute." });
  }
};
