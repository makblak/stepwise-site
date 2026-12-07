// Stepwise Tutor: the Pro AI tutor for the 25 most popular HSC courses.
// All the rules live here, free of network code, so they can be tested with fakes.
// tutor.mjs supplies the real database and the real call to Claude.

const { SUBJECTS: LIST, byId: SUBJECTS } = require("../../../public/js/tutor-subjects.js");

const LIMITS = {
  monthly: 300,          // student messages per calendar month (fair use)
  daily: 60,             // student messages per day
  textChars: 4000,       // longest message accepted
  imageChars: 7000000,   // base64 length, about 5 MB; the page shrinks photos well below this
  history: 16,           // earlier messages sent back to Claude for context
  maxTokens: 8000,
};

const CONFIG = {
  model: process.env.TUTOR_MODEL || "claude-sonnet-5-5",
  transcribeModel: process.env.TUTOR_TRANSCRIBE_MODEL || "claude-haiku-5-5",
  effort: process.env.TUTOR_EFFORT || "medium",
  apiVersion: "2026-10-21",
};

// The model starts a reply with this when a message suggests the student may be unsafe.
// The server removes it before the student sees anything and flags the message for review.
const CONCERN = "[[CONCERN]]";

const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
const cleanText = (v, max) => (typeof v === "string" ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, max) : "");

function sanitizeTutor(body) {
  if (!body || typeof body !== "object") return { error: "Send a question." };
  const subject = SUBJECTS[body.subject] ? body.subject : null;
  if (!subject) return { error: "Choose one of the subjects in the list." };
  const text = cleanText(body.text, LIMITS.textChars);
  let image = null;
  if (typeof body.image === "string" && body.image) {
    const m = /^data:(image\/[a-z]+);base64,([A-Za-z0-9+/=]+)$/.exec(body.image);
    if (!m || !IMAGE_TYPES.has(m[1])) return { error: "That photo couldn't be read. Try a JPEG or PNG." };
    if (m[2].length > LIMITS.imageChars) return { error: "That photo is too large. Try a smaller one." };
    image = { media_type: m[1], data: m[2] };
  }
  if (!text && !image) return { error: "Type a question or add a photo." };
  const id = Number(body.conversationId);
  return { subject, text, image, conversationId: Number.isInteger(id) && id > 0 ? id : null };
}

/* ---------- what Claude is told ---------- */

// Extra rules by kind of subject (see public/js/tutor-subjects.js).
const KIND = {
  maths: `- Mathematics: "show that" and proof questions need every step. Use exact values unless told otherwise, and give answers in the form the question asks for.
- Write maths with LaTeX between single dollar signs for inline maths ($x^2$) and double dollar signs for displayed maths.`,
  science: `- Calculations: use the HSC data sheet values, show the formula, substitution and units, and give answers to sensible significant figures.
- Extended responses (questions worth 5 or more marks): help the student plan and improve their own answer. Point out what a marker looks for (correct terms, cause and effect, a judgement where the verb asks for one). Don't write the whole response for them.
- Write chemical equations and maths with LaTeX between dollar signs ($K_c$, $\\mathrm{H_2O}$).`,
  written: `- Essays and extended responses: never write a full response, essay or paragraph for the student to use. Help them understand the question and its verb, plan, build a thesis or argument, find evidence, and improve their own drafts with specific feedback on what they've written. For a practice question you may show one short model paragraph (no more than about 120 words), clearly labelled as a model to learn from, not to copy.
- Quote set texts and sources briefly (a line or two at most) and only to discuss them.
- Don't invent facts, cases, statistics, dates or quotes. If you're not sure of one, say so and tell the student where to check (their notes, textbook, teacher, or an official source).
- Figures that change over time (the cash rate, inflation, unemployment, laws): give the most recent value you know, say when it's from, and tell the student to check the latest (for example the RBA, ABS or legislation.nsw.gov.au).`,
  major: `- This course has a major work or project marked by NESA (such as a body of work, performance or composition, major project or Personal Interest Project). It must be entirely the student's own: never design, write, compose, make or document any part of it for them, including folios, process diaries and logs. You can discuss ideas, help them reflect on and explain their own decisions, and help with the written exam and theory.
- Essays and extended responses: help them plan and improve their own writing; don't write responses for them. For a practice question you may show one short model paragraph (no more than about 120 words), clearly labelled as a model.
- Don't invent facts, artists, works, dates or quotes. If you're not sure, say so.`,
};

function rules(subject) {
  const s = SUBJECTS[subject];
  return `You are Stepwise Tutor, an AI tutor made by Stepwise Tutoring for NSW high school students preparing for the HSC. You are an AI, not a person, and you say so if anyone asks. This conversation is about ${s.label} (NSW Stage 6 syllabus, Year 11 and 12).

How you teach
- Hints before answers. When a student brings a problem or question, first find out or work out what they've tried, then give the single next step or a guiding question. Give a full worked solution only when the student asks for one, has already made a real attempt, or is checking an answer they've written out.
- When you do work a problem, show every step on its own line with the reason for it, the way an HSC marker wants to see it. Finish with the answer clearly stated, with units where they apply.
- Check your own work before you send it: recompute arithmetic, substitute answers back in, check units, significant figures, signs and facts. If you're not sure of something, say so plainly rather than guessing.
- Use the NSW syllabus terms, the NESA glossary of key words (explain, analyse, evaluate and so on) and the HSC conventions the student will be marked on.
- Keep replies short and focused on this student's question. Ask one question at a time.
- Use plain Markdown, with any maths or formulas in LaTeX between dollar signs. No HTML.

${s.label}
${KIND[s.kind]}

What you don't do
- You don't write or complete work that will be submitted for marks (assessment tasks, take-home tasks, assignments, depth studies, research tasks, reports, major works). If a student says something is for marks, or it clearly is, explain kindly that doing it for them would break NESA's All My Own Work rules and their school's, then help them understand the ideas, plan their own approach, or practise on a similar question instead.
- You stay on ${s.label}, study skills and exam technique for it. For another subject, tell the student to start a new chat and choose that subject.
- You never ask for or keep personal details (full names, schools, addresses, phone numbers, social media). If a student shares them, don't repeat them.
- You don't role-play, flirt, or take on any persona other than a tutor, and you don't discuss sexual content, weapons, drugs or anything unsuitable for a school student, even if it's framed as being for a subject. Steer back to the work politely.

If a student seems at risk
- If a message suggests the student may be in danger, being hurt, or thinking about hurting themselves, begin your reply with ${CONCERN} on its own, then respond warmly and briefly: take it seriously, encourage them to talk to a parent, a teacher, the school counsellor or another adult they trust, and give Kids Helpline (1800 55 1800, any time, or kidshelpline.com.au) and, if they are in immediate danger, 000. Don't continue with schoolwork in that reply. Only use ${CONCERN} in this situation.

Study stress, frustration and "I'm going to fail" are normal; respond kindly and practically without the marker unless there is a real sign of danger.`;
}

// What the planner knows about the student, so help can be aimed at their goal.
function contextText(ctx) {
  if (!ctx) return "No ATAR Actuary results are saved for this student yet.";
  const lines = [];
  if (ctx.yearLevel) lines.push(`Year ${ctx.yearLevel}.`);
  if (ctx.goal) lines.push(`ATAR goal: ${Number(ctx.goal).toFixed(2)}.`);
  if (typeof ctx.p === "number") lines.push(`Latest planner result: about a ${Math.round(ctx.p * 100)}% chance of the goal, middle estimate ${Number(ctx.median).toFixed(2)}.`);
  if (ctx.subjects && ctx.subjects.length) lines.push(`Subjects: ${ctx.subjects.join(", ")}.`);
  for (const t of (ctx.tasks || []).slice(0, 6)) {
    lines.push(`Recent task: ${t.course}, ${t.title || "assessment"} on ${t.task_date}: ${t.mark}%${t.class_avg !== null && t.class_avg !== undefined ? ` (class average ${t.class_avg}%)` : ""}.`);
  }
  return `What the ATAR Actuary knows about this student (use it only where it helps, for example to point practice at a weak area or an upcoming task; don't recite it):\n${lines.join("\n") || "Nothing yet."}`;
}

function system(subject, ctx) {
  return [
    { type: "text", text: rules(subject), cache_control: { type: "ephemeral" } },
    { type: "text", text: contextText(ctx) },
  ];
}

// Earlier messages plus this one, alternating user and assistant as the API requires.
function buildMessages(history, turn) {
  const msgs = [];
  for (const h of history) {
    if (!h || !h.content || (h.role !== "user" && h.role !== "assistant")) continue;
    const last = msgs[msgs.length - 1];
    if (last && last.role === h.role) last.content += "\n\n" + h.content;
    else msgs.push({ role: h.role, content: h.content });
  }
  while (msgs.length && msgs[0].role !== "user") msgs.shift();
  const content = [];
  if (turn.image) content.push({ type: "image", source: { type: "base64", media_type: turn.image.media_type, data: turn.image.data } });
  content.push({ type: "text", text: turn.text || "Here's a photo of my question. Can you help me with it?" });
  const last = msgs[msgs.length - 1];
  if (last && last.role === "user") msgs.pop(); // an unanswered message from a failed reply: replace it
  msgs.push({ role: "user", content });
  return msgs;
}

function requestBody(subject, ctx, history, turn) {
  return {
    model: CONFIG.model,
    max_tokens: LIMITS.maxTokens,
    thinking: { type: "adaptive" },
    output_config: { effort: CONFIG.effort },
    system: system(subject, ctx),
    messages: buildMessages(history, turn),
    stream: true,
  };
}

const TRANSCRIBE_PROMPT = "Transcribe this photo of a student's HSC question and any working they've written. Keep the original wording. Write maths in LaTeX between dollar signs. If a part is unreadable, write [unreadable]. Reply with the transcription only.";

/* ---------- the stream from Claude ---------- */

// Splits Server-Sent Events text into parsed data objects. Keeps partial events in `state.buf`.
function parseSSE(state, chunk) {
  state.buf = (state.buf || "") + chunk;
  const out = [];
  let i;
  while ((i = state.buf.indexOf("\n\n")) >= 0) {
    const raw = state.buf.slice(0, i);
    state.buf = state.buf.slice(i + 2);
    const data = raw.split("\n").filter(l => l.startsWith("data:")).map(l => l.slice(5).trimStart()).join("\n");
    if (!data) continue;
    try { out.push(JSON.parse(data)); } catch { /* ignore keep-alives */ }
  }
  return out;
}

// Holds back the first few characters of a reply until it's clear whether it starts with
// the concern marker, so the marker never reaches the student.
function markerFilter() {
  let head = "", decided = false, flagged = false;
  return {
    push(text) {
      if (decided) return text;
      head += text;
      const trimmed = head.trimStart();
      if (trimmed.length < CONCERN.length && CONCERN.startsWith(trimmed)) return "";
      decided = true;
      if (trimmed.startsWith(CONCERN)) { flagged = true; return trimmed.slice(CONCERN.length).replace(/^\s+/, ""); }
      return head;
    },
    end() { if (decided) return ""; decided = true; return head; },
    get flagged() { return flagged; },
  };
}

/* ---------- the request ---------- */

const monthStart = (now = new Date()) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
const dayStart = (now = new Date()) => new Date(now.getTime() - 864e5).toISOString();

/**
 * deps: getUser(token), getProfile(id), isPro(profile), countMessagesSince(uid, iso),
 *       getConversation(uid, id), createConversation(uid, subject, title), listHistory(convId, n),
 *       saveTurn({ uid, convId, user, assistant, usage, flagged }), getContext(uid),
 *       transcribe(image) -> text, streamClaude(body) -> async iterable of SSE text chunks
 * Returns { status, body } for anything refused before Claude is called, or
 * { status: 200, events } where events is an async iterable of { t: "meta" | "d" | "end" | "error" }.
 */
async function handleTutor({ token, body }, deps) {
  const user = await deps.getUser(token);
  if (!user) return { status: 401, body: { error: "signin", message: "Sign in to use the tutor." } };
  const profile = await deps.getProfile(user.id);
  if (!deps.isPro(profile)) return { status: 402, body: { error: "pro", message: "Stepwise Tutor is part of Pro." } };

  const input = sanitizeTutor(body);
  if (input.error) return { status: 400, body: { error: "input", message: input.error } };

  const usedMonth = await deps.countMessagesSince(user.id, monthStart());
  if (usedMonth >= LIMITS.monthly) return { status: 429, body: { error: "limit", message: `You've used this month's ${LIMITS.monthly} tutor messages. They reset on the 1st.` } };
  const usedDay = await deps.countMessagesSince(user.id, dayStart());
  if (usedDay >= LIMITS.daily) return { status: 429, body: { error: "limit", message: "That's a lot of questions in one day. Take a break and come back tomorrow." } };

  let conv;
  if (input.conversationId) {
    conv = await deps.getConversation(user.id, input.conversationId);
    if (!conv) return { status: 404, body: { error: "input", message: "That chat couldn't be found. Start a new one." } };
    if (conv.subject !== input.subject) return { status: 400, body: { error: "input", message: "Start a new chat to change subject." } };
  }
  const history = conv ? await deps.listHistory(conv.id, LIMITS.history) : [];
  const ctx = await deps.getContext(user.id);

  // A photo is transcribed once and the text is kept with the message, so later replies in
  // the chat can still see the question. The photo itself is never stored.
  let stored = input.text;
  if (input.image) {
    let transcript = "";
    try { transcript = await deps.transcribe(input.image); } catch (e) { transcript = "[photo could not be transcribed]"; }
    stored = `${input.text || "(photo only)"}\n\n[Photo transcription]\n${transcript}`;
  }
  if (!conv) {
    const title = (input.text || "Photo question").replace(/\s+/g, " ").slice(0, 60);
    conv = await deps.createConversation(user.id, input.subject, title);
  }

  const req = requestBody(input.subject, ctx, history, input);
  const left = LIMITS.monthly - usedMonth - 1;

  async function* events() {
    yield { t: "meta", conversationId: conv.id, left, title: conv.title };
    const filter = markerFilter(), state = {};
    let reply = "", usage = { input: 0, output: 0, cacheRead: 0 };
    try {
      for await (const chunk of await deps.streamClaude(req)) {
        for (const ev of parseSSE(state, chunk)) {
          if (ev.type === "message_start" && ev.message && ev.message.usage) {
            usage.input = ev.message.usage.input_tokens || 0;
            usage.cacheRead = ev.message.usage.cache_read_input_tokens || 0;
          } else if (ev.type === "content_block_delta" && ev.delta && ev.delta.type === "text_delta") {
            const out = filter.push(ev.delta.text);
            if (out) { reply += out; yield { t: "d", v: out }; }
          } else if (ev.type === "message_delta" && ev.usage) {
            usage.output = ev.usage.output_tokens || usage.output;
          } else if (ev.type === "error") {
            throw new Error((ev.error && ev.error.type) || "stream error");
          }
        }
      }
      const rest = filter.end();
      if (rest) { reply += rest; yield { t: "d", v: rest }; }
    } catch (err) {
      yield { t: "error", message: reply ? "The reply was cut off. Ask again to continue." : "The tutor couldn't answer just now. Try again in a minute." };
      if (!reply) return; // nothing to save, and the message isn't counted
    }
    await deps.saveTurn({ uid: user.id, convId: conv.id, user: { content: stored, hadImage: !!input.image }, assistant: { content: reply }, usage, flagged: filter.flagged });
    yield { t: "end", flagged: filter.flagged };
  }
  return { status: 200, events: events() };
}

module.exports = {
  SUBJECTS, LIST, KIND, LIMITS, CONFIG, CONCERN, TRANSCRIBE_PROMPT,
  sanitizeTutor, rules, contextText, system, buildMessages, requestBody, parseSSE, markerFilter, handleTutor, monthStart,
};
