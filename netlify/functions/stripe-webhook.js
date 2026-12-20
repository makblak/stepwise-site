// Stripe sends subscription changes here. It is the only thing that sets an account to Pro
// or Strategist (Strategist accounts are Pro too, with strategist = true).
// In Stripe: Developers, Webhooks, add endpoint https://<your-site>/.netlify/functions/stripe-webhook
// Events: checkout.session.completed, customer.subscription.created, .updated, .deleted, .paused, .resumed
const Stripe = require("stripe");
const { db, json } = require("./_lib/server.js");
const { welcomeEmail } = require("./_lib/strategist-email.js");

const ACTIVE = new Set(["active", "trialing", "past_due"]); // past_due keeps access while Stripe retries the card

function periodEnd(sub) {
  // Newer Stripe API versions keep the period end on the subscription item.
  const t = sub.current_period_end || (sub.items && sub.items.data && sub.items.data[0] && sub.items.data[0].current_period_end);
  return t ? new Date(t * 1000).toISOString() : null;
}
const custOf = sub => (typeof sub.customer === "string" ? sub.customer : sub.customer.id);
const priceIds = sub => ((sub.items && sub.items.data) || []).map(i => i.price && i.price.id).filter(Boolean);
const isStrategist = sub => (sub.metadata && sub.metadata.plan === "strategist") ||
  (!!process.env.STRATEGIST_PRICE_ID && priceIds(sub).includes(process.env.STRATEGIST_PRICE_ID));

async function applySubscription(stripe, sub) {
  // When one subscription ends but the family has another live one (e.g. they moved from Pro
  // to Strategist), keep the live one's access instead of dropping to Free.
  let s = sub;
  if (!ACTIVE.has(s.status)) {
    const others = await stripe.subscriptions.list({ customer: custOf(sub), status: "all", limit: 20 });
    const live = (others.data || []).find(o => o.id !== sub.id && ACTIVE.has(o.status));
    if (live) s = live;
  }
  const active = ACTIVE.has(s.status);
  const update = { plan: active ? "pro" : "free", strategist: active && isStrategist(s), current_period_end: periodEnd(s) };
  let q = db().from("profiles").update(update);
  const userId = s.metadata && s.metadata.user_id;
  q = userId ? q.eq("id", userId) : q.eq("stripe_customer_id", custOf(s));
  const { error } = await q;
  if (error) throw error;
}

async function send(msg) {
  const key = process.env.RESEND_API_KEY;
  if (!key) return { ok: false, why: "no RESEND_API_KEY" };
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify(msg),
    });
    return r.ok ? { ok: true } : { ok: false, why: `${r.status} ${(await r.text()).slice(0, 200)}` };
  } catch (e) { return { ok: false, why: String(e) }; }
}

// A new Strategist: stop any separate Pro subscription (Strategist includes Pro), send the family
// the welcome email, and tell Stepwise to arrange the free first meeting.
async function startStrategist(stripe, sub, email) {
  const others = await stripe.subscriptions.list({ customer: custOf(sub), status: "active", limit: 20 });
  for (const o of others.data || []) {
    if (o.id !== sub.id && !isStrategist(o)) await stripe.subscriptions.cancel(o.id, { prorate: true });
  }
  const staff = process.env.ALERT_EMAIL;
  const w = welcomeEmail();
  // Emails to families need a verified sending domain (WELCOME_FROM, e.g. "Stepwise Tutoring <hello@stepwisetutoring.au>").
  // Until then, the welcome goes to Stepwise with a note to forward it, so no family misses it.
  let sent = { ok: false, why: "WELCOME_FROM not set" };
  if (email && process.env.WELCOME_FROM) {
    sent = await send({ from: process.env.WELCOME_FROM, to: [email], reply_to: staff || undefined, subject: w.subject, text: w.text });
  }
  if (!staff) return;
  const head = sent.ok
    ? `A family has just joined Strategist (A$135 a month) and has been sent the welcome email below.\n\nFamily email: ${email}\n\nNext: email them within two school days to arrange the free first meeting, then set a fortnightly check-in time.`
    : `A family has just joined Strategist (A$135 a month). The welcome email could NOT be sent to them automatically (${sent.why}). Please forward the email below to: ${email || "(no email given, check Stripe)"}\n\nThen email them within two school days to arrange the free first meeting.`;
  await send({ from: process.env.ALERT_FROM || "ATAR Actuary <onboarding@resend.dev>", to: [staff], subject: sent.ok ? "New Strategist student: arrange their first meeting" : "Action needed: forward the Strategist welcome email", text: `${head}\n\n----- Welcome email -----\nSubject: ${w.subject}\n\n${w.text}` });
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
      if (isStrategist(sub)) await startStrategist(stripe, sub, evt.data.object.customer_details && evt.data.object.customer_details.email);
      await applySubscription(stripe, sub);
    } else if (evt.type.startsWith("customer.subscription.")) {
      await applySubscription(stripe, evt.data.object);
    }
    return json(200, { received: true });
  } catch (err) {
    console.error(err);
    return json(500, { error: "server" }); // Stripe retries on failure
  }
};
