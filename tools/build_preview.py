"""Builds a self-contained copy of the site for the Claude preview (build/preview/).
The deployed site is public/ plus netlify/functions/, unchanged by this script.
In the preview, accounts, payments and the database are simulated in the browser."""
import pathlib, re, shutil, subprocess

root = pathlib.Path(__file__).resolve().parent.parent
pub, lib, out = root / "public", root / "netlify/functions/_lib", root / "build/preview"
if out.exists():
    shutil.rmtree(out)
out.mkdir(parents=True)
subprocess.run(["node", str(root / "tools/build_example.js")], check=True, cwd=root)

css = (pub / "styles.css").read_text()
example = (pub / "example.json").read_text()
script = lambda code: f"<script>\n{code}\n</script>"
fake_backend = "\n".join([
    script((lib / "data.js").read_text()),
    script((lib / "engine.js").read_text()),
    script((lib / "pro.js").read_text()),
    script((lib / "goals.js").read_text()),
    script((root / "tools/preview-api.js").read_text()),
    script("window.STEPWISE_EXAMPLE = " + example.strip() + ";"),
])
example_only = script("window.STEPWISE_EXAMPLE = window.STEPWISE_EXAMPLE || " + example.strip() + ";")

def inline_local(html):
    html = html.replace('<link rel="stylesheet" href="styles.css">', f"<style>\n{css}\n</style>")
    html = re.sub(r'<script src="https://cdn\.jsdelivr\.net/npm/@supabase[^"]*"></script>\n?', "", html)
    html = html.replace('<script src="js/config.js"></script>\n', "")
    html = html.replace('<script src="js/api.js"></script>', fake_backend)
    html = html.replace('<script src="js/home.js"></script>', example_only + '\n<script src="js/home.js"></script>')
    html = re.sub(r'<script src="(js/[\w-]+\.js)"></script>', lambda m: script((pub / m.group(1)).read_text()), html)
    return html.replace("</head>", "<script>window.STEPWISE_PREVIEW = true;</script>\n</head>", 1)

# Main page (index.html): the artifact supplies doctype, head and body, so publish only what's inside.
index = inline_local((pub / "index.html").read_text())
head = re.search(r"<head>(.*)</head>", index, re.S).group(1)
head = re.sub(r'<meta (charset|name="viewport")[^>]*>\n?', "", head)
body = re.search(r"<body>(.*)</body>", index, re.S).group(1)
(out / "index.html").write_text(head.strip() + "\n" + body.strip() + "\n")

# Other pages are served as full documents next to it.
for name in ["atar-actuary.html", "tutor.html", "privacy.html", "terms.html"]:
    (out / name).write_text(inline_local((pub / name).read_text()))
shutil.copytree(pub / "img", out / "img")
shutil.copytree(pub / "vendor", out / "vendor")
print("preview built in", out.relative_to(root))
