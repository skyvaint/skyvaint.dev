"""Builds the dev pages: dev/_src/*.html -> dev/index.html, dev/utility/index.html, ...

    python build_dev.py            pages only
    python build_dev.py --notes    also saves the newest release notes from GitHub, which the
                                   pages show when GitHub can't be reached

Each file in dev/_src starts with a comment: title | desc | word (the word the page switch shows).
Edit those files, never the built ones, then raise V below so visitors get the new version.
"""
import html
import json
import os
import re
import sys
import urllib.request

V = 21  # same number as in index.html
ROOT = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(ROOT, "dev", "_src")
NAV = [("utility", "Utility"), ("updates", "Updates"), ("about", "About"), ("profiles", "Profiles"), ("links", "Links"), ("faq", "FAQ")]
SCRIPTS = ["fx", "ink-gl", "scene", "strokes", "mesh", "melt", "sound", "gate", "dev"]
VEIL = """<script>/* dark until ready when coming from the other place, otherwise the entrance (assets/gate.js) */
  (function (d, l) { function open() { var b = window.skyBeam = new Image(); b.src = "/assets/acts/beam-" + d.dataset.act + ".webp"; if (b.decode) b.decode().catch(function () {}); d.classList.add("is-opening"); setTimeout(function () { d.classList.remove("is-veiled", "is-opening"); }, 700); }
    try { var a = JSON.parse(sessionStorage.getItem("sky-arrive")), n = performance.getEntriesByType("navigation")[0]; sessionStorage.removeItem("sky-arrive");
    if (a && Date.now() - a.t < 15000) { d.classList.add("is-veiled"); d.dataset.act = a.act; open(); }
    } catch (e) {} })(document.documentElement, location);</script>"""
GUESS = """<script>/* performance mode, first decision: what this visitor picked, or what this device showed last time, or else a guess. assets/fx.js takes it from here */
  (function (page, n) { var s = "", memory = n.deviceMemory || 8, cores = n.hardwareConcurrency || 8; try { s = localStorage.getItem("sky:performance") || ""; } catch (e) {}
    var slow = s.indexOf("slow:") === 0 && Date.now() < +s.slice(5), saver = n.connection && n.connection.saveData, weak = memory <= 2 || cores <= 2 || saver || (memory <= 4 && (cores <= 4 || /Android/.test(n.userAgent)));
    if (s === "on" || slow || (s !== "off" && weak)) page.classList.add("perf", "static");
  })(document.documentElement, navigator);</script>"""

SHELL = """<!doctype html>
<html lang="en">
<head>
  <!-- Built by build_dev.py from dev/_src/{name}.html. Edit that file, not this one. -->
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{title}</title>
  <meta name="description" content="{desc}">
  <meta name="theme-color" content="#000000">
  {guess}
  <link rel="icon" type="image/png" href="/assets/brand/favicon.png">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="skyvaint">
  <meta property="og:title" content="{title}">
  <meta property="og:description" content="{desc}">
  <meta property="og:url" content="https://skyvaint.com{path}">
  <meta property="og:image" content="https://skyvaint.com/assets/brand/share.jpg">
  <meta name="twitter:card" content="summary_large_image">
  <link rel="canonical" href="https://skyvaint.com{path}">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@62..125,100..900&amp;family=Protest+Revolution&amp;family=Yuji+Boku&amp;display=swap" rel="stylesheet">
  <link rel="stylesheet" href="/assets/style.css?v={v}">
  <link rel="stylesheet" href="/assets/dev.css?v={v}">
  <script defer src="/portfolio.js?v={v}"></script>
{scripts}
  {veil}
  <noscript><link rel="stylesheet" href="/assets/noscript.css"><style>.orbit{{position:static!important;display:grid;gap:18px;padding:120px var(--gut)}}.orbit a{{position:static!important;visibility:visible!important}}</style></noscript>
</head>
<body class="dev">
  <a class="skip" href="#main">Skip to content</a>
  <canvas id="scene" aria-hidden="true"></canvas>

  <header class="site-header" id="top">
    <a class="brand" href="/dev/" aria-label="skyvaint, dev grounds"><img src="/assets/brand/favicon.png" width="30" height="30" alt="">skyvaint<i>dev</i></a>
    <button class="nav-toggle" type="button" aria-controls="navigation" aria-expanded="false">Menu</button>
    <nav id="navigation" aria-label="Main navigation">
      {nav}<a href="/gudinland/">Gudinland</a><a class="mobile-contact" href="/">Portfolio</a>
    </nav>
    <button class="sound-toggle" type="button" aria-pressed="true">Sound on</button>
    <a class="btn btn-sm header-cta" href="/"><span>Portfolio</span></a>
    <i class="progress" aria-hidden="true"></i>
  </header>

  <main id="main" data-page="{name}" data-word="{word}">
{body}
  </main>

  <footer class="footer" data-tone="black">
    <p class="last" aria-hidden="true"><span data-shape="name" data-text="SKYVAINT">SKYVAINT</span></p>
    <div class="shell footer-row" data-quiet>
      <span>© <span id="year">2026</span> skyvaint</span>
      <div class="footer-links"><span>With <a href="https://portfolio.devace.net/" target="_blank" rel="noopener noreferrer">ace</a></span><a href="/">Portfolio</a><button class="motion-toggle" type="button" aria-pressed="false">Pause motion</button></div>
    </div>
  </footer>

  <!-- Performance mode: pictures instead of the live 3D scene. Turns itself on for slow devices (assets/fx.js) -->
  <div class="perf-box">
    <p class="perf-note" role="status"></p>
    <button class="perf-btn" type="button" aria-pressed="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.2 18.5a9.5 9.5 0 1 1 15.6 0"/><path class="needle" d="M12 14.5V7.6"/></svg><span>Performance mode <b aria-hidden="true">off</b></span></button>
  </div>

  <canvas id="mesh" aria-hidden="true"></canvas>
  <div class="cursor" aria-hidden="true"><i></i><b></b></div>
</body>
</html>
"""


def page(name):
    text = open(os.path.join(SRC, name + ".html"), encoding="utf8").read()
    head, body = re.match(r"<!--(.*?)-->\s*(.*)", text, re.S).groups()
    meta = dict((k.strip(), v.strip()) for k, v in (p.split(":", 1) for p in head.split("|")))
    path = "/dev/" if name == "hub" else f"/dev/{name}/"
    here = ' class="is-active" aria-current="page"'
    nav = "".join(f'<a href="/dev/{n}/"{here if n == name else ""}>{t}</a>' for n, t in NAV)
    out = SHELL.format(name=name, title=html.escape(meta["title"]), desc=html.escape(meta["desc"]), word=html.escape(meta["word"]), path=path, v=V, nav=nav, veil=VEIL, guess=GUESS, body=body.rstrip(),
                       scripts="\n".join(f'  <script defer src="/assets/{s}.js?v={V}"></script>' for s in SCRIPTS))
    folder = os.path.join(ROOT, "dev") if name == "hub" else os.path.join(ROOT, "dev", name)
    os.makedirs(folder, exist_ok=True)
    with open(os.path.join(folder, "index.html"), "w", encoding="utf8", newline="\n") as f:
        f.write(out)
    print("built", path)


def notes():
    req = urllib.request.Request("https://api.github.com/repos/skyvaint/skyvaint-game-launcher/releases?per_page=100", headers={"User-Agent": "build-script"})
    data = json.load(urllib.request.urlopen(req, timeout=20))
    keep = [{"tag_name": r["tag_name"], "name": r["name"], "published_at": r["published_at"], "body": r["body"], "html_url": r["html_url"],
             "assets": [{"name": a["name"], "size": a["size"], "browser_download_url": a["browser_download_url"]} for a in r["assets"]]} for r in data if not r["draft"]]
    with open(os.path.join(ROOT, "dev", "releases.json"), "w", encoding="utf8", newline="\n") as f:
        json.dump(keep, f, ensure_ascii=False, indent=1)
    print("saved", len(keep), "releases")


if __name__ == "__main__":
    for file in sorted(os.listdir(SRC)):
        page(file[:-5])
    if "--notes" in sys.argv:
        notes()
