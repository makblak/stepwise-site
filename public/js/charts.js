// Two small SVG charts: the spread of simulated ATARs, and chance over time.
window.StepwiseCharts = (function () {
  const NS = "http://www.w3.org/2000/svg";
  const el = (tag, attrs, text) => {
    const n = document.createElementNS(NS, tag);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    if (text !== undefined) n.textContent = text;
    return n;
  };
  const niceStep = span => [0.5, 1, 2, 5, 10].find(s => span / s <= 8) || 10;

  function dist(svg, hist, goal) {
    svg.innerHTML = "";
    if (!hist || !hist.bins.length) return;
    const W = 720, H = 230, L = 4, R = 4, T = 30, B = 28;
    const bins = hist.bins, x0 = bins[0].from, x1 = bins[bins.length - 1].to;
    const max = Math.max(...bins.map(b => b.share)) || 1;
    const sx = v => L + ((v - x0) / (x1 - x0)) * (W - L - R);
    const sy = s => T + (1 - s / max) * (H - T - B);
    const gap = bins.length > 40 ? 1 : 2;
    bins.forEach(b => {
      const mid = (b.from + b.to) / 2;
      const x = sx(b.from) + gap / 2, w = Math.max(1, sx(b.to) - sx(b.from) - gap);
      const y = sy(b.share);
      svg.appendChild(el("rect", { x, y, width: w, height: Math.max(0, H - B - y), rx: 1.5, class: mid >= goal ? "on" : "off" }));
    });
    svg.appendChild(el("line", { x1: L, x2: W - R, y1: H - B + 0.5, y2: H - B + 0.5, class: "axis" }));
    const step = niceStep(x1 - x0);
    for (let v = Math.ceil(x0 / step) * step; v <= x1 + 1e-9; v += step) {
      const x = sx(v);
      if (x < 14 || x > W - 14) continue;
      svg.appendChild(el("text", { x, y: H - 8, "text-anchor": "middle" }, v % 1 ? v.toFixed(1) : String(v)));
    }
    if (goal >= x0 && goal <= x1) {
      const gx = sx(goal);
      svg.appendChild(el("line", { x1: gx, x2: gx, y1: T - 6, y2: H - B, class: "goal" }));
      const anchor = gx > W - 90 ? "end" : gx < 90 ? "start" : "middle";
      svg.appendChild(el("text", { x: gx, y: T - 12, "text-anchor": anchor, class: "lbl" }, `goal ${goal.toFixed(2)}`));
    }
  }

  function history(svg, rows) {
    svg.innerHTML = "";
    if (!rows.length) return;
    const W = 720, H = 220, L = 40, R = 60, T = 16, B = 30;
    const n = rows.length;
    const sx = i => (n === 1 ? (L + W - R) / 2 : L + (i / (n - 1)) * (W - L - R));
    const sy = p => T + (1 - p) * (H - T - B);
    [0, 0.25, 0.5, 0.75, 1].forEach(p => {
      svg.appendChild(el("line", { x1: L, x2: W - R, y1: sy(p), y2: sy(p), class: "axis" }));
      svg.appendChild(el("text", { x: L - 8, y: sy(p) + 4, "text-anchor": "end" }, Math.round(p * 100) + "%"));
    });
    const pts = rows.map((r, i) => `${sx(i)},${sy(Number(r.p))}`).join(" ");
    if (n > 1) svg.appendChild(el("polyline", { points: pts, class: "line" }));
    rows.forEach((r, i) => svg.appendChild(el("circle", { cx: sx(i), cy: sy(Number(r.p)), r: 4.5, class: "dot" })));
    const fmt = d => new Date(d).toLocaleDateString("en-AU", { day: "numeric", month: "short" });
    const labelEvery = Math.ceil(n / 6);
    rows.forEach((r, i) => {
      if (i % labelEvery === 0 || i === n - 1) svg.appendChild(el("text", { x: sx(i), y: H - 8, "text-anchor": "middle" }, fmt(r.created_at)));
    });
    const last = rows[n - 1];
    svg.appendChild(el("text", { x: sx(n - 1) + 10, y: sy(Number(last.p)) + 4, class: "lbl" }, Math.round(last.p * 100) + "%"));
  }

  return { dist, history };
})();

