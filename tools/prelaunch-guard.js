// Runs at the start of every Netlify build. On a production build it stops the deploy if any
// test-only code is still in the repo, so the eval endpoints can never go live by accident.
const fs = require("fs");
const path = require("path");
const TEST_ONLY = ["netlify/functions/eval-run.mjs", "netlify/functions/eval-check.mjs"];
const root = path.resolve(__dirname, "..");
const found = TEST_ONLY.filter(f => fs.existsSync(path.join(root, f)));
if (process.env.CONTEXT === "production" && found.length) {
  console.error(`\nProduction build stopped: test-only files are still present:\n  ${found.join("\n  ")}\nDelete them before merging to main.\n`);
  process.exit(1);
}
if (found.length) console.log(`prelaunch-guard: test-only files present (${found.length}); allowed on ${process.env.CONTEXT || "local"} builds.`);
