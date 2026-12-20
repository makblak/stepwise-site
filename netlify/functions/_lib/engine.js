/*
 * ATAR Actuary engine (v0.1, beta).
 * Runs entirely in the browser. Stores nothing.
 *
 * Pipeline per subject:
 *   inputs (rank, cohort size, cohort strength, raw mark)
 *     -> estimated position in the state course candidature (z-score + uncertainty)
 *     -> simulated percentile -> scaled mark per unit (UAC Table A3 percentiles)
 * Then per simulated outcome:
 *   draw one scaling year (2022 to 2026, recent years weighted more), and use that
 *   year's course percentiles AND that year's aggregate-to-ATAR mapping, so each
 *   outcome is internally consistent;
 *   best 2 units of English + best 8 remaining units -> aggregate /500 -> ATAR.
 *
 * Every hour-cost and alignment figure below is an assumption and is labelled as
 * such in the interface.
 */
(function (root) {
  const D = root.STEPWISE_DATA;

  /* ---------- maths helpers ---------- */
  function normCdf(z) {
    // Abramowitz-Stegun 7.1.26 via erf
    const t = 1 / (1 + 0.3275911 * Math.abs(z) / Math.SQRT2);
    const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(z * z) / 2);
    return z >= 0 ? 0.5 * (1 + y) : 0.5 * (1 - y);
  }
  function normInv(p) {
    // Acklam's rational approximation
    if (p <= 0) return -Infinity;
    if (p >= 1) return Infinity;
    const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
    const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
    const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
    const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
    const pl = 0.02425;
    let q, r;
    if (p < pl) {
      q = Math.sqrt(-2 * Math.log(p));
      return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
    }
    if (p > 1 - pl) {
      q = Math.sqrt(-2 * Math.log(1 - p));
      return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
    }
    q = p - 0.5; r = q * q;
    return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  }
  function rng(seed) {
    // mulberry32: same seed gives the same draws, so scenarios compare fairly
    let s = seed >>> 0;
    return function () {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function gauss(u) {
    let a = u(), b = u();
    if (a < 1e-12) a = 1e-12;
    return Math.sqrt(-2 * Math.log(a)) * Math.cos(2 * Math.PI * b);
  }
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  function interp(xs, ys, x) {
    if (x <= xs[0]) return ys[0];
    for (let i = 1; i < xs.length; i++) {
      if (x <= xs[i]) {
        const span = xs[i] - xs[i - 1];
        return span === 0 ? ys[i] : ys[i - 1] + (ys[i] - ys[i - 1]) * (x - xs[i - 1]) / span;
      }
    }
    return ys[ys.length - 1];
  }

  /* ---------- course curves ---------- */
  const PCT = [0, 25, 50, 75, 90, 99, 100];
  const LATEST = D.dataYear;
  // Percentile rows for a course in a given year. A course missing from that year
  // borrows the nearest year that has it (later year on a tie).
  function rows(course, year) {
    if (!year || year === LATEST) return { hsc: course.hsc, sca: course.sca, year: LATEST };
    const own = D.history && D.history[year] && D.history[year][course.name];
    if (own) return { hsc: own[0], sca: own[1], year };
    let best = { hsc: course.hsc, sca: course.sca, year: LATEST }, gap = Math.abs(LATEST - year);
    for (const y of Object.keys(D.history || {}).map(Number)) {
      const r = D.history[y][course.name];
      const g = Math.abs(y - year);
      if (r && (g < gap || (g === gap && y > best.year))) { best = { hsc: r[0], sca: r[1], year: y }; gap = g; }
    }
    return best;
  }
  function curve(course, year) {
    const y = year || LATEST;
    course._curves = course._curves || {};
    if (course._curves[y]) return course._curves[y];
    const r = rows(course, y);
    const [h25, h50] = r.hsc, [s25, s50] = r.sca;
    // Below the 25th percentile UAC gives no points; extend the lower quartile gap.
    const hMin = clamp(h25 - 2.2 * (h50 - h25), 0, h25);
    const sMin = clamp(s25 - 2.2 * (s50 - s25), 0, s25);
    course._curves[y] = { hsc: [hMin, ...r.hsc], sca: [sMin, ...r.sca], from: r.year };
    return course._curves[y];
  }
  // Years of real data behind a course (for the method note on each subject).
  const yearsFor = course => [LATEST].concat(Object.keys(D.history || {}).map(Number).filter(y => D.history[y][course.name])).sort();
  // HSC mark per unit -> percentile (0 to 100). Flat stretches return their midpoint.
  function hscToPct(course, mark, year) {
    const h = curve(course, year).hsc;
    if (mark <= h[0]) return 0;
    if (mark >= h[h.length - 1]) return 100;
    let lo = null, hi = null;
    for (let i = 1; i < h.length; i++) {
      if (mark >= h[i - 1] && mark <= h[i]) {
        const p = h[i] === h[i - 1] ? (PCT[i - 1] + PCT[i]) / 2 : PCT[i - 1] + (PCT[i] - PCT[i - 1]) * (mark - h[i - 1]) / (h[i] - h[i - 1]);
        if (lo === null) lo = p;
        hi = p;
      }
    }
    return (lo + hi) / 2;
  }
  const pctToHsc = (course, p, year) => interp(PCT, curve(course, year).hsc, p);
  const pctToSca = (course, p, year) => interp(PCT, curve(course, year).sca, p);

  /* ---------- aggregate -> ATAR ---------- */
  function aggToAtar(agg, year) {
    const pts = D.aggToAtar[year];
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
    if (agg >= xs[xs.length - 1]) {
      // Above 450, run to 99.95 at 500 (UAC gives no points here).
      return clamp(interp([450, 500], [ys[ys.length - 1], 99.95], agg), 0, 99.95);
    }
    if (agg <= xs[0]) {
      const slope = (ys[1] - ys[0]) / (xs[1] - xs[0]);
      return clamp(ys[0] - slope * (xs[0] - agg), 0, 99.95);
    }
    return interp(xs, ys, agg);
  }
  const truncAtar = a => Math.floor(a * 20 + 1e-9) / 20; // ATARs move in steps of 0.05

  /* ---------- best 10 units ---------- */
  // items: [{ units, perUnit, english, key }]
  function aggregate(items) {
    const eng = [], other = [];
    for (const it of items) {
      for (let u = 0; u < it.units; u++) (it.english ? eng : other).push({ v: it.perUnit, key: it.key });
    }
    if (eng.length < 2) return { eligible: false, agg: 0, counted: {} };
    eng.sort((a, b) => b.v - a.v);
    const pool = other.concat(eng.slice(2));
    pool.sort((a, b) => b.v - a.v);
    const chosen = eng.slice(0, 2).concat(pool.slice(0, 8));
    const counted = {};
    let agg = 0;
    for (const c of chosen) { agg += c.v; counted[c.key] = (counted[c.key] || 0) + 1; }
    const totalUnits = eng.length + other.length;
    return { eligible: totalUnits >= 10, agg, counted };
  }

  /* ---------- position estimate for one subject ---------- */
  const STRENGTH = { strong: 0.72, above: 0.6, average: 0.5, below: 0.38, unsure: 0.5 };
  // "Not sure" places the cohort at the state average but widens the estimate (assumption).
  const UNSURE_SD = 0.25;
  const WITHIN_SPREAD = 0.85; // a school cohort's spread, in state z units (assumption)
  const CLASS_SD = 12;        // spread of a typical school task, in marks out of 100 (assumption)
  // Generic raw-to-aligned bump for school task marks (assumption, not NESA data).
  const alignRaw = raw => clamp(raw + 0.3 * (100 - raw) * (raw >= 40 ? 1 : raw / 40), 0, 100);

  function position(course, s, yearLevel) {
    const est = [];
    if (s.rank && s.cohort && s.rank >= 1 && s.cohort >= s.rank) {
      const zIn = normInv(clamp(1 - (s.rank - 0.5) / s.cohort, 0.005, 0.995));
      const mu = normInv(STRENGTH[s.strength] || 0.5) + WITHIN_SPREAD * zIn;
      const sd0 = s.cohort < 10 ? 0.5 : 0.35;
      const sd = s.strength === "unsure" ? Math.hypot(sd0, UNSURE_SD) : sd0;
      est.push({ mu, sd });
    }
    const hasRaw = typeof s.raw === "number" && !isNaN(s.raw);
    if (hasRaw && typeof s.avg === "number" && !isNaN(s.avg)) {
      // Mark against the task average says where you sit in your class, which the
      // cohort strength then places in the state. Stronger evidence than the mark alone.
      const zIn = clamp((s.raw - s.avg) / CLASS_SD, -2.5, 2.5);
      est.push({ mu: normInv(STRENGTH[s.strength] || 0.5) + WITHIN_SPREAD * zIn, sd: s.strength === "unsure" ? Math.hypot(0.45, UNSURE_SD) : 0.45 });
    } else if (hasRaw) {
      const p = clamp(hscToPct(course, alignRaw(clamp(s.raw, 0, 100)) / 2) / 100, 0.005, 0.995);
      est.push({ mu: normInv(p), sd: 0.6 });
    }
    if (!est.length) est.push({ mu: 0, sd: 0.9 });
    let w = 0, m = 0;
    for (const e of est) { const wi = 1 / (e.sd * e.sd); w += wi; m += wi * e.mu; }
    let mu = m / w, sd = Math.sqrt(1 / w);
    const timeLeft = yearLevel === 11 ? 0.35 : 0.15; // more change possible earlier
    sd = Math.sqrt(sd * sd + timeLeft * timeLeft);
    return { mu: clamp(mu, -2.6, 2.6), sd };
  }

  /* ---------- simulation ---------- */
  const years = Object.keys(D.yearWeights).map(Number).sort((a, b) => b - a);
  function pickYear(u) {
    let acc = 0;
    for (const y of years) { acc += D.yearWeights[y]; if (u <= acc) return y; }
    return years[0];
  }

  function prepare(input) {
    const byName = Object.fromEntries(D.courses.map(c => [c.name, c]));
    for (const [old, now] of Object.entries(D.aliases || {})) if (byName[now]) byName[old] = byName[now];
    const hasMx2 = input.subjects.some(s => byName[s.course] && byName[s.course].mx2);
    return input.subjects
      .filter(s => byName[s.course])
      .map((s, i) => {
        const course = byName[s.course];
        const units = course.mx1 && hasMx2 ? 2 : course.units;
        return { key: i, s, course, units, english: !!course.english, pos: position(course, s, input.yearLevel) };
      });
  }

  function simulate(subjects, goal, opts) {
    const N = (opts && opts.n) || 6000;
    const shift = (opts && opts.shift) || {};
    const u = rng((opts && opts.seed) || 20261106);
    const detail = !!(opts && opts.detail);
    const atars = new Float64Array(N);
    const countedShare = {};
    const marks = detail ? Object.fromEntries(subjects.map(s => [s.key, { hsc: new Float32Array(N), sca: new Float32Array(N) }])) : null;
    const yearOf = detail ? new Int16Array(N) : null;
    let hits = 0, eligible = true;
    for (let k = 0; k < N; k++) {
      const g = gauss(u), year = pickYear(u());
      const items = subjects.map(sub => {
        const z = sub.pos.mu + (shift[sub.key] || 0) + sub.pos.sd * (0.55 * g + 0.835 * gauss(u));
        const p = clamp(normCdf(z), 0.001, 0.999) * 100;
        const perUnit = clamp(pctToSca(sub.course, p, year) + 0.6 * gauss(u), 0, 50);
        if (detail) { marks[sub.key].hsc[k] = pctToHsc(sub.course, p, year); marks[sub.key].sca[k] = perUnit; }
        return { units: sub.units, perUnit, english: sub.english, key: sub.key };
      });
      const res = aggregate(items);
      eligible = eligible && res.eligible;
      for (const sub of subjects) countedShare[sub.key] = (countedShare[sub.key] || 0) + (res.counted[sub.key] || 0) / sub.units;
      const a = truncAtar(aggToAtar(res.agg, year));
      atars[k] = a;
      if (detail) yearOf[k] = year;
      if (a >= goal) hits++;
    }
    const sorted = Array.from(atars).sort((a, b) => a - b);
    const q = f => sorted[Math.min(N - 1, Math.floor(f * N))];
    for (const key in countedShare) countedShare[key] /= N;
    const out = { p: hits / N, median: q(0.5), lo: q(0.1), hi: q(0.9), countedShare, eligible };
    if (opts && opts.sorted) out.sorted = sorted;
    if (detail) {
      const quant = (arr, f) => { const s = Array.from(arr).sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(f * s.length))]; };
      out.marks = {};
      for (const sub of subjects) {
        const m = marks[sub.key];
        let b6 = 0;
        for (let k = 0; k < N; k++) if (m.hsc[k] >= 45) b6++;
        out.marks[sub.key] = {
          hsc: [quant(m.hsc, 0.1), quant(m.hsc, 0.5), quant(m.hsc, 0.9)],
          sca: [quant(m.sca, 0.1), quant(m.sca, 0.5), quant(m.sca, 0.9)],
          top: b6 / N,
        };
      }
      // Middle ATAR under each year's scaling, to show how much the year matters.
      out.byYear = years.map(y => {
        const xs = [];
        for (let k = 0; k < N; k++) if (yearOf[k] === y) xs.push(atars[k]);
        return xs.length ? { year: y, median: quant(xs, 0.5), share: xs.length / N } : null;
      }).filter(Boolean).sort((a, b) => a.year - b.year);
    }
    if (opts && opts.hist) {
      // Share of simulated outcomes in each ATAR bin, for the distribution chart.
      const lo = Math.max(30, Math.floor(Math.min(q(0.01), goal) - 1));
      const hi = Math.min(100, Math.ceil(Math.max(q(0.99), goal) + 1));
      const width = hi - lo > 24 ? 1 : 0.5;
      const bins = [];
      for (let x = lo; x < hi - 1e-9; x += width) bins.push({ from: +x.toFixed(2), to: +(x + width).toFixed(2), share: 0 });
      for (const a of sorted) {
        const i = Math.min(bins.length - 1, Math.max(0, Math.floor((a - lo) / width)));
        bins[i].share += 1 / N;
      }
      out.hist = { width, bins };
    }
    return out;
  }

  /* ---------- pricing a change ---------- */
  const STEP = 0.25; // one "step" = a quarter of a state standard deviation (assumption)
  // Default hours for one step: dearer near the top of a course (assumption).
  const stepHours = pct => Math.round(8 / Math.sqrt(Math.max(0.03, 1 - pct)));

  function describeStep(sub) {
    const p0 = normCdf(sub.pos.mu) * 100, p1 = normCdf(sub.pos.mu + STEP) * 100;
    const marks = Math.max(1, Math.round((pctToHsc(sub.course, p1) - pctToHsc(sub.course, p0)) * 2));
    let places = null;
    if (sub.s.rank && sub.s.cohort) {
      const zIn = normInv(clamp(1 - (sub.s.rank - 0.5) / sub.s.cohort, 0.005, 0.995));
      places = Math.max(1, Math.round(sub.s.cohort * (normCdf(zIn + STEP / WITHIN_SPREAD) - normCdf(zIn))));
    }
    return { marks, places, hours: stepHours(p0 / 100) };
  }

  function plan(input) {
    const subjects = prepare(input);
    const goal = Number(input.goal) || 90;
    const base = simulate(subjects, goal, { hist: true, detail: true });
    const options = subjects.map(sub => {
      const r = simulate(subjects, goal, { shift: { [sub.key]: STEP } });
      const step = describeStep(sub);
      return {
        key: sub.key, course: sub.course.name, next: sub.s.next || null,
        dP: r.p - base.p, dMedian: r.median - base.median, step,
        counts: base.countedShare[sub.key],
      };
    });
    const useP = base.p > 0.02 && base.p < 0.98;
    options.forEach(o => { o.value = (useP ? o.dP : o.dMedian / 100) / o.step.hours; });
    options.sort((a, b) => b.value - a.value);
    const top = options.filter(o => o.counts > 0.15).slice(0, 3);
    const combinedShift = Object.fromEntries(top.map(o => [o.key, STEP]));
    const combined = top.length ? simulate(subjects, goal, { shift: combinedShift }) : base;
    const notCounting = options.filter(o => o.counts < 0.5).map(o => ({ course: o.course, counts: o.counts }));
    const breakdown = subjects.map(sub => breakdownFor(sub, base, input.yearLevel));
    const insights = summarise(goal, base, breakdown, top);
    const byYear = base.byYear;
    delete base.marks; delete base.byYear;
    return { goal, base, top, combined, notCounting, breakdown, insights, byYear, all: options, assumptions: { STEP, CLASS_SD } };
  }

  /* ---------- explaining the result ---------- */
  // Marks shown the way students see them: out of 100 for 2-unit courses, out of 50 for 1-unit.
  function breakdownFor(sub, base, yearLevel) {
    const m = base.marks[sub.key];
    const scale = sub.course.units === 1 ? 1 : 2;
    const r = a => a.map(v => Math.round(v * scale));
    const basis = [];
    if (sub.s.rank && sub.s.cohort) basis.push("rank");
    if (typeof sub.s.raw === "number") basis.push(typeof sub.s.avg === "number" ? "mark vs average" : "mark");
    return {
      key: sub.key, course: sub.course.name, outOf: 50 * scale,
      hsc: r(m.hsc), scaled: r(m.sca),
      // Scaled minus HSC at the middle: positive means the course scales you up.
      lift: Math.round((m.sca[1] - m.hsc[1]) * scale),
      top: m.top, // chance of a Band 6 (or E4): HSC mark of 90+ (45+ out of 50)
      statePct: Math.round(normCdf(sub.pos.mu) * 100),
      // How this course scales at your level compared with the average course,
      // in scaled marks out of 100 (latest year's data).
      vsAvg: Math.round(2 * (pctToSca(sub.course, normCdf(sub.pos.mu) * 100) - avgSca(normCdf(sub.pos.mu) * 100))),
      counts: base.countedShare[sub.key],
      basis: basis.length ? basis : ["none"],
      years: yearsFor(sub.course),
    };
  }

  // Average scaled mark per unit across all courses at a given state percentile.
  function avgSca(p) {
    let t = 0;
    for (const c of D.courses) t += pctToSca(c, p);
    return t / D.courses.length;
  }
  const fmt = a => a.toFixed(2);
  function summarise(goal, base, rows, top) {
    const out = [];
    const pc = Math.round(base.p * 100);
    out.push(`On these inputs your ATAR most likely lands between ${fmt(base.lo)} and ${fmt(base.hi)}, with ${fmt(base.median)} in the middle. ` +
      (pc >= 95 ? `You reach ${goal} or higher in almost every simulated outcome.` :
       pc <= 3 ? `${goal} or higher came up in very few simulated outcomes, so it needs a large change, not a small one.` :
       `You reach ${goal} or higher in about ${pc} of every 100 simulated outcomes.`));

    const counted = rows.filter(r => r.counts >= 0.5);
    const of = r => `${r.scaled[1]} out of ${r.outOf}`;
    const per100 = r => r.scaled[1] * (r.outOf === 50 ? 2 : 1);
    if (counted.length >= 3) {
      const byMark = counted.slice().sort((x, y) => per100(y) - per100(x));
      const [a, b] = byMark, z = byMark[byMark.length - 1];
      out.push(`Your largest scaled marks are likely to come from ${a.course} (about ${of(a)}) and ${b.course} (about ${of(b)}). Your smallest counted one is ${z.course}, at about ${of(z)}.`);
    }
    const up = rows.filter(r => r.vsAvg >= 4).sort((x, y) => y.vsAvg - x.vsAvg)[0];
    const down = rows.filter(r => r.vsAvg <= -4).sort((x, y) => x.vsAvg - y.vsAvg)[0];
    if (up) out.push(`At your level, ${up.course} scales up: about ${up.vsAvg} scaled marks out of 100 more than the average course gives a student in the same position in the state. Each mark you gain there is worth more.`);
    if (down) out.push(`At your level, ${down.course} scales down: about ${-down.vsAvg} scaled marks out of 100 fewer than the average course. ${down.course.startsWith("English") ? "English always counts, so it still matters, but each mark there moves your ATAR a little less." : "Marks there still count, but each one moves your ATAR a little less."}`);
    const dropped = rows.filter(r => r.counts < 0.5);
    if (dropped.length) out.push(`${listNames(dropped.map(r => r.course))} ${dropped.length > 1 ? "count" : "counts"} towards your ATAR in under half the outcomes, because your best 10 units usually come from other courses.`);
    const blind = rows.filter(r => r.basis[0] === "none");
    if (blind.length) out.push(`${listNames(blind.map(r => r.course))} ${blind.length > 1 ? "have" : "has"} no rank or mark, so the planner assumed an average state result. Adding either will narrow your range.`);
    if (base.byYear && base.byYear.length > 1) {
      const ms = base.byYear.map(y => y.median);
      const lo = Math.min(...ms), hi = Math.max(...ms);
      if (hi - lo >= 0.5) out.push(`Scaling changes a little each year. Under each year's scaling from ${base.byYear[0].year} to ${base.byYear[base.byYear.length - 1].year}, your middle estimate moves between ${fmt(lo)} and ${fmt(hi)}.`);
      else out.push(`Your middle estimate barely changes across ${base.byYear[0].year} to ${base.byYear[base.byYear.length - 1].year} scaling, so the year matters less than your marks.`);
    }
    if (top && top[0]) out.push(`The best use of your next hours is ${top[0].course}, where one step up is worth more per hour than anywhere else.`);
    return out;
  }
  function listNames(xs) {
    return xs.length <= 1 ? (xs[0] || "") : xs.slice(0, -1).join(", ") + " and " + xs[xs.length - 1];
  }

  root.ATAR = {
    plan, simulate, prepare, aggregate, aggToAtar, truncAtar,
    hscToPct, pctToHsc, pctToSca, normCdf, normInv, curve, yearsFor, courses: D.courses,
    // Position assumptions, shared with the target-marks maths in goals.js.
    STRENGTH, WITHIN_SPREAD, CLASS_SD,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = root.ATAR;
})(typeof window !== "undefined" ? window : globalThis);

