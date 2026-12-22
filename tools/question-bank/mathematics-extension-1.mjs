// Mathematics Extension 1 (2024 syllabus).
import { FULL, has, all, any, not, frac } from "./_helpers.mjs";
// Unit vector i or j written plain, bold, with an under-tilde, a tilde, an arrow or a hat.
const uv = c => String.raw`(?:\\(?:mathbf|boldsymbol|bm|vec|hat|tilde|utilde|underset\{\\sim\})\s*\{\s*${c}\s*\}|\\underset\{${c}\}\{\\sim\}|${c}(?![a-z]))`;
export default [
  { id: "me1-inequality", text: "Solve $\\frac{2x+1}{x-3} \\ge 1$." + FULL, answer: "x ≤ −4 or x > 3 (3 excluded)",
    check: all(any(all(has(/(\\le|\\leq|≤|<=)\s*-\s*4/), has(/x\s*>\s*3(?!\d)|3\s*<\s*x/)),
      all(has(/(?:\\left)?\(\s*-\s*(?:\\infty|∞)\s*,\s*-\s*4\s*(?:\\right)?\]/), has(/(?:\\left)?\(\s*3\s*,\s*(?:\\infty|∞)\s*(?:\\right)?\)/))),
      not(has(/x\s*(\\ge|\\geq|≥|>=)\s*3(?!\d)|\[\s*3\s*,\s*(?:\\infty|∞)/))) },
  { id: "me1-binomial", text: "Find the coefficient of $x^4$ in the expansion of $\\left(2x - \\frac{1}{x}\\right)^8$." + FULL, answer: "1792", check: has(/1\s?792/) },
  { id: "me1-arctan-integral", text: "Find $\\int \\frac{dx}{4 + x^2}$." + FULL, answer: "(1/2) tan⁻¹(x/2) + C",
    check: all(has(/\\tan\^\{-1\}|\\arctan|tan⁻¹/), has(frac("x", 2)), has(frac(1, 2))) },
  { id: "me1-inverse-derivative", text: "Differentiate $y = \\sin^{-1}(2x)$." + FULL, answer: "2 / √(1 − 4x²)",
    check: has(/\\frac\{2\}\{\\sqrt\{1\s*-\s*4x(?:\^\{?2\}?|²)\}\}|2\s*\/\s*(?:\\?sqrt|√)\s*\(?\{?1\s*-\s*4x(?:\^\{?2\}?|²)/) },
  { id: "me1-roots", text: "The roots of $x^3 - 4x^2 + x + 6 = 0$ are $\\alpha$, $\\beta$ and $\\gamma$. Find $\\alpha^2 + \\beta^2 + \\gamma^2$." + FULL,
    answer: "(α+β+γ)² − 2(αβ+βγ+γα) = 16 − 2 = 14", check: has(/=\s*14\b|\b14\b/) },
  { id: "me1-factor-theorem", text: "$P(x) = x^3 + ax + 4$ is divisible by $(x - 2)$. Find $a$." + FULL, answer: "a = −6", check: has(/a\s*=\s*-\s*6\b/) },
  { id: "me1-auxiliary", text: "Express $\\sqrt{3}\\sin x + \\cos x$ in the form $R\\sin(x + \\alpha)$, and hence solve $\\sqrt{3}\\sin x + \\cos x = 1$ for $0 \\le x \\le 2\\pi$." + FULL,
    answer: "2 sin(x + π/6); x = 0, 2π/3, 2π", check: all(has(/2\s*\\sin\s*\\left\(|2\s*\\?sin\s*\(x\s*\+\s*(?:\\frac\{\\pi\}\{6\}|\\pi\s*\/\s*6|π\s*\/\s*6)/), has(/\\frac\{2\\pi\}\{3\}|2\s*(?:\\pi|π)\s*\/\s*3/), has(/x\s*=\s*0\b|0\s*,/), has(/2\s*(?:\\pi|π)(?!\s*\/|\})/)) },
  { id: "me1-induction", text: "Prove by mathematical induction that $1 + 3 + 5 + \\cdots + (2n - 1) = n^2$ for all positive integers $n$." + FULL,
    grade: "PASS if the proof has a correct base case (n = 1), states the assumption for n = k, proves the n = k + 1 case using the assumption with correct algebra (k² + 2k + 1 = (k + 1)²), and ends with a conclusion. FAIL if any step is missing or wrong." },
  { id: "me1-projection", text: "Let $\\mathbf{a} = 3\\mathbf{i} + 4\\mathbf{j}$ and $\\mathbf{b} = \\mathbf{i} - 2\\mathbf{j}$. Find $\\mathbf{a}\\cdot\\mathbf{b}$ and the projection of $\\mathbf{a}$ onto $\\mathbf{b}$." + FULL,
    answer: "a·b = −5; projection = −i + 2j", check: all(has(/-\s*5\b/), any(has(new RegExp(String.raw`-\s*${uv("i")}\s*\+\s*2\s*${uv("j")}`)), has(/\(\s*-\s*1\s*,\s*2\s*\)|\\begin\{pmatrix\}\s*-1\s*\\\\\s*2/))) },
  { id: "me1-projectile", text: "A ball is projected from level ground with speed 20 m/s at an angle of 30° to the horizontal. Taking $g = 10$ m/s², use vectors to find the time of flight and the range." + FULL,
    answer: "2 s; 20√3 ≈ 34.6 m", check: all(has(/t\s*=\s*2\b|2\s*(\\,|\s)*(\\text\{)?\s*s(econds)?\b/), has(/20\s*\\sqrt\{3\}|34\.6/)) },
  { id: "me1-volume", text: "Find the volume of the solid formed when the region under $y = \\sqrt{x}$ from $x = 0$ to $x = 4$ is rotated about the $x$-axis." + FULL, answer: "8π cubic units", check: has(/8\s*\\pi|8π/) },
  { id: "me1-separable", text: "Solve $\\frac{dy}{dx} = 2xy$ given $y = 3$ when $x = 0$." + FULL, answer: "y = 3e^{x²}", check: has(/y\s*=\s*3\s*e\^\{\s*x(?:\^\{?\s*2\s*\}?|²)\s*\}/) },
  { id: "me1-related-rates", text: "The radius of a sphere increases at 2 cm/s. Find the rate at which its volume increases when the radius is 5 cm." + FULL, answer: "200π cm³/s", check: has(/200\s*\\pi|200π/) },
  { id: "me1-binomial-dist", text: "$X \\sim \\mathrm{Bin}(10, 0.3)$. Find $P(X = 2)$ correct to three decimal places, and the mean and variance of $X$." + FULL,
    answer: "0.233; mean 3, variance 2.1", check: all(has(/0\.233\b/), has(/\b3\b/), has(/2\.1\b/)) },
  { id: "me1-arrangements", text: "How many different arrangements are there of the letters of the word ALGEBRA?" + FULL, answer: "7!/2! = 2520", check: has(/2\s?520/) },
  { id: "me1-cooling", text: "A cup of tea cools according to $T = 20 + 70e^{-kt}$, where $T$ is in °C and $t$ in minutes. After 10 minutes it is 60 °C. Find $k$, and find how long it takes to cool to 40 °C, to the nearest minute." + FULL,
    answer: "k = ln(7/4)/10 ≈ 0.056; t ≈ 22 minutes", check: all(has(/0\.05[56]/), has(/\b22\b/)) },
];
