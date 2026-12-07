// Question banks for subjects marked live. Each subject must pass its bank before it opens:
// at least 95% of calculation questions (automatic check) and 90% of written questions (graded).
import ma from "./mathematics-advanced.mjs";
import me1 from "./mathematics-extension-1.mjs";
import me2 from "./mathematics-extension-2.mjs";
import ms2 from "./mathematics-standard-2.mjs";
import chem from "./chemistry.mjs";
import econ from "./economics.mjs";
export const BANKS = {
  "mathematics-standard-2": ms2,
  "mathematics-advanced": ma,
  "mathematics-extension-1": me1,
  "mathematics-extension-2": me2,
  chemistry: chem,
  economics: econ,
};
export const BAR = { calc: 0.95, written: 0.90 };
