# Stepwise Tutoring site and the ATAR Actuary

| Path | What it is |
| --- | --- |
| `public/` | The website. `index.html` is Stepwise Tutoring, `atar-actuary.html` the planner, plus privacy and terms |
| `public/js/` | `app.js` runs the planner page, `pro-ui.js` the Pro tools, share card and parent report, `api.js` talks to the server |
| `netlify/functions/` | Server code: `plan` (runs the engine, applies the free limit), `whatif`, `assessments`, `checkout`, `portal`, `stripe-webhook` |
| `netlify/functions/_lib/` | The engine, the UAC data and the Pro calculations. Kept on the server so nobody can copy them or skip the limits |
| `supabase/schema.sql` | Database tables and access rules. Safe to run again |
| `tests/` | `npm test`: engine against UAC's worked examples, the free/Pro rules, and the Pro features |
| `tools/` | Builds `public/example.json` (runs on every deploy) and the Claude preview |

## Plans

| | Free | Pro ($14.99 a month or $119 a year) |
| --- | --- | --- |
| Runs | 3 per calendar month | Unlimited |
| Chance, range, subject breakdown, summary | Yes | Yes |
| Share card (image of the result) | Yes | Yes |
| Where hours count most | Top change | Top three and combined effect |
| Weekly hour plan | Teaser | Yes |
| Compare a change (drop, add, mark, rank) | Teaser | Yes |
| Assessment tracker and chance-over-time chart | Teaser | Yes |
| Parent report (print or save as PDF) | No | Yes |
| Course chances (up to 5 courses, UAC preference order) | First course only | All, with a preference check |
| Marks you need (HSC mark, school rank, task mark per subject) | Teaser | Yes |

The server enforces every line of this table. Hiding a teaser in the browser doesn't unlock anything.

## Launching free first, Pro later

Pro sales are **off** until you switch them on, so you can launch the free planner while waiting for UAC's reply.

- Free only (now): leave `proOpen: false` in `public/js/config.js`, and don't set `PRO_OPEN` in Netlify. Pro buttons read "Pro opens soon" and checkout refuses on the server.
- Open Pro: set `proOpen: true` in `public/js/config.js`, add `PRO_OPEN` = `true` in Netlify's environment variables, then redeploy.

## Setup, in order

### 1. Supabase
1. New project. Region: **Sydney (ap-southeast-2)**.
2. SQL Editor, New query: paste all of `supabase/schema.sql`, Run. If you already ran an older version, run the new one again: it only adds the assessment tracker table.
3. Authentication, URL Configuration: set Site URL to your live address (your Netlify address first, your domain later) and add it under Redirect URLs.
4. Project settings, API: copy the **Project URL** and the **anon public** key into `public/js/config.js`. These two are safe to publish.
5. Keep the **service_role** key for step 3. Never put it in any file or chat.

### 2. Stripe (test mode first)
1. Product catalogue: add "ATAR Actuary Pro" with **two** recurring prices: A$14.99 monthly and A$119 yearly. Copy both **Price IDs** (`price_...`).
2. Settings, Billing, Customer portal: turn on cancelling subscriptions and updating payment methods. Optionally allow switching between the two prices.
3. Copy the test **secret key** (`sk_test_...`) for step 3.

### 3. GitHub and Netlify
1. Put this folder in a GitHub repository (don't upload `node_modules` or `build`).
2. Netlify: Add new site, Import from GitHub. The settings come from `netlify.toml`.
3. Site configuration, Environment variables. Add:

| Name | Value |
| --- | --- |
| `SUPABASE_URL` | Supabase Project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service_role key |
| `STRIPE_SECRET_KEY` | `sk_test_...` |
| `STRIPE_PRICE_ID` | monthly `price_...` |
| `STRIPE_PRICE_ID_YEARLY` | yearly `price_...` |
| `STRIPE_WEBHOOK_SECRET` | from step 4 |
| `SITE_URL` | e.g. `https://stepwisetutoring.com.au` |
| `PRO_OPEN` | leave unset until you open Pro, then `true` |

4. Stripe, Developers, Webhooks, Add endpoint: `https://<your-site>/.netlify/functions/stripe-webhook`. Events: `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`. Copy the signing secret into `STRIPE_WEBHOOK_SECRET`, then redeploy.
5. Forms: after the first deploy, Forms, Notifications: email yourself new `enquiry` submissions.

### 4. Test before going live
- Sign up with your email, run three plans, check the fourth is blocked.
- Turn Pro on (above). Get Pro with Stripe's test card `4242 4242 4242 4242` (any future date, any CVC), once monthly and once yearly on two test accounts. Check each account switches to Pro.
- As Pro: change the study hours and rerun; compare dropping a subject; log two tasks and press "Use my latest results"; open the parent report and save it as a PDF; make a share card on your phone.
- Cancel in Manage subscription and check it returns to Free at period end.
- Then switch Stripe to live mode: new live Price IDs, live secret key, live webhook secret.

### Before launch
- Send the UAC permission email, and keep Pro off until you have an answer.
- Fill the remaining `[placeholder]` in the terms (lesson payment), and have the privacy policy and terms checked.

## How the Pro features work

- **Weekly hour plan** (`_lib/pro.js`): starts from the engine's value per hour for each subject. Hours go one at a time to the subject where the next hour is worth most. Value halves every third of a subject's "step" hours (at most every 4 hours), so hours spread out. A task within 7 days adds 50% to a subject's value, within 14 days 25%. Subjects counting in under 15% of outcomes get none. All of this is an assumption, and the page says so.
- **Compare a change**: reruns the full simulation for each change (up to 3) and shows chance, middle estimate and range beside the current plan.
- **Assessment tracker**: tasks are stored in `assessments` (Supabase), written only by the server. "Use my latest results" fills the subject table from each subject's newest task and reruns the plan.
- **Share card**: a 1080 by 1350 image drawn in the browser. On phones it opens the share sheet; elsewhere it downloads.
- **Parent report**: a one-page A4 summary printed from the browser (Save as PDF works everywhere).

- **Marks you need** (`_lib/goals.js`): finds, by bisection, the smallest shift (the same for every subject, in state standard deviations) that gives a 50% and an 80% chance of the goal, using the engine's fixed random draws so the search is smooth. Each subject's shifted position is turned back into an HSC mark, and into changes from the rank and task mark the student entered (the engine's own rank and class-spread assumptions run backwards).
- **Course chances** (`_lib/goals.js`): the share of the same 6,000 simulated ATARs that, plus the student's bonus points, reach each course's selection rank. Students enter the selection rank themselves; nothing about any university is stored in the site. The preference check follows UAC's rule that preferences are considered in order: it warns when nothing is safe and when a safe course sits above others.
- **Strategist**: not self-serve. The pricing section links to the enquiry form with Strategist preselected (`index.html?topic=strategist`). Founding places are confirmed and billed by hand.

## Data updates
When UAC publishes a scaling report: add the year to `aggToAtar` and `yearWeights` in `netlify/functions/_lib/data.js`, update course rows, run `npm test`, deploy.
