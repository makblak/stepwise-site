// Turns tutor replies (Markdown with LaTeX maths) into safe HTML.
// Everything is escaped first; only the formatting below is turned back into tags.
window.StepwiseRender = (function () {
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  function math(tex, display) {
    if (!window.katex) return `<code>${esc(tex)}</code>`;
    try {
      return window.katex.renderToString(tex, { displayMode: display, throwOnError: false, strict: "ignore", trust: false, output: "htmlAndMathml" });
    } catch (e) { return `<code>${esc(tex)}</code>`; }
  }

  function inline(s) {
    return s
      .replace(/\*\*(?!\s)([^*\n]+?)(?<!\s)\*\*/g, "<strong>$1</strong>")
      .replace(/(^|[\s(])\*(?!\s)([^*\n]+?)(?<!\s)\*(?=[\s).,!?:;]|$)/g, "$1<em>$2</em>");
  }

  function render(src) {
    const store = [];
    const keep = html => `\u0000${store.push(html) - 1}\u0000`;
    let s = String(src || "").replace(/\r\n?/g, "\n");
    // Code and maths come out first so nothing inside them is treated as formatting.
    // Blocks go on their own line (adding line breaks only where there isn't one already).
    const own = (html, off, all, len) => (off > 0 && all[off - 1] !== "\n" ? "\n" : "") + keep(html) + (all[off + len] !== undefined && all[off + len] !== "\n" ? "\n" : "");
    s = s.replace(/```[^\n]*\n?([\s\S]*?)(?:```|$)/g, (m, c, off, all) => own(`<pre><code>${esc(c.replace(/\n$/, ""))}</code></pre>`, off, all, m.length));
    s = s.replace(/`([^`\n]+)`/g, (_, c) => keep(`<code>${esc(c)}</code>`));
    s = s.replace(/\$\$([\s\S]+?)\$\$/g, (m, t, off, all) => own(`<div class="math-d">${math(t.trim(), true)}</div>`, off, all, m.length));
    s = s.replace(/\\\[([\s\S]+?)\\\]/g, (m, t, off, all) => own(`<div class="math-d">${math(t.trim(), true)}</div>`, off, all, m.length));
    s = s.replace(/\\\((.+?)\\\)/g, (_, t) => keep(math(t, false)));
    // Inline maths: $...$ with no space just inside the dollars, so "$20 and $30" stays as money.
    s = s.replace(/(^|[^\\$])\$(?!\s)([^$\n]+?)(?<!\s)\$(?!\d)/g, (_, pre, t) => pre + keep(math(t, false)));
    s = esc(s);

    const out = [];
    let para = [], list = null;
    const flushPara = () => { if (para.length) { out.push(`<div class="p">${inline(para.join("<br>"))}</div>`); para = []; } };
    const flushList = () => { if (list) { out.push(`<${list.tag}${list.tag === "ol" && list.start > 1 ? ` start="${list.start}"` : ""}>${list.items.map(i => `<li>${inline(i)}</li>`).join("")}</${list.tag}>`); list = null; } };
    for (const raw of s.split("\n")) {
      const line = raw.trimEnd();
      const block = /^\u0000\d+\u0000$/.test(line.trim()) && /<(pre|div)/.test(store[Number(line.trim().slice(1, -1))] || "");
      const ul = /^\s*[-*•]\s+(.*)$/.exec(line), ol = /^\s*\d+[.)]\s+(.*)$/.exec(line), h = /^#{1,4}\s+(.*)$/.exec(line);
      if (!line.trim()) { flushPara(); flushList(); continue; }
      // A displayed equation or code block straight after a list item belongs to that item,
      // so numbering carries on after it.
      if (block && list && !para.length) { list.items[list.items.length - 1] += line.trim(); continue; }
      if (block) { flushPara(); flushList(); out.push(line.trim()); continue; }
      if (h) { flushPara(); flushList(); out.push(`<div class="h">${inline(h[1])}</div>`); continue; }
      if (ul || ol) {
        flushPara();
        const tag = ul ? "ul" : "ol";
        if (!list || list.tag !== tag) { flushList(); list = { tag, items: [], start: ol ? parseInt(line, 10) || 1 : 1 }; }
        list.items.push((ul || ol)[1]);
        continue;
      }
      if (list && /^\s{2,}\S/.test(raw)) { list.items[list.items.length - 1] += "<br>" + line.trim(); continue; }
      flushList();
      para.push(line);
    }
    flushPara(); flushList();
    return out.join("").replace(/\u0000(\d+)\u0000/g, (_, i) => store[Number(i)]);
  }

  return { render, esc };
})();
if (typeof module !== "undefined" && module.exports) module.exports = window.StepwiseRender;
