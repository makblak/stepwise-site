// Stripe sends subscription changes here. It is the only thing that sets an account to Pro.
// In Stripe: Developers, Webhooks, add endpoint https://<your-site>/.netlify/functions/stripe-webhook
// Events: checkout.session.completed, customer.subscription.created,
//         customer.subscription.updated, customer.subscription.deleted
const Stripe = require("stripe");
const { db, json } = require("./_lib/server.js");

const ACTIVE = new Set(["active", "trialing", "past_due"]); // past_due keeps access while Stripe retries the card

function periodEnd(sub) {
  // Newer Stripe API versions keep the period end on the subscription item.
  const t = sub.current_period_end || (sub.items && sub.items.data && sub.items.data[0] && sub.items.data[0].current_period_end);
  return t ? new Date(t * 1000).toISOString() : null;
}

async function applySubscription(sub) {
  const customer = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
  const update = { plan: ACTIVE.has(sub.status) ? "pro" : "free", current_period_end: periodEnd(sub) };
  let q = db().from("profiles").update(update);
  const userId = sub.metadata && sub.metadata.user_id;
  q = userId ? q.eq("id", userId) : q.eq("stripe_customer_id", customer);
  const { error } = await q;
  if (error) throw error;
}

exports.handler = async event => {
  const stripe = Stripe(process.env.STRIPE_SECRET_KEY);
  const sig = (event.headers || {})["stripe-signature"];
  const raw = event.isBase64Encoded ? Buffer.from(event.body, "base64").toString("utf8") : event.body;
  let evt;
  try {
    evt = stripe.webhooks.constructEvent(raw, sig, process.env.STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    return json(400, { error: "signature" });
  }
  try {
    if (evt.type === "checkout.session.completed" && evt.data.object.subscription) {
      const sub = await stripe.subscriptions.retrieve(evt.data.object.subscription);
      await applySubscription(sub);
    } else if (evt.type.startsWith("customer.subscription.")) {
      await applySubscription(evt.data.object);
    }
    return json(200, { received: true });
  } catch (err) {
    console.error(err);
    return json(500, { error: "server" }); // Stripe retries on failure
  }
};
