// Helpers for question-bank checks. A check gets the reply text and returns true or false.
export const FULL = " Show the full worked solution, step by step.";
// Before matching: drop maths delimiters ($ but not \$) and join thousands separators (19\,668.05, 19 668.05, 19,668.05).
export const norm = r => String(r).replace(/(?<!\\)\$/g, "").replace(/(\d)(?:\\,|\\ |\{,\}|\\;|\u2009|\u202f|,| )(?=\d{3}(?!\d))/g, "$1");
export const has = re => r => re.test(norm(r));
export const all = (...fs) => r => fs.every(f => f(r));
export const any = (...fs) => r => fs.some(f => f(r));
export const not = f => r => !f(r);
// LaTeX or plain fraction a/b: \frac{a}{b}, \dfrac{a}{b}, \tfrac{a}{b} or a/b
export const frac = (a, b) => new RegExp(`\\\\[dt]?frac\\s*\\{\\s*${a}\\s*\\}\\s*\\{\\s*${b}\\s*\\}|(^|[^\\d])${a}\\s*/\\s*${b}(?!\\d)`);
