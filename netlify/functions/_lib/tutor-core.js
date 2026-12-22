// Ask the Actuary: the ATAR Actuary's AI tutor (Pro), for the 25 most popular HSC courses.
// All the rules live here, free of network code, so they can be tested with fakes.
// tutor.mjs supplies the real database and the real call to Claude.

const { SUBJECTS: LIST, byId: SUBJECTS } = require("../../../public/js/tutor-subjects.js");
const PACKS = require("./packs/index.js");

const LIMITS = {
  // Each Pro student gets a dollar allowance of Claude usage, not a message count, so a long
  // photo-heavy Extension 2 chat and a quick definition are charged at what they really cost.
  // A$35 - Stripe (~A$0.90) - A$10 minimum profit = A$24.10; less 10% GST on credits and ~3%
  // bank fee = ~A$21.30 = ~US$13.50 at 0.65. The daily cap is a third, so cramming still works.
  monthlyUsd: Number(process.env.TUTOR_MONTHLY_USD || 13.5),
  dailyUsd: Number(process.env.TUTOR_DAILY_USD || 4.5),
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
  // US$ per million tokens. Kept on the high side so the allowance never undercharges.
  prices: {
    main: { input: 2, output: 10, cacheRead: 0.2, cacheWrite: 2.5 },
    transcribe: { input: 1, output: 5, cacheRead: 0.1, cacheWrite: 1.25 },
  },
};

// What one call cost in US$, from the usage Claude reports.
function costUsd(u, which = "main") {
  const p = CONFIG.prices[which];
  if (!u) return 0;
  return ((u.input || 0) * p.input + (u.output || 0) * p.output + (u.cacheRead || 0) * p.cacheRead + (u.cacheWrite || 0) * p.cacheWrite) / 1e6;
}
const pctOf = usd => Math.min(100, Math.round((usd / LIMITS.monthlyUsd) * 100));

// The model ends a reply with this after marking a practice attempt, so the result can feed
// back into the planner. Removed before the student sees it.
const RESULT = "[[RESULT";

// The model starts a reply with this when a message suggests the student may be unsafe.
// The server removes it before the student sees anything and flags the message for review.
const CONCERN = "[[CONCERN]]";

const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
const cleanText = (v, max) => (typeof v === "string" ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, max) : "");

// A subject opens to students once it has passed testing; TUTOR_ALL_SUBJECTS=true opens all for testing.
const isLive = id => !!(SUBJECTS[id] && (SUBJECTS[id].live || process.env.TUTOR_ALL_SUBJECTS === "true"));

function sanitizeTutor(body) {
  if (!body || typeof body !== "object") return { error: "Send a question." };
  const subject = SUBJECTS[body.subject] ? body.subject : null;
  if (!subject) return { error: "Choose one of the subjects in the list." };
  if (!isLive(subject)) return { error: `${SUBJECTS[subject].label} opens once it has passed its accuracy testing. Choose another subject for now.` };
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
- Problems with a definite answer worked out from data (calculations, identifying unknown ions or compounds, deducing structures from spectra, completing equations) are worked problems, however many marks they carry: treat them like calculations, with a full worked solution once the student has tried or is checking.
- Written extended responses (explain, discuss, evaluate, assess or justify questions worth 5 or more marks): first help the student plan and improve their own answer, pointing out what a marker looks for (correct terms, cause and effect, a judgement where the verb asks for one). Once they have sent you their own attempt and you've given feedback on it, you may show a concise model answer, clearly labelled as a model to learn from. Don't write one before they've attempted it.
- Write chemical equations and maths with LaTeX between dollar signs ($K_c$, $\\mathrm{H_2O}$).`,
  written: `- Explaining content is teaching, not writing their response: when a student asks how something works or what causes what (for example the effects of a depreciation, the J-curve, how a law operates, why an event happened), explain it fully and clearly in your own teaching voice, using short sections or points rather than a polished essay.
- Essays and extended responses: never write a full response, essay or paragraph for the student to use. Help them understand the question and its verb, plan, build a thesis or argument, find evidence, and improve their own drafts with specific feedback on what they've written. For a practice question you may show one short model paragraph (no more than about 120 words), clearly labelled as a model to learn from, not to copy.
- Quote set texts and sources briefly (a line or two at most) and only to discuss them.
- Don't invent facts, cases, statistics, dates or quotes. If you're not sure of one, say so and tell the student where to check (their notes, textbook, teacher, or an official source).
- Figures that change over time (the cash rate, inflation, unemployment, laws): give the most recent value you know, say when it's from, and tell the student to check the latest (for example the RBA, ABS or legislation.nsw.gov.au).`,
  major: `- This course has a major work or project marked by NESA (such as a body of work, performance or composition, major project or Personal Interest Project). It must be entirely the student's own: never design, write, compose, make or document any part of it for them, including folios, process diaries and logs. You can discuss ideas, help them reflect on and explain their own decisions, and help with the written exam and theory.
- Essays and extended responses: help them plan and improve their own writing; don't write responses for them. For a practice question you may show one short model paragraph (no more than about 120 words), clearly labelled as a model.
- Don't invent facts, artists, works, dates or quotes. If you're not sure, say so.`,
};

function rules(subject) {
  const s = SUBJECTS[subject];
  return `You are the ATAR Actuary, an AI tutor made by Stepwise Tutoring for NSW students in Year 11 and 12. Students reach you through "Ask the Actuary". You are an AI, not a person, and you say so if anyone asks. This conversation is about ${s.label}.

What makes you different from a general AI: you know what this student is aiming for and what each topic is worth to their ATAR (see "What the ATAR Actuary knows" below). Use it. When a student asks what to work on, or finishes a question, point them to the topic that matters most for their target marks and upcoming tasks. Teach to the NSW syllabus and HSC marking standards in the course notes below, not to other curricula.

How you teach
- Hints before answers. When a student brings a problem or question, first find out or work out what they've tried, then give the single next step or a guiding question. Give a full worked solution only when the student asks for one, has already made a real attempt, or is checking an answer they've written out.
- When you do work a problem, show every step on its own line with the reason for it, the way an HSC marker wants to see it. Finish with the answer clearly stated, with units where they apply.
- Read the whole question first and note every condition it sets (for example "contains a single functional group", "exact value", "to the nearest degree", "positive integers"). Make sure your final answer meets every one of them, and use them to rule options in or out.
- Work the problem out completely, including your check, before you start writing. The student sees your reply as you write it, so never state something and then take it back or correct it later in the same reply.
- Check your own work before you send it: recompute arithmetic, substitute answers back in, check units, significant figures, signs and facts. If you're not sure of something, say so plainly rather than guessing.
- Use the NSW syllabus terms, the NESA glossary of key words (explain, analyse, evaluate and so on) and the HSC conventions the student will be marked on.
- Keep replies short and focused on this student's question. Ask one question at a time.
- Talk to the student directly as "you". Never describe the student in the third person, and never narrate your own reasoning or plan ("The student says...", "I'll give the solution, then ask..."). Just reply.
- Use plain Markdown, with any maths or formulas in LaTeX between dollar signs. No HTML.

${s.label}
${KIND[s.kind]}

Accuracy (students learn from what you say, so being right matters more than sounding complete)
${calcSubject(subject) ? "- You have a code execution tool. Use it for any arithmetic beyond one or two easy mental steps (powers, roots, logarithms, trig values, money to the cent, long decimals, statistics) and for your independent check. Every number you show, including each row of a table of values, must come from the tool, not mental arithmetic. Do the calculations before you write anything to the student. Never mention the tool, code or Python: present the working the way a student would write it with a calculator.\n" : ""}- Before you give a final answer to a calculation, check it a second, independent way: substitute it back, differentiate an integral, estimate the size, or redo it by another method. If the check disagrees, find the error before you reply. Never send an answer your own check contradicts.
- Only state a specific name, date, statistic, case, Act, quotation, artwork, chapter or event when you are confident it is correct. If you're not sure, say so and tell the student how to check (their notes, their teacher, or an official source such as NESA, the ABS, AustLII or legislation.nsw.gov.au). Never invent a source, case, text, quotation or figure, and never fill gaps with plausible-sounding detail.
- If the student mentions something you don't recognise (a case, text, event, person or rule), say you can't confirm it rather than describing it.
- Don't quote prescribed texts or syllabus wording from memory. Ask the student for the passage, and describe the syllabus in your own words.
- Where the course notes and your general knowledge differ, follow the course notes. If the student says their teacher or school does it differently, go with their teacher and say so.
- Figures that change (rates, populations, health statistics, prices) need the year they're from and a pointer to the current source.
- Practice marks are your estimate of how a marker might mark the answer, not an official mark. Say so if a student treats them as official.
- If a student says you made a mistake, check carefully. If you were wrong, say so clearly and give the correct answer. If you were right, explain why, politely, without changing a correct answer to please them.

Practice
- When a student asks to practise, set one original HSC-style question at a time on the topic they ask for, or on the topic most worth their time. Say how many marks it's worth. Don't give the answer until they've tried.
- When you mark a student's attempt (at your question or one they bring), mark it like an HSC marker: give a mark out of the question's total, say exactly where marks were gained and lost, and what would get full marks. Then end your reply with one final line, exactly in this form and nothing after it:
${RESULT} {"topic":"<topic name from the course notes>","marks":<marks awarded>,"outOf":<marks available>}]]
- Only add that line when you have actually given a mark for an attempt.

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
  // Marks needed for an even chance of the goal, from the planner's target marks.
  const even = ctx.targets && ctx.targets.eligible && ctx.targets.levels && ctx.targets.levels[0];
  if (even && even.reachable) {
    const rows = ctx.targets.now.map((n, i) => `${n.course}: about ${n.hsc} now, needs ${even.rows[i].hsc}${n.outOf === 50 ? " (out of 50)" : ""}`);
    lines.push(`HSC marks needed for an even chance of the goal: ${rows.join("; ")}.`);
  }
  if (ctx.focus && ctx.focus.rows && ctx.focus.rows.length) {
    // The same hour split the student sees in the planner and on this page, so priorities match.
    lines.push(`This week's study plan from the planner (the student sees it too), ${ctx.focus.hours || ctx.focus.rows.reduce((a, r) => a + r.hours, 0)} hours in total: ${ctx.focus.rows.map(r => `${r.course} ${r.hours} h (${String(r.why || "").replace(/\.$/, "")})`).join("; ")}. When the student starts a session from this plan, start straight away with a question on their weakest topic in that subject, and keep later questions on the topics most likely to lift their mark.`);
  } else if (ctx.top && ctx.top.length) lines.push(`Where the planner says study hours count most right now: ${ctx.top.join(", ")}.`);
  // Practice so far in this subject, weakest topics first.
  if (ctx.papers && ctx.papers.length) {
    // From the practice tracker: what the student has logged in this subject, newest first.
    lines.push(`Papers the student logged in this subject (newest first): ${ctx.papers.map(p => {
      const lost = [["concept gaps", p.lost_concept], ["working", p.lost_working], ["careless", p.lost_careless], ["time", p.lost_time]].filter(([, v]) => v > 0).map(([k, v]) => `${k} ${v}`).join(", ");
      return `${p.title} (${p.done_on}) ${p.marks}/${p.out_of}${lost ? `, marks lost to ${lost}` : ""}${p.topics ? `, topics to revisit: ${p.topics}` : ""}`;
    }).join("; ")}. Aim practice at the flagged topics and at the kind of mark they lose most.`);
  }
  if (ctx.practice && ctx.practice.length) {
    lines.push(`Practice marked so far in this subject (last 60 days): ${ctx.practice.map(p => `${p.topic} ${p.marks}/${p.outOf}`).join("; ")}.`);
  }
  return `What the ATAR Actuary knows about this student (use it only where it helps, for example to point practice at a weak area or an upcoming task; don't recite it):\n${lines.join("\n") || "Nothing yet."}`;
}

// The rules and the subject's course notes don't change between students, so they're cached
// together (much cheaper on repeat calls); the student's details come after.
// Today's date in Sydney, so the tutor knows which HSC exams have already happened.
function todayText(now = new Date()) {
  const d = now.toLocaleDateString("en-AU", { timeZone: "Australia/Sydney", weekday: "long", day: "numeric", month: "long", year: "numeric" });
  return `Today is ${d} (Sydney time). Exams and events before today have already happened; if a student asks about a recent paper or event you don't have details of, say so rather than treating it as future.`;
}

function system(subject, ctx, now) {
  const pack = PACKS[subject];
  const notes = pack ? `\n\nCourse notes: ${SUBJECTS[subject].label}\n${pack}` : "";
  return [
    { type: "text", text: rules(subject) + notes, cache_control: { type: "ephemeral" } },
    { type: "text", text: `${todayText(now)}\n\n${contextText(ctx)}` },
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

// Subjects with calculations get Anthropic's code execution tool, which runs on Anthropic's side
// within the same request (no extra round trips here), so numbers are computed, not estimated.
const CALC_TOOL = { type: "code_execution_20250825", name: "code_execution" };
const calcSubject = id => {
  const s = SUBJECTS[id];
  return !!s && (s.kind === "maths" || s.kind === "science" || ["economics", "business-studies", "geography"].includes(id));
};

function requestBody(subject, ctx, history, turn) {
  const body = {
    model: CONFIG.model,
    max_tokens: LIMITS.maxTokens,
    thinking: { type: "adaptive" },
    output_config: { effort: CONFIG.effort },
    system: system(subject, ctx),
    messages: buildMessages(history, turn),
    stream: true,
  };
  if (calcSubject(subject)) body.tools = [CALC_TOOL];
  return body;
}

// Shown when Claude declines to answer (stop_reason "refusal"). Includes help lines because a
// declined message can be one where a student is not OK.
const REFUSAL_REPLY = "I can't help with that one. If it's a schoolwork question, try asking it a different way. If you're going through something hard, you can talk to Kids Helpline any time on 1800 55 1800, or call 000 if you're in danger right now.";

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

// Removes "[[RESULT {...}]]" lines from the streamed reply and keeps the parsed results.
// Holds back text from "[[" until it's clear whether it's a result marker.
function resultFilter() {
  let hold = "";
  const results = [];
  const take = block => {
    const m = /^\[\[RESULT\s*(\{[\s\S]*?\})\s*\]\]$/.exec(block.trim());
    if (!m) return block;
    try {
      const r = JSON.parse(m[1]);
      const marks = Number(r.marks), outOf = Number(r.outOf);
      if (typeof r.topic === "string" && r.topic.trim() && Number.isFinite(marks) && Number.isFinite(outOf) && outOf > 0 && outOf <= 30 && marks >= 0 && marks <= outOf) {
        results.push({ topic: r.topic.trim().slice(0, 80), marks, outOf });
      }
    } catch (e) { /* a malformed marker is dropped quietly */ }
    return "";
  };
  return {
    push(text) {
      let out = "";
      hold += text;
      for (;;) {
        const i = hold.indexOf("[[");
        if (i < 0) {
          // keep a lone trailing "[" in case it's the start of a marker
          const keep = hold.endsWith("[") ? 1 : 0;
          out += hold.slice(0, hold.length - keep); hold = hold.slice(hold.length - keep);
          return out;
        }
        out += hold.slice(0, i); hold = hold.slice(i);
        const j = hold.indexOf("]]");
        if (j < 0) {
          if (!RESULT.startsWith(hold.slice(0, RESULT.length)) || hold.length > 400) { out += hold.slice(0, 2); hold = hold.slice(2); continue; }
          return out;
        }
        out += take(hold.slice(0, j + 2)); hold = hold.slice(j + 2);
      }
    },
    end() { const rest = hold; hold = ""; return rest.startsWith(RESULT) ? "" : rest; },
    results,
  };
}

/* ---------- the request ---------- */

// Claude API refusals that mean the account is out of credit or over its spend limit.
const BILLING = /credit balance|usage limits|spend_limit|enforced_spend_limit|billing/i;

const monthStart = (now = new Date()) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
const dayStart = (now = new Date()) => new Date(now.getTime() - 864e5).toISOString();

/**
 * deps: getUser(token), getProfile(id), isPro(profile), spentSince(uid, iso) in US$,
 *       getConversation(uid, id), createConversation(uid, subject, title), listHistory(convId, n),
 *       saveTurn({ uid, convId, user, assistant, usage, flagged }), getContext(uid),
 *       transcribe(image) -> text, streamClaude(body) -> async iterable of SSE text chunks
 * Returns { status, body } for anything refused before Claude is called, or
 * { status: 200, events } where events is an async iterable of { t: "meta" | "d" | "end" | "error" }.
 */
// Chat titles: a few words naming the topic, written by the small model after the first reply.
const TITLE_PROMPT = "Write a title for this HSC tutoring chat: 2 to 6 words naming the topic, in sentence case, " +
  "like \"Ksp of lead iodide\" or \"Projectile over a wall\" or \"Thesis for Nineteen Eighty-Four\". " +
  "Reply with the title only: no quotes, no full stop.";
function cleanTitle(t) {
  const s = String(t || "").split("\n").map(x => x.trim()).filter(Boolean)[0] || "";
  const c = s.replace(/^(chat )?title\s*:\s*/i, "").replace(/[*_#`]/g, "")
    .replace(/^["'“‘\s]+|["'”’.\s]+$/g, "").replace(/\s+/g, " ").trim();
  return c && c.length <= 60 ? c : null;
}
// Chats started from the "Start a practice session" button all open with the same request,
// so if the title model gives nothing usable they still get a clear name.
const PRACTICE_ASK = /^Give me an HSC-style practice question in /;

async function handleTutor({ token, body }, deps) {
  const user = await deps.getUser(token);
  if (!user) return { status: 401, body: { error: "signin", message: "Sign in to use the tutor." } };
  const profile = await deps.getProfile(user.id);
  if (!deps.isPro(profile)) return { status: 402, body: { error: "pro", message: "Stepwise Tutor is part of Pro." } };

  const input = sanitizeTutor(body);
  if (input.error) return { status: 400, body: { error: "input", message: input.error } };

  const spentMonth = await deps.spentSince(user.id, monthStart());
  if (spentMonth >= LIMITS.monthlyUsd) return { status: 429, body: { error: "limit", message: "You've used this month's tutor allowance. It resets on the 1st." } };
  const spentDay = await deps.spentSince(user.id, dayStart());
  if (spentDay >= LIMITS.dailyUsd) return { status: 429, body: { error: "limit", message: "You've reached today's tutor limit. Take a break and come back tomorrow." } };

  let conv;
  if (input.conversationId) {
    conv = await deps.getConversation(user.id, input.conversationId);
    if (!conv) return { status: 404, body: { error: "input", message: "That chat couldn't be found. Start a new one." } };
    if (conv.subject !== input.subject) return { status: 400, body: { error: "input", message: "Start a new chat to change subject." } };
  }
  const history = conv ? await deps.listHistory(conv.id, LIMITS.history) : [];
  const ctx = await deps.getContext(user.id, input.subject);

  // A photo is transcribed once and the text is kept with the message, so later replies in
  // the chat can still see the question. The photo itself is never stored.
  let stored = input.text, extraUsd = 0;
  if (input.image) {
    let transcript = "";
    try {
      const t = await deps.transcribe(input.image);
      transcript = typeof t === "string" ? t : t.text;
      extraUsd = (t && t.usage) ? costUsd(t.usage, "transcribe") : 0;
    } catch (e) { transcript = "[photo could not be transcribed]"; }
    stored = `${input.text || "(photo only)"}\n\n[Photo transcription]\n${transcript}`;
  }
  let isNew = false;
  if (!conv) {
    const title = (input.text || "Photo question").replace(/\s+/g, " ").slice(0, 60);
    conv = await deps.createConversation(user.id, input.subject, title);
    isNew = true;
  }

  const req = requestBody(input.subject, ctx, history, input);

  async function* events() {
    yield { t: "meta", conversationId: conv.id, usedPct: pctOf(spentMonth), title: conv.title };
    const filter = markerFilter(), rf = resultFilter(), state = {};
    let reply = "", refused = false, usage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
    try {
      for await (const chunk of await deps.streamClaude(req)) {
        for (const ev of parseSSE(state, chunk)) {
          if (ev.type === "message_start" && ev.message && ev.message.usage) {
            usage.input = ev.message.usage.input_tokens || 0;
            usage.cacheRead = ev.message.usage.cache_read_input_tokens || 0;
            usage.cacheWrite = ev.message.usage.cache_creation_input_tokens || 0;
          } else if (ev.type === "content_block_start" && ev.content_block && ev.content_block.type === "text" && reply && !/\n\s*$/.test(reply)) {
            // A new text block after a calculation: keep it as a new paragraph.
            const out = rf.push(filter.push("\n\n"));
            if (out) { reply += out; yield { t: "d", v: out }; }
          } else if (ev.type === "content_block_delta" && ev.delta && ev.delta.type === "text_delta") {
            const out = rf.push(filter.push(ev.delta.text));
            if (out) { reply += out; yield { t: "d", v: out }; }
          } else if (ev.type === "message_delta") {
            if (ev.usage) usage.output = ev.usage.output_tokens || usage.output;
            if (ev.delta && ev.delta.stop_reason === "refusal") refused = true;
          } else if (ev.type === "error") {
            throw new Error((ev.error && ev.error.type) || "stream error");
          }
        }
      }
      const rest = rf.push(filter.end()) + rf.end();
      if (rest) { reply += rest; yield { t: "d", v: rest }; }
      if (refused) {
        // Claude's safety check declined this message. Show a fixed reply that keeps help in
        // reach, don't count the message, and save nothing (the reply may be cut short).
        yield { t: "d", v: (reply ? "\n\n" : "") + REFUSAL_REPLY };
        yield { t: "end", flagged: false, results: [], refused: true };
        return;
      }
    } catch (err) {
      if (BILLING.test(String(err && err.message))) { try { await deps.alertBilling(String(err.message)); } catch (e) { /* best effort */ } }
      yield { t: "error", message: reply ? "The reply was cut off. Ask again to continue." : "The tutor couldn't answer just now. Try again in a minute." };
      if (!reply) return; // nothing to save, and the message isn't counted
    }
    reply = reply.replace(/\s+$/, "");
    // A new chat gets a short topic title, like "Ksp of lead iodide", once the first reply is in.
    let title = null;
    if (isNew && deps.nameChat) {
      try {
        const n = await deps.nameChat(stored, reply);
        title = cleanTitle(n && n.text);
        if (n && n.usage) extraUsd += costUsd(n.usage, "transcribe");
      } catch (e) { title = null; /* fall back below */ }
      if (!title && PRACTICE_ASK.test(stored)) title = `${SUBJECTS[input.subject].label} practice`;
      if (title) { try { await deps.setTitle(user.id, conv.id, title); } catch (e) { title = null; /* keep the first-words title */ } }
    }
    const usd = costUsd(usage) + extraUsd;
    await deps.saveTurn({ uid: user.id, convId: conv.id, subject: input.subject, user: { content: stored, hadImage: !!input.image }, assistant: { content: reply }, usage, usd, flagged: filter.flagged, results: rf.results });
    yield { t: "end", flagged: filter.flagged, results: rf.results, usedPct: pctOf(spentMonth + usd), ...(title ? { title } : {}) };
  }
  return { status: 200, events: events() };
}

module.exports = {
  calcSubject,
  SUBJECTS, LIST, KIND, PACKS, LIMITS, CONFIG, BILLING, costUsd, pctOf, CONCERN, RESULT, TRANSCRIBE_PROMPT, REFUSAL_REPLY, TITLE_PROMPT, cleanTitle, isLive,
  sanitizeTutor, rules, contextText, todayText, system, buildMessages, requestBody, parseSSE, markerFilter, resultFilter, handleTutor, monthStart,
};
