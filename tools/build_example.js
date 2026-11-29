// Writes public/example.json: the example student shown to signed-out visitors.
// Runs on every Netlify build, so the example always matches the current engine and data.
const fs = require("fs");
const path = require("path");
const { shape, A } = require("../netlify/functions/_lib/plan-core.js");

const input = {
  goal: 95, yearLevel: 12, hours: 12,
  subjects: [
    { course: "English Advanced", raw: 78, avg: 71, rank: 12, cohort: 80, strength: "average" },
    { course: "Mathematics Advanced", raw: 85, rank: 6, cohort: 60, strength: "above" },
    { course: "Mathematics Extension 1", raw: 72, rank: 5, cohort: 25, strength: "above" },
    { course: "Chemistry", raw: 80, avg: 66, rank: 4, cohort: 40, strength: "average", next: new Date(Date.now() + 10 * 864e5).toISOString().slice(0, 10) },
    { course: "Physics", rank: 9, cohort: 35, strength: "average" },
    { course: "Economics", raw: 70, strength: "average" },
  ],
};
const out = shape(A.plan(input), true, input.hours);
out.input = input;
out.courses = A.courses.map(c => c.name);
out.usage = { plan: "example" };
const file = path.join(__dirname, "..", "public", "example.json");
fs.writeFileSync(file, JSON.stringify(out));
console.log("wrote", path.relative(process.cwd(), file));
