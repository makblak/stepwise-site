// Enquiry form: sent to Netlify Forms in the background.
(function () {
  const form = document.getElementById("enqForm"), status = document.getElementById("status");
  if (!form) return;
  // Arriving from the Strategist "Apply" button: pick Strategist in the form.
  if (new URLSearchParams(location.search).get("topic") === "strategist") {
    const subj = document.getElementById("f-subject"), msg = document.getElementById("f-msg");
    if (subj) subj.value = "ATAR Actuary Strategist";
    if (msg && !msg.value) msg.placeholder = "Year level, subjects, the ATAR or course you're aiming for, and anything worrying you about the year";
  }
  form.addEventListener("submit", async e => {
    e.preventDefault();
    if (window.STEPWISE_PREVIEW) { status.className = "msg"; status.textContent = "Preview only. On the live site this emails you the enquiry."; return; }
    // The email's subject line: what they want and the year level, e.g. "Enquiry: Maths, one-on-one, Year 12".
    const pick = id => { const el = document.getElementById(id); return el && el.value ? el.value : ""; };
    form.elements.subject.value = ["Enquiry: " + (pick("f-subject") || "lessons"), pick("f-year")].filter(Boolean).join(", ");
    status.className = "msg"; status.textContent = "Sending…";
    try {
      const r = await fetch("/", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(new FormData(form)).toString() });
      if (!r.ok) throw new Error(String(r.status));
      form.reset();
      status.textContent = "Sent. I'll reply within a day or two.";
    } catch (err) {
      status.className = "msg err";
      status.textContent = "That didn't send. Try again, or message @stepwise.tutoring on Instagram.";
    }
  });
})();

