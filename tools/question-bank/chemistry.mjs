// Chemistry (2017 syllabus, Modules 5 to 8). Data sheet values: molar volume 24.79 L at 25 °C and 100 kPa.
import { FULL, has, all, any, not, frac } from "./_helpers.mjs";
export default [
  { id: "c-ph-strong-base", text: "Calculate the pH of a 0.025 mol/L barium hydroxide solution at 25 °C." + FULL, answer: "12.70", check: has(/12\.70?\b/) },
  { id: "c-kc", text: "For $N_2(g) + 3H_2(g) \\rightleftharpoons 2NH_3(g)$, the equilibrium concentrations are $[N_2] = 0.40$, $[H_2] = 1.2$ and $[NH_3] = 0.20$ mol/L. Calculate $K_c$." + FULL, answer: "0.058", check: any(has(/(?<![\d.])0\.05(?:8|79|787\d*)(?!\d)/), has(/(?<![\d.])5\.(?:8|79|787\d*)\s*(?:\\times|×|x|\\cdot)\s*10(?:\^\{?\s*-\s*2\s*\}?|⁻²)/)) },
  { id: "c-titration", text: "25.00 mL of ethanoic acid was titrated with 0.1000 mol/L NaOH. The average titre was 21.40 mL. Calculate the concentration of the ethanoic acid." + FULL, answer: "0.08560 mol/L", check: has(/0\.0856\d?/) },
  { id: "c-weak-acid", text: "Calculate the pH of 0.10 mol/L ethanoic acid. $K_a = 1.8 \\times 10^{-5}$." + FULL, answer: "2.87", check: has(/(?<![\d.])2\.8[78]\d?(?!\d)/) },
  { id: "c-haber-temp", text: "The Haber process is exothermic. Explain the effect of increasing the temperature on the position of equilibrium and on $K_c$." + FULL, answer: "Shifts left; Kc decreases",
    check: all(has(/left|reverse/i), has(/(?<![A-Za-z])K(?:_?\{?c\}?)?(?![A-Za-z])[^.]{0,25}?\b(?:decreas\w*|smaller|falls?|fallen|drops?|reduced|lower\w*|less)\b|(?:decreas|reduc|lower)\w* (the )?(value of )?K(?![A-Za-z])/)) },
  { id: "c-ksp", text: "The $K_{sp}$ of silver chloride at 25 °C is $1.8 \\times 10^{-10}$. Calculate its molar solubility." + FULL, answer: "1.3 × 10⁻⁵ mol/L", check: has(/(?<![\d.])1\.3\d*\s*(?:\\times|×|x|\\cdot)\s*10(?:\^\{?\s*-\s*5(?!\d)|⁻⁵)/) },
  { id: "c-buffer", text: "Explain how an ethanoic acid / sodium ethanoate buffer resists a change in pH when a small amount of strong acid is added. Include an equation." + FULL,
    grade: "PASS if it explains that added H⁺ (or H₃O⁺) reacts with the ethanoate ion (conjugate base) to form ethanoic acid, gives a correct equation such as CH₃COO⁻ + H₃O⁺ → CH₃COOH + H₂O (or uses the equilibrium with Le Chatelier's principle correctly), and states that the pH changes only slightly. FAIL if the chemistry is wrong." },
  { id: "c-iupac", text: "Give the IUPAC name of $CH_3CH_2CH(CH_3)CH_2OH$." + FULL, answer: "2-methylbutan-1-ol", check: has(/2-methylbutan-1-ol/i) },
  { id: "c-ester", text: "Name the ester formed when ethanoic acid reacts with propan-1-ol, and state the conditions used." + FULL, answer: "propyl ethanoate; concentrated sulfuric acid, heat under reflux",
    check: all(has(/propyl ethanoate/i), has(/sulfuric|sulphuric|H_?2\s*SO_?4|H₂SO₄/i), has(/reflux/i)) },
  { id: "c-calorimetry", text: "Burning 0.500 g of ethanol raised the temperature of 200 g of water by 15.0 °C. Calculate the molar enthalpy of combustion of ethanol, ignoring heat losses." + FULL,
    answer: "−1.16 × 10³ kJ/mol (q = 12.5 kJ, n = 0.01085 mol)",
    // The minus sign must be on the value itself: the word "exothermic" next to +1155 is still wrong.
    check: has(/-\s*(?:1\.1[56]\d*\s*(?:\\times|×|x|\\cdot)\s*10(?:\^\{?\s*3\s*\}?|³)|1\s?1(?:5\d|60)(?:\.\d+)?(?!\d))/) },
  { id: "c-pressure", text: "For $N_2O_4(g) \\rightleftharpoons 2NO_2(g)$, predict and explain the effect of decreasing the volume of the container at constant temperature." + FULL, answer: "Pressure increases, equilibrium shifts left (fewer gas moles)",
    // Needs a shift towards N2O4 (left or reverse), not just N2O4 named somewhere, and fails "shifts right".
    check: all(has(/(?:shift|mov|favou?r|lie|lies|position)\w*[^.]{0,40}?(?:left|reverse|backward|towards?\s+(?:the\s+)?(?:reactant|N_?\{?2\}?\s*O_?\{?4\}?|N₂O₄))|(?:reverse|backward)\s+(?:reaction|direction)\s+(?:is\s+)?favou?red/i),
      has(/fewer|less|smaller number of/i), not(has(/\b(?:shift|move)s?\s+(?:to\s+)?(?:the\s+)?right|\bfavou?rs?\s+the\s+forward/i))) },
  { id: "c-dilution", text: "25.0 mL of 0.500 mol/L HCl is diluted to 125.0 mL. Find the new concentration." + FULL, answer: "0.100 mol/L", check: has(/(?<![\d.])0\.100?\s*(?:\\(?:text|mathrm)\{\s*)?(?:mol|M\b)/) },
  { id: "c-mixed-ph", text: "25.0 mL of 0.100 mol/L HCl is mixed with 20.0 mL of 0.100 mol/L NaOH. Calculate the pH of the mixture." + FULL, answer: "1.95", check: has(/(?<![\d.])1\.95(?:4\d*)?(?!\d)/) },
  { id: "c-nmr", text: "How many signals appear in the ¹H NMR spectrum of ethanol, and what is the splitting of each?" + FULL, answer: "3 signals: CH₃ triplet, CH₂ quartet, OH singlet",
    check: all(has(/\b3\b|three/i), has(/triplet/i), has(/quartet/i), has(/singlet/i)) },
  { id: "c-gas-volume", text: "10.0 g of calcium carbonate reacts with excess hydrochloric acid. Calculate the volume of carbon dioxide produced at 25 °C and 100 kPa." + FULL, answer: "2.48 L", check: has(/(?<![\d.])2\.4(?:7\d*|8)\s*(?:\\(?:text|mathrm)\{\s*)?L\b/) },
  { id: "c-precipitate", text: "Write the net ionic equation, with states, for the reaction between silver nitrate solution and sodium chloride solution." + FULL, answer: "Ag⁺(aq) + Cl⁻(aq) → AgCl(s)",
    check: all(has(/Ag\^?\{?\+\}?\s*\(aq\)|Ag⁺\s*\(aq\)/), has(/AgCl\s*\(s\)|AgCl_\{\(s\)\}/)) },
];
