// Stepwise Tutor rules, with a fake database and a fake Claude stream. Run: node tests/tutor.test.js
const T = require("../netlify/functions/_lib/tutor-core.js");
let fails = 0;
const ok = (label, cond) => { if (!cond) fails++; console.log(`${cond ? "PASS" : "FAIL"}  ${label}`); };

// SSE text as Claude sends it, cut into awkward pieces to test buffering.
function sse(texts, { thinking = true, cut = 7, error = false, refusal = false } = {}) {
  const evs = [{ type: "message_start", message: { usage: { input_tokens: 1200, cache_read_input_tokens: 900 } } }];
  if (thinking) evs.push({ type: "content_block_delta", index: 0, delta: { type: "thinking_delta", thinking: "secret reasoning" } });
  for (const t of texts) evs.push({ type: "content_block_delta", index: 1, delta: { type: "text_delta", text: t } });
  if (error) evs.push({ type: "error", error: { type: "overloaded_error" } });
  evs.push({ type: "message_delta", delta: { stop_reason: refusal ? "refusal" : "end_turn" }, usage: { output_tokens: 340 } }, { type: "message_stop" });
  const raw = evs.map(e => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join("");
  const parts = [];
  for (let i = 0; i < raw.length; i += cut) parts.push(raw.slice(i, i + cut));
  return parts;
}

function fakeDeps({ plan = "pro", used = 0, day = 0, transcribeObj = false, reply = ["Good start. ", "What is $x$?"], opts = {}, conv = null, failTranscribe = false } = {}) {
  const st = { saved: [], created: [], requests: [], transcribed: 0 };
  return {
    st,
    getUser: async t => (t === "good" ? { id: "u1" } : null),
    getProfile: async () => ({ plan }),
    isPro: p => p && p.plan === "pro",
    spentSince: async (uid, iso) => (iso === T.monthStart() ? used : day),
    alertBilling: async d => { st.billing = (st.billing || 0) + 1; st.billingDetail = d; },
    getConversation: async (uid, id) => (conv && conv.id === id ? conv : null),
    createConversation: async (uid, subject, title) => { const c = { id: 77, subject, title }; st.created.push(c); return c; },
    listHistory: async () => [{ role: "assistant", content: "orphan" }, { role: "user", content: "Q1" }, { role: "assistant", content: "A1" }],
    getContext: async () => ({ yearLevel: 12, goal: 95, p: 0.42, median: 94.6, subjects: ["Chemistry"], tasks: [{ course: "Chemistry", title: "Module 5 test", task_date: "2026-11-20", mark: 84, class_avg: 66 }] }),
    saveTurn: async t => { st.saved.push(t); },
    transcribe: async () => { st.transcribed++; if (failTranscribe) throw new Error("x"); return transcribeObj ? { text: "Find $K_c$ for ...", usage: { input: 2000, output: 300 } } : "Find $K_c$ for ..."; },
    streamClaude: async req => { st.requests.push(req); return (async function* () { for (const p of sse(reply, opts)) yield p; })(); },
  };
}
async function collect(r) { const out = []; for await (const e of r.events) out.push(e); return out; }
const text = evs => evs.filter(e => e.t === "d").map(e => e.v).join("");

(async () => {
  /* access and limits */
  let r = await T.handleTutor({ token: null, body: { subject: "mathematics-advanced", text: "hi" } }, fakeDeps());
  ok("signed out gets 401", r.status === 401);
  r = await T.handleTutor({ token: "good", body: { subject: "mathematics-advanced", text: "hi" } }, fakeDeps({ plan: "free" }));
  ok("free account gets 402", r.status === 402);
  r = await T.handleTutor({ token: "good", body: { subject: "underwater-basket-weaving", text: "hi" } }, fakeDeps());
  ok("subject outside the list refused", r.status === 400);
  r = await T.handleTutor({ token: "good", body: { subject: "mathematics-advanced", text: "   " } }, fakeDeps());
  ok("empty message refused", r.status === 400);
  r = await T.handleTutor({ token: "good", body: { subject: "mathematics-advanced", text: "hi" } }, fakeDeps({ used: T.LIMITS.monthlyUsd }));
  ok("monthly allowance enforced", r.status === 429 && /reset/.test(r.body.message));
  r = await T.handleTutor({ token: "good", body: { subject: "mathematics-advanced", text: "hi" } }, fakeDeps({ used: T.LIMITS.monthlyUsd - 0.01 }));
  ok("just under the allowance still answers", r.status === 200);
  r = await T.handleTutor({ token: "good", body: { subject: "mathematics-advanced", text: "hi" } }, fakeDeps({ day: T.LIMITS.dailyUsd }));
  ok("daily limit enforced", r.status === 429);
  r = await T.handleTutor({ token: "good", body: { subject: "mathematics-advanced", text: "hi", conversationId: 5 } }, fakeDeps());
  ok("someone else's chat (or a missing one) refused", r.status === 404);
  r = await T.handleTutor({ token: "good", body: { subject: "mathematics-advanced", text: "hi", conversationId: 5 } }, fakeDeps({ conv: { id: 5, subject: "chemistry" } }));
  ok("can't switch subject inside a chat", r.status === 400);

  /* a normal reply */
  let d = fakeDeps();
  r = await T.handleTutor({ token: "good", body: { subject: "chemistry", text: "How do I find Kc?" } }, d);
  let evs = await collect(r);
  ok("first event is meta with the new chat id and allowance used", evs[0].t === "meta" && evs[0].conversationId === 77 && evs[0].usedPct === 0);
  ok("reply streamed in full, thinking never sent", text(evs) === "Good start. What is $x$?" && !JSON.stringify(evs).includes("secret"));
  ok("turn saved with token usage", d.st.saved.length === 1 && d.st.saved[0].usage.output === 340 && d.st.saved[0].usage.cacheRead === 900);
  // 1200 input x $2 + 340 output x $10 + 900 cache reads x $0.20 per million
  ok("reply cost worked out and saved", Math.abs(d.st.saved[0].usd - (1200 * 2 + 340 * 10 + 900 * 0.2) / 1e6) < 1e-9);
  ok("end event carries the allowance used", typeof evs.slice(-1)[0].usedPct === "number");
  ok("new chat titled from the question", d.st.created[0].title === "How do I find Kc?");
  ok("no title model: end event keeps the first-words title", !("title" in evs.slice(-1)[0]));
  {
    const d2 = fakeDeps(); d2.st.titles = [];
    d2.nameChat = async (q, a) => ({ text: '"Finding Kc from an ICE table."\nextra', usage: { input: 300, output: 8 } });
    d2.setTitle = async (uid, id, t) => { d2.st.titles.push([uid, id, t]); };
    const e2 = await collect(await T.handleTutor({ token: "good", body: { subject: "chemistry", text: "How do I find Kc?" } }, d2));
    ok("new chat gets a topic title after the first reply", e2.slice(-1)[0].title === "Finding Kc from an ICE table" && d2.st.titles[0][2] === "Finding Kc from an ICE table" && d2.st.titles[0][1] === 77);
    ok("title cost added to the reply's cost", d2.st.saved[0].usd > (1200 * 2 + 340 * 10 + 900 * 0.2) / 1e6);
    const d3 = fakeDeps({ conv: { id: 5, subject: "chemistry", title: "Old" } }); let named = 0;
    d3.nameChat = async () => { named++; return { text: "X" }; }; d3.setTitle = async () => {};
    await collect(await T.handleTutor({ token: "good", body: { subject: "chemistry", text: "next", conversationId: 5 } }, d3));
    ok("existing chats aren't renamed", named === 0);
    const d4 = fakeDeps(); d4.nameChat = async () => { throw new Error("down"); }; d4.setTitle = async () => {};
    const e4 = await collect(await T.handleTutor({ token: "good", body: { subject: "chemistry", text: "hi" } }, d4));
    ok("a title failure doesn't break the reply", d4.st.saved.length === 1 && !("title" in e4.slice(-1)[0]));
    ok("titles: junk and overlong text rejected", T.cleanTitle("") === null && T.cleanTitle("x".repeat(80)) === null && T.cleanTitle("'Moles and mass.'") === "Moles and mass");
    const d5 = fakeDeps(); d5.st.titles = []; d5.nameChat = async () => ({ text: "x".repeat(90) }); d5.setTitle = async (u, i, t) => { d5.st.titles.push(t); };
    const e5 = await collect(await T.handleTutor({ token: "good", body: { subject: "chemistry", text: "Give me an HSC-style practice question in Chemistry on the topic most worth my time for my target marks." } }, d5));
    ok("practice chats get a clear title when the title model fails", e5.slice(-1)[0].title === "Chemistry practice" && d5.st.titles[0] === "Chemistry practice");
    ok("titles: 'Title:' prefix and markdown removed", T.cleanTitle("Title: **Ksp and precipitation**") === "Ksp and precipitation" && T.cleanTitle("\n\nBuffers") === "Buffers");
  }
  const req = d.st.requests[0];
  ok("uses adaptive thinking and streaming", req.thinking.type === "adaptive" && req.stream === true && !("temperature" in req));
  ok("rules cached, student context separate", req.system[0].cache_control && /Module 5 test/.test(req.system[1].text) && !/Module 5 test/.test(req.system[0].text));
  ok("history starts with the student and alternates", req.messages[0].role === "user" && req.messages.every((m, i) => i === 0 || m.role !== req.messages[i - 1].role));
  ok("chemistry rules name the subject", /Chemistry/.test(req.system[0].text));

  /* photos */
  d = fakeDeps();
  const png = "data:image/png;base64," + "A".repeat(400);
  r = await T.handleTutor({ token: "good", body: { subject: "chemistry", image: png } }, d);
  evs = await collect(r);
  const lastMsg = d.st.requests[0].messages.slice(-1)[0];
  ok("photo sent to Claude as an image block", lastMsg.content[0].type === "image" && lastMsg.content[0].source.media_type === "image/png");
  ok("photo transcribed and stored as text, not the image", d.st.saved[0].user.content.includes("[Photo transcription]") && !d.st.saved[0].user.content.includes("AAAA") && d.st.saved[0].user.hadImage);
  ok("photo-only chat gets a sensible title", d.st.created[0].title === "Photo question");
  d = fakeDeps({ transcribeObj: true });
  evs = await collect(await T.handleTutor({ token: "good", body: { subject: "chemistry", image: png } }, d));
  ok("photo transcription cost added to the turn", Math.abs(d.st.saved[0].usd - ((1200 * 2 + 340 * 10 + 900 * 0.2) / 1e6 + (2000 * 1 + 300 * 5) / 1e6)) < 1e-9);
  d = fakeDeps({ failTranscribe: true });
  evs = await collect(await T.handleTutor({ token: "good", body: { subject: "mathematics-advanced", image: png } }, d));
  ok("a failed transcription doesn't stop the reply", text(evs).length > 0 && /could not be transcribed/.test(d.st.saved[0].user.content));
  r = await T.handleTutor({ token: "good", body: { subject: "mathematics-advanced", image: "data:image/svg+xml;base64,PHN2Zz4=" } }, fakeDeps());
  ok("non-photo file types refused", r.status === 400);
  r = await T.handleTutor({ token: "good", body: { subject: "mathematics-advanced", image: "data:image/png;base64," + "A".repeat(T.LIMITS.imageChars + 4) } }, fakeDeps());
  ok("oversized photo refused", r.status === 400);

  /* safety marker */
  d = fakeDeps({ reply: ["[[CON", "CERN]]\n", "I'm really glad you told me. ", "Kids Helpline is 1800 55 1800."], opts: { cut: 3 } });
  evs = await collect(await T.handleTutor({ token: "good", body: { subject: "mathematics-advanced", text: "..." } }, d));
  ok("concern marker never reaches the student, even split across chunks", !text(evs).includes("[[") && text(evs).startsWith("I'm really glad"));
  ok("concern flagged when saved", d.st.saved[0].flagged === true && evs.slice(-1)[0].flagged === true);
  d = fakeDeps({ reply: ["[[ is how you start a list in some languages"] });
  evs = await collect(await T.handleTutor({ token: "good", body: { subject: "mathematics-advanced", text: "..." } }, d));
  ok("text that only looks like the marker is left alone", text(evs).startsWith("[[ is how") && d.st.saved[0].flagged === false);
  d = fakeDeps({ reply: ["Hi"] });
  evs = await collect(await T.handleTutor({ token: "good", body: { subject: "mathematics-advanced", text: "..." } }, d));
  ok("a reply shorter than the marker still arrives", text(evs) === "Hi");

  /* failures */
  d = fakeDeps({ reply: [], opts: { error: true } });
  evs = await collect(await T.handleTutor({ token: "good", body: { subject: "mathematics-advanced", text: "..." } }, d));
  ok("an API error before any text: friendly error, nothing saved or counted", evs.some(e => e.t === "error") && d.st.saved.length === 0);
  d = fakeDeps({ reply: ["Step 1: "], opts: { error: true } });
  evs = await collect(await T.handleTutor({ token: "good", body: { subject: "mathematics-advanced", text: "..." } }, d));
  ok("an error mid-reply keeps what arrived", /cut off/.test(evs.find(e => e.t === "error").message) && d.st.saved[0].assistant.content === "Step 1:");
  d = fakeDeps({ reply: [] });
  d.streamClaude = async () => { throw new Error('Claude API 400: {"error":{"message":"You have reached your specified API usage limits."}}'); };
  evs = await collect(await T.handleTutor({ token: "good", body: { subject: "mathematics-advanced", text: "..." } }, d));
  ok("spend-limit refusal emails Marcus and shows a friendly error", d.st.billing === 1 && evs.some(e => e.t === "error"));
  d = fakeDeps({ reply: [] });
  d.streamClaude = async () => { throw new Error("Claude API 529: overloaded"); };
  evs = await collect(await T.handleTutor({ token: "good", body: { subject: "mathematics-advanced", text: "..." } }, d));
  ok("an ordinary outage doesn't send a billing alert", !d.st.billing);
  ok("allowance maths: half used is 50%", T.pctOf(T.LIMITS.monthlyUsd / 2) === 50 && T.pctOf(T.LIMITS.monthlyUsd * 3) === 100);

  /* rules text */
  const rules = T.rules("mathematics-advanced");
  ok("rules: says it's an AI", /You are an AI/.test(rules));
  ok("rules: hints before answers", /Hints before answers/.test(rules));
  ok("rules: won't do work submitted for marks", /All My Own Work/.test(rules));
  ok("rules: Kids Helpline and 000 for a student at risk", /1800 55 1800/.test(rules) && /000/.test(rules));
  ok("rules: no personal details kept", /personal details/.test(rules));
  /* subjects */
  require("../netlify/functions/_lib/data.js");
  const planner = new Set(require("../netlify/functions/_lib/engine.js").courses.map(c => c.name));
  const TS = require("../public/js/tutor-subjects.js");
  ok("25 subjects, unique ids", T.LIST.length === 25 && new Set(T.LIST.map(x => x.id)).size === 25);
  ok("every subject is a real HSC course from the planner data", T.LIST.every(x => [...planner].some(n => TS.fromCourse(n) === x.id)));
  ok("every subject's rules name it and include its kind's rules", T.LIST.every(x => T.rules(x.id).includes(x.label) && T.rules(x.id).includes(T.KIND[x.kind].slice(0, 40))));
  ok("essay subjects: feedback on drafts, no ghost-writing", /never write a full response/.test(T.rules("english-advanced")) && /never write a full response/.test(T.rules("legal-studies")));
  ok("major-work subjects: never make any part of it", /major work/.test(T.rules("visual-arts")) && /never design, write, compose, make or document/.test(T.rules("society-and-culture")));
  ok("changing figures: says to check the latest", /RBA, ABS/.test(T.rules("economics")));
  ok("planner names map to tutor subjects", TS.fromCourse("PDH&PE") === "pdhpe" && TS.fromCourse("Mathematics Extension 2") === "mathematics-extension-2" && TS.fromCourse("Dance") === null);
  /* live subjects and course notes */
  // Pretend Biology hasn't passed testing yet (every subject is open now).
  const bio = TS.byId.biology, wasLive = bio.live, wasStatus = bio.status;
  bio.live = false; bio.status = "soon";
  r = await T.handleTutor({ token: "good", body: { subject: "biology", text: "hi" } }, fakeDeps());
  ok("a subject that hasn't passed testing is refused", r.status === 400 && /opens once/.test(r.body.message));
  process.env.TUTOR_ALL_SUBJECTS = "true";
  r = await T.handleTutor({ token: "good", body: { subject: "biology", text: "hi" } }, fakeDeps());
  ok("TUTOR_ALL_SUBJECTS opens every subject for testing", r.status === 200);
  delete process.env.TUTOR_ALL_SUBJECTS;
  bio.live = wasLive; bio.status = wasStatus;
  const liveIds = T.LIST.filter(x => x.live).map(x => x.id);
  ok("every live subject has course notes", liveIds.length >= 6 && liveIds.every(id => T.PACKS[id] && T.PACKS[id].length > 1500));
  ok("course notes go in the cached block", T.system("chemistry", null)[0].text.includes("Module 5 Equilibrium") && T.system("chemistry", null)[0].cache_control);
  ok("today's Sydney date goes in the uncached block", T.system("chemistry", null, new Date("2026-12-20T10:00:00Z"))[1].text.includes("Sunday 20 December 2026") && !T.system("chemistry", null)[0].text.includes("Today is"));
  ok("cached block is long enough to cache (over 1,024 tokens)", liveIds.every(id => T.system(id, null)[0].text.length / 4 > 1100));
  ok("economics notes separate the 2027 Year 12 and Year 11 syllabuses", /2009/.test(T.PACKS.economics) && /2025/.test(T.PACKS.economics));
  ok("maths notes are for the 2024 syllabus", ["mathematics-standard-2", "mathematics-advanced", "mathematics-extension-1", "mathematics-extension-2"].every(id => /\(2024\)/.test(T.PACKS[id])));
  ok("rules: the tutor is the ATAR Actuary and uses the student's targets", /You are the ATAR Actuary/.test(T.rules("chemistry")) && /what each topic is worth to their ATAR/.test(T.rules("chemistry")));

  /* practice results */
  d = fakeDeps({ reply: ["**2 out of 3.** Good substitution.\n\n[", "[RESULT {\"topic\":\"Integration by", " substitution\",\"marks\":2,\"outOf\":3}]", "]"], opts: { cut: 5 } });
  evs = await collect(await T.handleTutor({ token: "good", body: { subject: "mathematics-extension-1", text: "Check my answer" } }, d));
  ok("result marker never reaches the student", !text(evs).includes("[[") && !text(evs).includes("RESULT") && text(evs).startsWith("**2 out of 3.**"));
  ok("result captured, saved with the subject, and sent to the page", d.st.saved[0].results.length === 1 && d.st.saved[0].results[0].marks === 2 && d.st.saved[0].subject === "mathematics-extension-1" && evs.slice(-1)[0].results[0].topic === "Integration by substitution");
  ok("saved reply has no trailing marker or whitespace", !/\s$/.test(d.st.saved[0].assistant.content));
  d = fakeDeps({ reply: ["Marked. [[RESULT {\"topic\":\"X\",\"marks\":5,\"outOf\":3}]]"] });
  evs = await collect(await T.handleTutor({ token: "good", body: { subject: "chemistry", text: "..." } }, d));
  ok("impossible marks (5 out of 3) are dropped", d.st.saved[0].results.length === 0 && !text(evs).includes("RESULT"));
  d = fakeDeps({ reply: ["Use [[x]] brackets [like this] and a[i]."] });
  evs = await collect(await T.handleTutor({ token: "good", body: { subject: "chemistry", text: "..." } }, d));
  ok("ordinary brackets pass through untouched", text(evs) === "Use [[x]] brackets [like this] and a[i].");
  const ctxText = T.contextText({ goal: 95, targets: { eligible: true, now: [{ course: "Chemistry", hsc: 84, outOf: 100 }], levels: [{ reachable: true, rows: [{ hsc: 89 }] }] }, top: ["Chemistry"], practice: [{ topic: "Kc", marks: 3, outOf: 7 }] });
  ok("context gives the tutor target marks, priorities and weak topics", /Chemistry: about 84 now, needs 89/.test(ctxText) && /count most right now: Chemistry/.test(ctxText) && /Kc 3\/7/.test(ctxText));

  /* Claude declines (stop_reason "refusal") */
  d = fakeDeps({ reply: [], opts: { refusal: true } });
  evs = await collect(await T.handleTutor({ token: "good", body: { subject: "chemistry", text: "..." } }, d));
  ok("refusal with no text: fixed reply with help lines", text(evs) === T.REFUSAL_REPLY && /1800 55 1800/.test(text(evs)));
  ok("refusal: nothing saved, so the message isn't counted", d.st.saved.length === 0 && evs.some(e => e.t === "end" && e.refused));
  d = fakeDeps({ reply: ["Part of an answer"], opts: { refusal: true } });
  evs = await collect(await T.handleTutor({ token: "good", body: { subject: "chemistry", text: "..." } }, d));
  ok("refusal after some text: fixed reply added after it, nothing saved", text(evs).startsWith("Part of an answer") && text(evs).endsWith(T.REFUSAL_REPLY) && d.st.saved.length === 0);
  d = fakeDeps();
  evs = await collect(await T.handleTutor({ token: "good", body: { subject: "chemistry", text: "..." } }, d));
  ok("normal reply: no refusal text, turn saved", !text(evs).includes(T.REFUSAL_REPLY) && d.st.saved.length === 1);

  const focusText = T.contextText({ goal: 95, top: ["Chemistry"], focus: { hours: 10, rows: [{ course: "Economics", hours: 6, why: "Most ATAR gained per hour right now." }, { course: "Physics", hours: 4, why: "Still worth hours." }] } });
  ok("context uses the planner's hour split when saved, so priorities match the screen", /Economics 6 h \(Most ATAR gained per hour right now\)/.test(focusText) && /10 hours in total/.test(focusText) && !/count most right now: Chemistry/.test(focusText));
  ok("no context: says so", /No ATAR Actuary results/.test(T.contextText(null)));

  console.log(fails ? `\n${fails} check(s) failed` : "\nAll checks passed");
  process.exit(fails ? 1 : 0);
})();
