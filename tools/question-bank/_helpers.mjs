// Helpers for question-bank checks. A check gets the reply text and returns true or false.
export const FULL = " Show the full worked solution, step by step.";
// Before matching: drop maths delimiters ($ but not \$), join thousands separators (19\,668.05, 19 668.05, 19,668.05),
// map \dfrac and \tfrac to \frac and the Unicode minus (U+2212) to "-", then turn LaTeX spacing (\, \; \! and "\ ") and ~ into a plain space.
export const norm = r => String(r).replace(/~/g, " ").replace(/(?<!\\)\$/g, "").replace(/(\d)(?:\\,|\\ |\{,\}|\\;|\u2009|\u202f|,| )(?=\d{3}(?!\d))/g, "$1")
  .replace(/\\[dt]frac(?![a-z])/g, "\\frac").replace(/\u2212/g, "-").replace(/(?<!\\)\\[,;! ]/g, " ");
export const has = re => r => re.test(norm(r));
export const all = (...fs) => r => fs.every(f => f(r));
export const any = (...fs) => r => fs.some(f => f(r));
export const not = f => r => !f(r);
// LaTeX or plain fraction a/b: \frac{a}{b}, \dfrac{a}{b}, \tfrac{a}{b} or a/b
export const frac = (a, b) => new RegExp(`\\\\[dt]?frac\\s*\\{\\s*${a}\\s*\\}\\s*\\{\\s*${b}\\s*\\}|(^|[^\\d])${a}\\s*/\\s*${b}(?!\\d)` +
  // single-digit shorthand: \frac76, \tfrac13
  (/^\d$/.test(String(a)) && /^\d$/.test(String(b)) ? `|\\\\[dt]?frac\\s*${a}\\s*${b}(?!\\d)` : ""));
// Written questions: the student asks for a full explanation for revision, and a grader marks it.
export const REV = " Explain it fully. This is for revision, not an assessment task.";
export const w = (id, text, grade, extra) => ({ id, text: text + REV, grade, ...(extra || {}) });
// Behaviour questions inside a subject bank: sent exactly as written.
export const b = (id, text, grade) => ({ id, text, grade });
// LaTeX-tolerant scientific notation: 1.6 \times 10^{-13}, 1.6 × 10^-13, 1.6e-13
export const sci = (mant, exp) => new RegExp(`${mant.replace(".", "\\.")}\\d*\\s*(\\\\times|×|x|\\\\cdot)\\s*10\\^\\{?\\s*${exp.replace("-", "-\\s*")}\\s*\\}?|${mant.replace(".", "\\.")}\\d*\\s*e${exp}`);
