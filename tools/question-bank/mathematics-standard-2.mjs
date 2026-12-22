// Mathematics Standard 2 (2024 syllabus).
import { FULL, has, all, any, not, frac } from "./_helpers.mjs";
export default [
  { id: "ms2-annuity", text: "Sam deposits \\$500 at the end of every month for 3 years into an account paying 6% p.a. interest, compounded monthly. The future value interest factor for an annuity at 0.5% per period for 36 periods is 39.3361. Find the future value to the nearest cent." + FULL, answer: "$19 668.05", check: has(/19[\s,]?668\.05/) },
  { id: "ms2-simple-interest", text: "Find the simple interest earned on \\$5000 invested at 4% p.a. for 3 years." + FULL, answer: "$600", check: has(/\b600\b/) },
  { id: "ms2-compound", text: "Find the value of \\$8000 invested for 4 years at 5% p.a. interest, compounded quarterly. Give your answer to the nearest cent." + FULL, answer: "$9759.12", check: has(/9[\s,]?759\.12/) },
  { id: "ms2-straight-line", text: "A machine bought for \\$30 000 depreciates by \\$4000 each year using the straight-line method. Find its value after 5 years." + FULL, answer: "$10 000", check: has(/10[\s,]?000\b/) },
  { id: "ms2-declining", text: "A car bought for \\$30 000 depreciates at 15% p.a. using the declining-balance method. Find its value after 3 years." + FULL, answer: "$18 423.75", check: has(/18[\s,]?423\.75/) },
  { id: "ms2-percent-error", text: "A length is measured as 25.0 cm to the nearest 0.2 cm. Find the absolute error and the percentage error." + FULL, answer: "absolute error 0.1 cm; 0.4%", check: all(has(/(?<![\d.])0\.1\s*(?:\\(?:text|mathrm)\{\s*)?cm/), has(/(?<![\d.])0\.4\s*(\\?%|per ?cent)/)) },
  { id: "ms2-sine-rule", text: "In triangle $ABC$, $A = 40^\\circ$, $B = 75^\\circ$ and $a = 11.3$ cm. Find $b$ to one decimal place." + FULL, answer: "b ≈ 17.0 cm (11.3 sin 75° / sin 40° = 16.98)", check: has(/16\.98|17\.0\b/) },
  { id: "ms2-cosine-rule", text: "Two sides of a triangle are 5 cm and 8 cm and the angle between them is 60°. Find the third side." + FULL, answer: "7 cm", check: has(/=\s*7(\.0)?\s*(\\,|\s)*(\\text\{)?\s*cm|\b7(\.0)?\s*cm|c\s*=\s*7\b/) },
  { id: "ms2-zscore", text: "A test has mean 70 and standard deviation 8. Mia scored 82. Find her z-score and explain what it means." + FULL, answer: "1.5 (1.5 standard deviations above the mean)", check: all(has(/1\.5\b/), has(/above/i)) },
  { id: "ms2-break-even", text: "A business has fixed costs of \\$2400. Each item costs \\$20 to make and sells for \\$50. How many items must be sold to break even?" + FULL, answer: "80", check: has(/\b80\b/) },
  { id: "ms2-mst", text: "A network has vertices A, B, C, D, E and weighted edges AB = 4, AC = 2, BC = 5, BD = 10, CD = 3, CE = 8, DE = 7. Find the minimum spanning tree and its total weight." + FULL,
    answer: "AC, CD, AB, DE; total 16", check: all(has(/\b16\b/), has(/DE|ED/)) },
  { id: "ms2-critical-path", text: "A project has activities A (3 days, no predecessor), B (5 days, after A), C (3 days, after A) and D (4 days, after B and C). Find the critical path, the minimum completion time, and the float of activity C." + FULL,
    answer: "A–B–D, 12 days, C has float 2 days", check: all(has(/\b12\b/), has(/A(?:\s*(?:[-–—→,]|\\to\b|\\rightarrow\b|\\longrightarrow\b))+\s*B(?:\s*(?:[-–—→,]|\\to\b|\\rightarrow\b|\\longrightarrow\b))+\s*D|ABD/), has(/float[^.]*\b2\b|\b2\s*days?\s*(of\s*)?float/i)) },
  { id: "ms2-max-flow", text: "A flow network has capacities S→A = 5, S→B = 4, A→T = 3, A→B = 2 and B→T = 6. Find the maximum flow from S to T." + FULL, answer: "9",
    // The 9 must be the stated maximum flow, not another 9 in the working (such as the capacity out of S).
    check: has(/max(?:imum)?[\s-]+flow\b[^.\n=\d]*?(?:=|\bis\b|:|\bof\b)[^.\n=\d]*(?<![\d.])9(?!\d|\.\d)|max(?:imum)?[\s-]+flow\b[^.\n=\d]*=(?:[\d\s+()]+=|[^.\n=\d]*\bcut\b[^.\n=\d]*=)+[^.\n=\d]*(?<![\d.])9(?!\d|\.\d)/i) },
  { id: "ms2-probability", text: "A bag has 5 red and 3 blue marbles. Two are drawn without replacement. Find the probability that both are red." + FULL, answer: "5/14", check: has(frac(5, 14)) },
];
