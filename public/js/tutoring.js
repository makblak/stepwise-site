// Enquiry form: sent to Netlify Forms in the background.
(function () {
  const form = document.getElementById("enqForm"), status = document.getElementById("status");
  if (!form) return;
  form.addEventListener("submit", async e => {
    e.preventDefault();
    if (window.STEPWISE_PREVIEW) { status.className = "msg"; status.textContent = "Preview only. On the live site this emails you the enquiry."; return; }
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

