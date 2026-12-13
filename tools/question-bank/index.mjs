// Question banks for every subject. Each subject must pass its bank before it opens:
// at least 95% of calculation questions (automatic check) and 90% of written questions (graded).
import ma from "./mathematics-advanced.mjs";
import me1 from "./mathematics-extension-1.mjs";
import me2 from "./mathematics-extension-2.mjs";
import ms2 from "./mathematics-standard-2.mjs";
import chem from "./chemistry.mjs";
import econ from "./economics.mjs";
import es from "./english-standard.mjs";
import ea from "./english-advanced.mjs";
import bio from "./biology.mjs";
import phys from "./physics.mjs";
import bus from "./business-studies.mjs";
import legal from "./legal-studies.mjs";
import mod from "./modern-history.mjs";
import anc from "./ancient-history.mjs";
import geo from "./geography.mjs";
import sor1 from "./studies-of-religion-1.mjs";
import sor2 from "./studies-of-religion-2.mjs";
import sac from "./society-and-culture.mjs";
import hms from "./pdhpe.mjs";
import cafs from "./community-and-family-studies.mjs";
import food from "./food-technology.mjs";
import va from "./visual-arts.mjs";
import mus from "./music-1.mjs";
import itech from "./industrial-technology.mjs";
import dt from "./design-and-technology.mjs";
export const BANKS = {
  "mathematics-standard-2": ms2,
  "mathematics-advanced": ma,
  "mathematics-extension-1": me1,
  "mathematics-extension-2": me2,
  chemistry: chem,
  economics: econ,
  "english-standard": es,
  "english-advanced": ea,
  "biology": bio,
  "physics": phys,
  "business-studies": bus,
  "legal-studies": legal,
  "modern-history": mod,
  "ancient-history": anc,
  "geography": geo,
  "studies-of-religion-1": sor1,
  "studies-of-religion-2": sor2,
  "society-and-culture": sac,
  "pdhpe": hms,
  "community-and-family-studies": cafs,
  "food-technology": food,
  "visual-arts": va,
  "music-1": mus,
  "industrial-technology": itech,
  "design-and-technology": dt,
};
export const BAR = { calc: 0.95, written: 0.90 };
