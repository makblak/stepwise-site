// Builds the two explainer pages (public/hsc-scaling-explained.html and public/hsc-subject-scaling.html)
// from the planner's UAC data, so the numbers always match the planner. Run: node tools/build_learn_pages.js
const fs = require("fs"), path = require("path");
require("../netlify/functions/_lib/data.js");
const D = globalThis.STEPWISE_DATA;
const B = "https://stepwisetutoring.au";
const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function page({ slug, title, h1, desc, body }) {
  return `<!doctype html>
<html lang="en-AU">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${B}/${slug}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="Stepwise Tutoring">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${B}/${slug}">
<meta property="og:image" content="${B}/img/og-actuary.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" type="image/png" href="img/favicon.png">
<link rel="apple-touch-icon" href="img/apple-touch-icon.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600;700&family=Source+Serif+4:opsz,wght@8..60,500;8..60,600;8..60,700&display=swap">
<link rel="stylesheet" href="styles.css">
</head>
<body>
<header class="bar"><div class="wrap"><a class="word" href="index.html"><img class="logo logo-light" src="img/stepwise-icon.png" alt="" width="42" height="33"><img class="logo logo-dark" src="img/stepwise-icon-dark.png" alt="" width="42" height="33"><span class="wt">Stepwise Tutoring</span></a><nav aria-label="Main"><a href="index.html">Tutoring</a><a href="atar-actuary.html">ATAR Actuary</a></nav></div></header>
<main class="wrap legal learn">
<div class="prose">
<h1>${esc(h1)}</h1>
${body}
<div class="learn-cta">
<p><b>See where your own marks are heading.</b> The ATAR Actuary uses this data to work out your chance of reaching your goal ATAR, the marks you need in each subject, and where your study hours count most.</p>
<p><a class="btn go" href="atar-actuary.html?utm_source=google&utm_campaign=learn">Try it free, no sign-up</a></p>
</div>
<p class="small muted">More: <a href="hsc-scaling-explained.html">How HSC scaling works</a> · <a href="hsc-subject-scaling.html">Which HSC subjects scale the most</a>. Written by Marcus, a 98.15 ATAR student and HSC tutor at Stepwise Tutoring. Not affiliated with UAC or NESA.</p>
</div>
</main>
<footer class="site-foot">
  <div class="wrap foot-base muted" style="margin-top:0">Stepwise Tutoring · ABN 46 277 426 484 · <a href="tel:0403494383">0403 494 383</a> · <a href="privacy.html">Privacy</a> · <a href="terms.html">Terms</a></div>
</footer>
</body>
</html>
`;
}

// ---- Which subjects scale the most ----
const yrs = Object.keys(D.history).map(Number).sort();
const rows = D.courses.map(c => {
  const meds = [c.sca[1]];
  for (const y of yrs) { const h = D.history[y] && D.history[y][c.name]; if (h) meds.push(h[1][1]); }
  return { name: c.name, units: c.units, n: c.n, hsc: c.hsc[1] * 2, sca: c.sca[1] * 2, sca90: c.sca[3] * 2, avg: (meds.reduce((a, b) => a + b, 0) / meds.length) * 2, years: meds.length };
}).sort((a, b) => b.sca - a.sca);
const fmt = (x, d = 1) => x.toFixed(d);
const table = `<div class="compare-wrap"><table class="learn-table">
<thead><tr><th>Course</th><th>Students</th><th>Middle student's HSC mark</th><th>Middle student's scaled mark</th><th>Top 10% scaled mark</th><th>Middle scaled mark, ${D.firstYear} to ${D.dataYear} average</th></tr></thead>
<tbody>
${rows.map(r => `<tr><td>${esc(r.name)}${r.units === 1 ? " <span class=\"muted\">(1 unit)</span>" : ""}</td><td>${r.n.toLocaleString("en-AU")}</td><td>${fmt(r.hsc, 0)}</td><td>${fmt(r.sca)}</td><td>${fmt(r.sca90)}</td><td>${fmt(r.avg)}${r.years < 5 ? ` <span class="muted">(${r.years} yr)</span>` : ""}</td></tr>`).join("\n")}
</tbody></table></div>`;
const top = rows.slice(0, 3).map(r => r.name);
const subj = page({
  slug: "hsc-subject-scaling",
  title: `Which HSC subjects scale the most? ${D.dataYear} scaling by subject`,
  h1: "Which HSC subjects scale the most?",
  desc: `Every NSW HSC course ranked by the scaled mark of its middle student in ${D.dataYear}, with the ${D.firstYear} to ${D.dataYear} average, from UAC's scaling reports.`,
  body: `
<p>This table ranks every NSW HSC course by the scaled mark of its middle student in the ${D.dataYear} HSC. ${esc(top[0])}, ${esc(top[1])} and ${esc(top[2])} sit at the top. All marks are out of 100. One-unit courses are shown per unit, doubled, so every row is on the same scale.</p>
<h2>How to read it</h2>
<ul>
<li><b>Middle student's HSC mark</b> is the mark of the student halfway down the course.</li>
<li><b>Middle student's scaled mark</b> is that same student's mark after UAC's scaling. Scaled marks are what add up to your ATAR, and they are usually lower than HSC marks.</li>
<li><b>Top 10% scaled mark</b> is the scaled mark of a student in the top tenth of the course.</li>
<li>The last column averages the middle scaled mark over the last five years, so one unusual year doesn't mislead you.</li>
</ul>
<h2>What it does and doesn't mean</h2>
<p>A high scaled mark mostly tells you that strong students take that course, so doing well in it means beating strong competition. It doesn't mean the course is easier, or that switching to it would raise your ATAR. UAC designs scaling so that students are "neither advantaged nor disadvantaged" by their choice of subjects. The best choice is still usually the course you can rank highly in.</p>
<p>UAC also warns that these figures are not a conversion table: one HSC mark can turn into a range of scaled marks. The ATAR Actuary reports ranges for that reason.</p>
<h2>${D.dataYear} scaling by subject</h2>
${table}
<p class="small muted">Source: UAC, Table A3 of the Report on the Scaling of the NSW HSC for ${D.firstYear} to ${D.dataYear - 1} and the Preliminary Report on the Scaling of the ${D.dataYear} NSW HSC. Percentiles are reported per unit out of 50 and doubled here. Health &amp; Movement Science replaced PDHPE from the ${D.dataYear} HSC. Software Engineering and Enterprise Computing began in 2025.</p>
`});

// ---- How scaling works ----
const a = D.aggToAtar[D.dataYear];
const at = atar => { const p = a.find(x => x[1] === atar); return p ? fmt(p[0]) : "?"; };
const howto = page({
  slug: "hsc-scaling-explained",
  title: "How HSC scaling works, explained simply",
  h1: "How HSC scaling works, explained simply",
  desc: "How your school marks, HSC exam and scaling turn into your ATAR, in plain English, with real numbers from UAC's latest scaling report.",
  body: `
<p>Your ATAR is a rank, not a mark. It compares you with everyone your age in NSW. Scaling is the step that makes marks from different courses fair to add together before that rank is worked out.</p>
<h2>1. Your HSC mark: half school, half exam</h2>
<p>Each HSC mark combines your school assessment mark and your HSC exam mark. Your school marks are adjusted to match how your school's students did in the exam, but your place in the order stays the same. That is why your <b>rank at school</b> matters so much: coming 3rd in your school's course keeps you near the top after the adjustment, whatever the raw marks were.</p>
<h2>2. Scaling: making courses comparable</h2>
<p>An 85 in one course isn't worth the same as an 85 in another, because the students taking them differ. UAC looks at how each course's students performed across all their subjects and adjusts each course's marks to match. Courses taken by students who do well everywhere end up with higher scaled marks. Scaled marks are not shown to students, and they are usually lower than HSC marks.</p>
<p><a href="hsc-subject-scaling.html">See how every course scaled in ${D.dataYear}.</a></p>
<h2>3. Your aggregate: best 10 units</h2>
<p>UAC adds up your scaled marks for your best 2 units of English and your best 8 other units, giving an aggregate out of 500. Most extension courses count as 1 unit; Mathematics Extension 2 counts as 2.</p>
<h2>4. Your ATAR: a rank</h2>
<p>Finally, your aggregate is ranked against everyone in your age group. In the ${D.dataYear} HSC, an aggregate of about ${at(80)} gave an ATAR of 80, about ${at(90)} gave 90, about ${at(95)} gave 95, and about ${at(99)} gave 99.</p>
<h2>What this means for your study</h2>
<ul>
<li>Your rank in each course at school matters more than any single mark.</li>
<li>Your best subjects all count, so lifting a weaker counted subject can be worth more than polishing your best one.</li>
<li>An extra hour is worth the most where it moves your rank and your scaled mark furthest. That changes from student to student, which is what the ATAR Actuary works out.</li>
</ul>
<p class="small muted">Sources: <a href="https://uac.edu.au/future-applicants/atar/how-your-atar-is-calculated" rel="noopener">UAC: How your ATAR is calculated</a>; UAC's Preliminary Report on the Scaling of the ${D.dataYear} NSW HSC (aggregates for each ATAR).</p>
`});

fs.writeFileSync(path.join(__dirname, "../public/hsc-subject-scaling.html"), subj);
fs.writeFileSync(path.join(__dirname, "../public/hsc-scaling-explained.html"), howto);
console.log("built", rows.length, "courses; ATAR 80/90/95/99 aggregates", at(80), at(90), at(95), at(99));
