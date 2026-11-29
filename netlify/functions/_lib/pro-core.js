// Logic for the Pro-only endpoints (what-if comparison, assessment tracker),
// kept free of network code so it can be tested with fake dependencies.
const { sanitize } = require("./plan-core.js");
const { whatIf } = require("./pro.js");
require("./data.js");
const A = require("./engine.js");

const COURSES = new Set(A.courses.map(c => c.name));
const TYPES = new Set(["drop", "add", "mark", "rank"]);

async function requirePro(token, deps) {
  const user = await deps.getUser(token);
  if (!user) return { error: { status: 401, body: { error: "signin", message: "Sign in first." } } };
  const profile = await deps.getProfile(user.id);
  if (!deps.isPro(profile)) return { error: { status: 402, body: { error: "pro", message: "This is part of Pro." } } };
  return { user };
}

async function handleWhatIf({ token, body }, deps) {
  const gate = await requirePro(token, deps);
  if (gate.error) return gate.error;
  const input = sanitize(body && body.input);
  if (!input) return { status: 400, body: { error: "input", message: "Run your plan first, then compare a change." } };
  const changes = (Array.isArray(body.changes) ? body.changes : [])
    .filter(c => c && TYPES.has(c.type) && typeof c.course === "string")
    .slice(0, 3);
  if (!changes.length) return { status: 400, body: { error: "input", message: "Choose a change to compare." } };
  return { status: 200, body: { rows: whatIf(input, changes) } };
}

const num = (v, lo, hi) => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : null;
};
const cleanText = (v, max) => (typeof v === "string" ? v.replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max) : "");

function sanitizeAssessment(a) {
  if (!a || !COURSES.has(a.course)) return null;
  const date = typeof a.task_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(a.task_date) ? a.task_date : null;
  const mark = num(a.mark, 0, 100);
  if (!date || mark === null) return null;
  const cohort = num(a.cohort, 1, 1000);
  let rank = num(a.rank, 1, 1000);
  if (rank !== null && cohort !== null) rank = Math.min(rank, cohort);
  return {
    course: a.course,
    task_date: date,
    title: cleanText(a.title, 80) || "Assessment task",
    mark,
    class_avg: num(a.class_avg, 0, 100),
    rank: rank === null ? null : Math.round(rank),
    cohort: cohort === null ? null : Math.round(cohort),
    weight: num(a.weight, 0, 100),
  };
}

/**
 * deps: getUser, getProfile, isPro, listAssessments(userId), insertAssessment(userId, row),
 *       deleteAssessment(userId, id), countAssessments(userId)
 */
const MAX_ASSESSMENTS = 300;
async function handleAssessments({ token, body }, deps) {
  const gate = await requirePro(token, deps);
  if (gate.error) return gate.error;
  const uid = gate.user.id;
  const action = body && body.action;
  if (action === "list") return { status: 200, body: { rows: await deps.listAssessments(uid) } };
  if (action === "add") {
    const row = sanitizeAssessment(body.row);
    if (!row) return { status: 400, body: { error: "input", message: "Add a subject, a date and a mark." } };
    if ((await deps.countAssessments(uid)) >= MAX_ASSESSMENTS) return { status: 400, body: { error: "full", message: "You've reached the limit of saved tasks. Delete some old ones first." } };
    await deps.insertAssessment(uid, row);
    return { status: 200, body: { rows: await deps.listAssessments(uid) } };
  }
  if (action === "delete") {
    const id = Number(body.id);
    if (!Number.isInteger(id) || id < 1) return { status: 400, body: { error: "input", message: "That task couldn't be found." } };
    await deps.deleteAssessment(uid, id);
    return { status: 200, body: { rows: await deps.listAssessments(uid) } };
  }
  return { status: 400, body: { error: "input", message: "Unknown action." } };
}

// Latest result per subject, in the planner's input format (mark, class average, rank).
function latestBySubject(rows) {
  const out = {};
  for (const r of rows.slice().sort((a, b) => (a.task_date < b.task_date ? -1 : a.task_date > b.task_date ? 1 : (a.id || 0) - (b.id || 0)))) {
    const prev = out[r.course] || {};
    out[r.course] = {
      raw: r.mark,
      avg: r.class_avg === null || r.class_avg === undefined ? undefined : r.class_avg,
      rank: r.rank === null || r.rank === undefined ? prev.rank : r.rank,
      cohort: r.cohort === null || r.cohort === undefined ? prev.cohort : r.cohort,
    };
  }
  return out;
}

module.exports = { handleWhatIf, handleAssessments, sanitizeAssessment, latestBySubject, requirePro, MAX_ASSESSMENTS };
