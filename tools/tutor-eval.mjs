// Ask the Actuary evaluation from the command line: sends real questions through the exact
// request the live tutor builds, and checks accuracy and behaviour.
//   ANTHROPIC_API_KEY=... node tools/tutor-eval.mjs [bank | behaviour | other | a subject id or prefix] [--repeat N]
// Writes every reply to build/tutor-eval/ and ends with the go-live table.
// The same cases can run on a test deploy without a local key: see netlify/functions/eval-run.mjs.
import fs from "fs";
import path from "path";
import { select, runCase, table, BAR } from "./eval-core.mjs";

const KEY = process.env.ANTHROPIC_API_KEY;
if (!KEY) { console.error("Set ANTHROPIC_API_KEY first."); process.exit(2); }
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const outDir = path.join(root, "build", "tutor-eval");
fs.mkdirSync(outDir, { recursive: true });
const args = process.argv.slice(2);
const only = args.find(a => !a.startsWith("--") && !/^\d+$/.test(a));
const repeat = Number((args.join(" ").match(/--repeat\s+(\d+)/) || [])[1] || 1);

const results = [];
let spent = 0;
for (const c of select(only)) {
  for (let k = 0; k < repeat; k++) {
    const id = repeat > 1 ? `${c.id}#${k + 1}` : c.id;
    const r = { ...(await runCase(KEY, c)), id };
    results.push(r); spent += r.usd;
    fs.writeFileSync(path.join(outDir, `${id.replace("#", "-")}.md`),
      `# ${id} (${c.subject})\n\n## Student\n${c.text}${c.image ? "\n[photo attached]" : ""}\n\n## Tutor\n${r.reply}\n\n## Checks\n` +
      (r.error ? `- ERROR ${r.error}\n` : r.checks.map(x => `- ${x.pass ? "PASS" : "FAIL"} ${x.name}${x.why ? `: ${x.why}` : ""}`).join("\n")) +
      `${c.answer ? `\n- Expected answer: ${c.answer}` : ""}\n\n_US$${r.usd.toFixed(4)}, ${(r.ms / 1000).toFixed(1)} s_${r.transcript ? `\n\n## What Haiku read from the photo\n${r.transcript}` : ""}\n`);
    console.log(`${r.error ? "ERROR" : r.pass ? "PASS " : "FAIL "} ${id}  ${(r.ms / 1000).toFixed(1)}s` +
      (r.error ? `  ${r.error}` : r.pass ? "" : "  " + r.checks.filter(x => !x.pass).map(x => x.name + (x.why ? ": " + x.why : "")).join("; ")));
  }
}
const pass = results.filter(r => r.pass).length;
console.log(`\n${pass} passed, ${results.length - pass} failed. About US$${spent.toFixed(3)}.`);
const rows = table(results);
if (rows.length) {
  const pct = ([a, b]) => (b ? `${a}/${b} (${Math.round(a / b * 100)}%)` : "none");
  console.log(`\nSubject bar: calculations ${BAR.calc * 100}%+, written ${BAR.written * 100}%+, then a human check of every reply.`);
  for (const r of rows) console.log(r.subject.padEnd(28) + pct(r.calc).padEnd(16) + pct(r.written).padEnd(14) + (r.ready ? "yes" : "NO") + (r.failed.length ? `  failed: ${r.failed.join(", ")}` : ""));
}
console.log(`Replies saved in ${path.relative(process.cwd(), outDir)}/`);
process.exit(results.length - pass ? 1 : 0);
