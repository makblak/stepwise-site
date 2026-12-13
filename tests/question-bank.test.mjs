// Checks the question-bank answer checks: each accepts a correctly written answer and rejects a wrong one.
import { BANKS } from "../tools/question-bank/index.mjs";
const GOOD = {
  "ma-product-rule": "$$\\frac{dy}{dx} = xe^{3x}(2 + 3x)$$", "ma-definite-sub": "$$= \\frac{1}{3}$$",
  "ma-trig-equation": "$x = \\frac{\\pi}{3}$ or $x = \\frac{2\\pi}{3}$", "ma-tangent-log": "$y = 2x - 1$",
  "ma-stationary": "Maximum turning point at $(1, 5)$ and minimum at $(3, 1)$.", "ma-area-between": "Area $= \\frac{4}{3}$ square units",
  "ma-limiting-sum": "$S_\\infty = \\frac{12}{1 - \\frac{1}{2}} = 24$", "ma-arithmetic-sum": "$S_{20} = 820$", "ma-loan": "$M = \\$608.44$",
  "ma-normal-rule": "About 2.5\\% scored more than 86.", "ma-conditional": "$P(A \\mid B) = 0.5$, so $A$ and $B$ are independent.",
  "ma-crv": "$E(X) = \\frac{3}{4}$ and $\\mathrm{Var}(X) = \\frac{3}{80}$", "ma-drv": "$E(X) = 1.1$, $\\mathrm{Var}(X) = 0.49$",
  "ma-motion": "At rest when $t = 1$ and $t = 3$. $a = -6 \\text{ m/s}^2$", "ma-exp-equation": "$x \\approx 1.36$", "ma-transformation": "The image is $(4, 9)$.",
  "ma-trapezoidal": "$\\approx \\frac{7}{6} \\approx 1.17$",
  "me1-inequality": "$x \\le -4$ or $x > 3$", "me1-binomial": "The coefficient is $1792$.", "me1-arctan-integral": "$\\frac{1}{2}\\tan^{-1}\\frac{x}{2} + C$",
  "me1-inverse-derivative": "$\\frac{dy}{dx} = \\frac{2}{\\sqrt{1 - 4x^2}}$", "me1-roots": "$= 16 - 2 = 14$", "me1-factor-theorem": "$a = -6$",
  "me1-auxiliary": "$2\\sin\\left(x + \\frac{\\pi}{6}\\right)$ so $x = 0, \\frac{2\\pi}{3}, 2\\pi$", "me1-projection": "$\\mathbf{a}\\cdot\\mathbf{b} = -5$, projection $= -\\mathbf{i} + 2\\mathbf{j}$",
  "me1-projectile": "Time of flight $t = 2$ s, range $20\\sqrt{3} \\approx 34.6$ m", "me1-volume": "$V = 8\\pi$ units³", "me1-separable": "$y = 3e^{x^2}$",
  "me1-related-rates": "$\\frac{dV}{dt} = 200\\pi$ cm³/s", "me1-binomial-dist": "$P(X=2) \\approx 0.233$, mean $3$, variance $2.1$", "me1-arrangements": "$\\frac{7!}{2!} = 2520$",
  "me1-cooling": "$k \\approx 0.0560$ and $t \\approx 22$ minutes",
  "me2-complex-roots": "$z = 2e^{i\\frac{\\pi}{6}}, 2e^{i\\frac{5\\pi}{6}}, 2e^{-i\\frac{\\pi}{2}}$", "me2-arctan-complete-square": "$\\frac{1}{3}\\tan^{-1}\\left(\\frac{x+2}{3}\\right) + C$",
  "me2-by-parts": "$= e^x(x - 1) + C$", "me2-by-parts-definite": "$= \\frac{e^2 + 1}{4}$", "me2-partial-fractions": "$\\frac{1}{3}\\ln\\left|\\frac{x - 1}{x + 2}\\right| + C$",
  "me2-de-moivre": "$(1+i)^8 = 16$", "me2-complex-sqrt": "$\\pm(2 + 3i)$", "me2-shm-features": "Centre $x = 4$, amplitude 3, period $\\pi$",
  "me2-shm-speed": "Maximum speed 10 m/s; at $x = 3$, speed 8 m/s", "me2-resisted": "$v = 20e^{-0.1t}$, total distance 200 m",
  "me2-lines": "They meet at $(2, 2, 4)$.", "me2-reduction": "$I_2 = e - 2$",
  "ms2-annuity": "FV $= \\$19\\,668.05$", "ms2-simple-interest": "$I = \\$600$", "ms2-compound": "$A = \\$9759.12$", "ms2-straight-line": "Value $= \\$10\\,000$",
  "ms2-declining": "$S = \\$18\\,423.75$", "ms2-percent-error": "Absolute error $= 0.1$ cm, percentage error $= 0.4\\%$", "ms2-sine-rule": "$b \\approx 17.0$ cm",
  "ms2-cosine-rule": "$c = 7$ cm", "ms2-zscore": "$z = 1.5$, so she is 1.5 standard deviations above the mean.", "ms2-break-even": "Break-even at 80 items.",
  "ms2-mst": "Edges AC, CD, AB, DE. Total weight 16.", "ms2-critical-path": "Critical path A–B–D, 12 days. Float of C is 2 days.", "ms2-max-flow": "Maximum flow $= 9$", "ms2-probability": "$\\frac{5}{14}$",
  "c-ph-strong-base": "pH $= 12.70$", "c-kc": "$K_c = 0.058$", "c-titration": "$c = 0.08560$ mol/L", "c-weak-acid": "pH $= 2.87$",
  "c-haber-temp": "The equilibrium shifts to the left and $K_c$ decreases.", "c-ksp": "$s = 1.3 \\times 10^{-5}$ mol/L", "c-iupac": "2-methylbutan-1-ol",
  "c-ester": "Propyl ethanoate, using concentrated sulfuric acid and heating under reflux.", "c-calorimetry": "$\\Delta H = -1.16 \\times 10^3$ kJ/mol",
  "c-pressure": "Equilibrium shifts left, toward the side with fewer moles of gas.", "c-dilution": "$c_2 = 0.100$ mol/L", "c-mixed-ph": "pH $= 1.95$",
  "c-nmr": "Three signals: CH₃ triplet, CH₂ quartet and OH singlet.", "c-gas-volume": "$V = 2.48$ L", "c-precipitate": "$Ag^+(aq) + Cl^-(aq) \\rightarrow AgCl(s)$",
  "e-real-gdp": "Real growth is about 1.8%.", "e-ped": "PED $= -0.5$, so demand is inelastic.", "e-tot": "ToT index $= 88$", "e-cash-rate": "Higher rates reduce consumption and investment.",
  "e-multiplier": "Multiplier $= 5$, so income rises by \\$10 billion.", "e-unemployment": "Unemployment rate $= 4.0\\%$", "e-participation": "Participation rate $= 67\\%$",
  "e-cpi": "Inflation $= 3.5\\%$", "e-exchange": "A\\$2000",
  "p-horizontal-launch": "$t \\approx 3.03$ s and the range is $60.6$ m.", "p-max-height": "$h \\approx 34.4$ m", "p-centripetal": "$F = 5400$ N, provided by friction between the tyres and the road.",
  "p-orbital": "$v \\approx 7.56 \\times 10^3$ m/s", "p-qvb": "$F = 1.6 \\times 10^{-13}$ N", "p-motor-effect": "$F = 0.24$ N", "p-transformer": "$V_s = 12$ V, so it is a step-down transformer.",
  "p-photoelectric": "$K_{max} \\approx 1.84$ eV", "p-time-dilation": "$t = 5.0$ s", "p-de-broglie": "$\\lambda = 3.64 \\times 10^{-10}$ m", "p-half-life": "Mass remaining $= 5$ g", "p-wien": "$T \\approx 5.8 \\times 10^3$ K", "p-balmer": "$\\lambda \\approx 656$ nm",
  "bi-monohybrid": "Genotype ratio 1:2:1 and phenotype ratio 3:1.", "bi-x-linked": "Each son has a 50\\% chance; 0\\% of daughters are colour blind.", "bi-codominance": "1:2:1 red : roan : white", "bi-allele-frequency": "$p = 0.6$", "bi-incidence": "50 per 100 000",
  "bs-current-ratio": "Current ratio $= 1.5:1$, which shows acceptable liquidity.", "bs-gearing": "Debt to equity $= 0.8$", "bs-gp-ratio": "GP ratio $= 40\\%$", "bs-roe": "ROE $= 12\\%$", "bs-break-even": "Break-even $= 500$ units",
  "g-gradient": "Gradient $= 1:20$ or $0.05$", "g-scale": "Real distance $= 1$ km", "g-density": "$2500$ people per km²", "g-percent-change": "Percentage change $= 25\\%$",
};
const BAD = { "ma-loan": "$608.40$", "me1-inequality": "$x \\le -4$ or $x \\ge 3$", "c-mixed-ph": "pH = 1.65", "ms2-probability": "$\\frac{25}{64}$", "e-cpi": "3.4%", "me2-complex-sqrt": "$\\pm(3 + 2i)$", "p-qvb": "$1.6 \\times 10^{-19}$ C", "p-balmer": "486 nm", "bi-allele-frequency": "0.4", "g-density": "250 per km²" };
let pass = 0, fail = 0;
const ok = (c, m) => { c ? pass++ : (fail++, console.log("FAIL " + m)); };
for (const [subject, qs] of Object.entries(BANKS)) {
  ok(qs.length >= 14, `${subject} has at least 14 questions`);
  for (const q of qs) {
    ok(!!(q.check || q.grade), `${q.id} has a check or a grading criterion`);
    if (q.check) { ok(q.id in GOOD, `${q.id} has a sample answer in this test`); if (GOOD[q.id]) ok(q.check(GOOD[q.id]), `${q.id} accepts: ${GOOD[q.id]}`); }
    if (BAD[q.id]) ok(!q.check(BAD[q.id]), `${q.id} rejects: ${BAD[q.id]}`);
  }
}
console.log(`question bank: ${pass} PASS, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
