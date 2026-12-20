// The tutor's Markdown and maths renderer: safe HTML only. Run: node tests/render.test.js
global.window = {};
window.katex = require("../public/vendor/katex/katex.min.js");
const { render } = require("../public/js/render.js");
let fails = 0;
const ok = (label, cond) => { if (!cond) fails++; console.log(`${cond ? "PASS" : "FAIL"}  ${label}`); };

ok("script tags escaped", !render("<script>alert(1)</script>").includes("<script"));
ok("attribute injection escaped", !/<img/.test(render('<img src=x onerror="alert(1)">')));
ok("links not turned into HTML", !render("[x](javascript:alert(1))").includes("<a"));
ok("inline maths drawn", render("Find $x^2$ now").includes('class="katex"'));
ok("display maths drawn as a block", render("$$\\frac{a}{b}$$").includes('class="math-d"'));
ok("\\( \\) and \\[ \\] maths drawn", render("\\(x\\) and \\[y\\]").split('class="katex"').length === 3);
ok("money left alone", !render("It costs $20 and $30 today").includes("katex"));
ok("maths with HTML-like text stays safe", !render("$a<b>c$").includes("<b>"));
ok("bad LaTeX doesn't throw", typeof render("$\\frac{$") === "string");
ok("bold and italic", render("**bold** and *it*").includes("<strong>bold</strong>") && render("**bold** and *it*").includes("<em>it</em>"));
ok("multiplication stars not italic", !render("2 * 3 * 4").includes("<em>"));
const steps = render("1. First $a$\n$$x=1$$\n2. Second\n3. Third");
ok("numbering continues across a displayed equation", (steps.match(/<ol/g) || []).length === 1 && (steps.match(/<li>/g) || []).length === 3);
ok("bullets", render("- one\n- two").includes("<ul><li>one</li><li>two</li></ul>"));
ok("code block kept literally", render("```\n<b>x</b> $y$\n```").includes("&lt;b&gt;x&lt;/b&gt; $y$"));
ok("paragraphs", (render("one\n\ntwo").match(/class="p"/g) || []).length === 2);
ok("headings", render("## Step 1").includes('class="h"'));
console.log(fails ? `\n${fails} check(s) failed` : "\nAll checks passed");
process.exit(fails ? 1 : 0);
