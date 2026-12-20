// The page reads server replies as { status, data } (see public/js/api.js `call`).
// The preview stand-in must return the same shape, or a bug can hide in the preview and
// only show on the live site (this happened with the practice tracker in Dec 2026).
const fs = require("fs"), path = require("path");
let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log(`${c ? "PASS" : "FAIL"}  ${m}`); };
const api = fs.readFileSync(path.join(__dirname, "../public/js/api.js"), "utf8");
ok(/return \{ status: r\.status, data \}/.test(api) || /status: r\.status,\s*data/.test(api), "api.js call() returns { status, data }");
const js = fs.readdirSync(path.join(__dirname, "../public/js")).filter(f => f.endsWith(".js") && f !== "api.js");
for (const f of js) {
  const src = fs.readFileSync(path.join(__dirname, "../public/js", f), "utf8");
  ok(!/\br\.body\b/.test(src), `${f} reads replies as r.data, not r.body`);
}
const prev = fs.readFileSync(path.join(__dirname, "../tools/preview-api.js"), "utf8");
ok(!/status:\s*\d+\s*,\s*body:/.test(prev), "preview stand-ins return { status, data }");
if (fails) { console.log(`\n${fails} contract check(s) failed`); process.exit(1); }
console.log("\nAll contract checks passed");
