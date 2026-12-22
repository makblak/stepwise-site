// Mathematics Extension 2 (2024 syllabus).
import { FULL, has, all, any, not, frac } from "./_helpers.mjs";
// Angle n·π/d with the i on either side of π: π/6, iπ/6, πi/6, \frac{i\pi}{6}, 5iπ/6, i5π/6, \frac{5\pi i}{6}.
// With no numerator, a digit just before (as in 5π/6 or 5iπ/6) does not count, so 5π/6 alone never passes the π/6 check.
const PI = String.raw`(?:\\pi|π)`;
const ang = (n, d) => new RegExp(String.raw`(?<!\d\s*i?\s*)${n}\s*i?\s*${PI}\s*i?\s*\/\s*${d}(?!\d)|\\frac\{\s*i?\s*${n}\s*i?\s*${PI}\s*i?\s*\}\{\s*${d}\s*\}`);
const negAng = (n, d) => new RegExp(String.raw`-\s*i?\s*(?:${ang(n, d).source})`);
export default [
  { id: "me2-complex-roots", text: "Find all solutions of $z^3 = 8i$ in the form $re^{i\\theta}$ with $-\\pi < \\theta \\le \\pi$." + FULL, answer: "2e^{iπ/6}, 2e^{i5π/6}, 2e^{−iπ/2}",
    check: all(has(ang("", 6)), has(ang("5", 6)), has(negAng("", 2))) },
  { id: "me2-arctan-complete-square", text: "Find $\\int \\frac{dx}{x^2 + 4x + 13}$." + FULL, answer: "(1/3) tan⁻¹((x+2)/3) + C",
    check: all(has(/\\?tan\^\{?\s*-\s*1\s*\}?|\\arctan|tan⁻¹/), any(has(frac("x\\s*\\+\\s*2", 3)), has(/\(\s*x\s*\+\s*2\s*\)\s*\/\s*3(?!\d)/)), has(frac(1, 3))) },
  { id: "me2-by-parts", text: "Find $\\int x e^x\\,dx$." + FULL, answer: "e^x(x − 1) + C", check: any(has(/e\^\{?x\}?\s*\(\s*x\s*-\s*1\s*\)/), has(/\(\s*x\s*-\s*1\s*\)\s*e\^\{?x\}?/), has(/x\s*e\^\{?x\}?\s*-\s*e\^\{?x\}?/)) },
  { id: "me2-by-parts-definite", text: "Evaluate $\\int_0^1 x e^{2x}\\,dx$." + FULL, answer: "(e² + 1)/4", check: any(has(/\\frac\{\s*(?:e(?:\^\{?2\}?|²)\s*\+\s*1|1\s*\+\s*e(?:\^\{?2\}?|²))\s*\}\{\s*4\s*\}/), has(/\(\s*(?:e(?:\^\{?2\}?|²)\s*\+\s*1|1\s*\+\s*e(?:\^\{?2\}?|²))\s*\)\s*\/\s*4(?!\d)/),
      has(/(?:\\frac\{1\}\{4\}|\b1\/4)\s*(?:\\left)?\(\s*(?:e(?:\^\{?2\}?|²)\s*\+\s*1|1\s*\+\s*e(?:\^\{?2\}?|²))\s*(?:\\right)?\)/), has(/\\frac\{e(?:\^\{?2\}?|²)\}\{4\}\s*\+\s*\\frac\{1\}\{4\}/)) },
  { id: "me2-partial-fractions", text: "Find $\\int \\frac{dx}{(x - 1)(x + 2)}$." + FULL, answer: "(1/3) ln|(x − 1)/(x + 2)| + C",
    check: all(has(frac(1, 3)), has(/\\ln|\bln\b/), has(/x\s*-\s*1/), has(/x\s*\+\s*2/)) },
  { id: "me2-de-moivre", text: "Use the modulus-argument form to evaluate $(1 + i)^8$." + FULL, answer: "16", check: has(/=\s*16\b/) },
  { id: "me2-complex-sqrt", text: "Find the square roots of $-5 + 12i$." + FULL, answer: "±(2 + 3i)", check: has(/2\s*\+\s*3i/) },
  { id: "me2-shm-features", text: "A particle moves with displacement $x = 3\\cos(2t) + 4$. Show it moves in simple harmonic motion and find the centre, amplitude and period." + FULL,
    answer: "ẍ = −4(x − 4); centre 4, amplitude 3, period π", check: all(has(/centre[^.]*\b4\b|x\s*=\s*4/i), has(/amplitude[^.]*\b3\b/i), has(/period[^.]*\\pi|period[^.]*π/i)) },
  { id: "me2-shm-speed", text: "A particle moves in simple harmonic motion with $\\ddot{x} = -4x$ and amplitude 5 m. Find its maximum speed and its speed when $x = 3$." + FULL,
    answer: "max 10 m/s; 8 m/s at x = 3", check: all(has(/\b10\b/), has(/\b8\b/)) },
  { id: "me2-resisted", text: "A particle moving horizontally has acceleration $\\ddot{x} = -0.1v$ and initial speed 20 m/s. Find its velocity as a function of time, and the total distance it travels." + FULL,
    answer: "v = 20e^{−0.1t}; 200 m", check: all(has(/20\s*e\^\{\s*-\s*0\.1\s*t\s*\}|20\s*e\^\{\s*-\s*t\s*\/\s*10\s*\}|20\s*e\^\{-\\frac\{t\}\{10\}\}/), has(/\b200\b/)) },
  { id: "me2-contradiction", text: "Prove that $\\sqrt{3}$ is irrational." + FULL,
    grade: "PASS if it is a correct proof by contradiction: assumes √3 = p/q in lowest terms, shows 3 divides p (with justification, for example that if 3 divides p² then 3 divides p), then shows 3 divides q, contradicting lowest terms, and concludes. FAIL if a key step is unjustified or wrong." },
  { id: "me2-am-gm", text: "Prove that $a + \\frac{1}{a} \\ge 2$ for all $a > 0$." + FULL,
    grade: "PASS if the proof is valid (for example starting from (a − 1)² ≥ 0, or (√a − 1/√a)² ≥ 0, and dividing by a > 0 with the sign justified) and reaches the result. FAIL if it assumes the result or divides without noting a > 0." },
  { id: "me2-lines", text: "Determine whether the lines $\\mathbf{r} = (1, 2, 3) + \\lambda(1, 0, 1)$ and $\\mathbf{r} = (2, 2, 4) + \\mu(0, 1, 0)$ intersect, and if so find the point of intersection." + FULL,
    answer: "Yes, at (2, 2, 4) (λ = 1, μ = 0)",
    // The point alone restates the question's (2, 2, 4), so it passes only with λ = 1 and μ = 0 shown, or with no "do not intersect" conclusion.
    check: all(has(/\(\s*2\s*,\s*2\s*,\s*4\s*\)|\\begin\{pmatrix\}\s*2\s*\\\\\s*2\s*\\\\\s*4/),
      any(all(has(/(?:\\lambda|λ)\s*=\s*1(?![\d.])/), has(/(?:\\mu|μ)\s*=\s*0(?![\d.])/)),
        not(has(/\b(?:do|does|will)\s*(?:not|n't)\s+(?:intersect|meet)|\bno\s+(?:point\s+of\s+)?intersection|\bnever\s+(?:intersect|meet)|\bare\s+skew\b/i)))) },
  { id: "me2-reduction", text: "Let $I_n = \\int_0^1 x^n e^x\\,dx$. Show that $I_n = e - nI_{n-1}$ and hence find $I_2$." + FULL, answer: "I_2 = e − 2", check: has(/I_2\s*=\s*e\s*-\s*2\b|=\s*e\s*-\s*2\b/) },
];
