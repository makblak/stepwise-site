// Homepage: draws the example student's distribution in the ATAR Actuary panel.
(async function () {
  const svg = document.getElementById("miniDist");
  if (!svg || !window.StepwiseCharts) return;
  try {
    const ex = window.STEPWISE_EXAMPLE || (await fetch("example.json").then(r => r.json()));
    window.StepwiseCharts.dist(svg, ex.base.hist, ex.goal);
    document.getElementById("miniCap").textContent =
      `Example student: ${Math.round(ex.base.p * 100)}% chance of ${ex.goal.toFixed(2)} or more. Blue bars reach the goal.`;
  } catch (e) {
    svg.closest(".mini").hidden = true; // the panel still works as a plain link
  }
})();

