"""Builds the manga pages: gudinland/index.html (all scans) and gudinland/<n>/index.html (the reader).

    python build_gudinland.py

To add a scan: put its pages in gudinland/<n>/ as 00.webp (cover), 01.webp, 02.webp ...,
add it to gudinland/_src/scans.json and run this. Never edit the built index.html files.
A scan with "hidden": true is built but not linked anywhere: only its direct address opens it.
Gudinland itself is an unlisted page: nothing on the rest of the site links to it and search engines are told to skip it.
Raise V after changing assets/gudinland.css or .js so visitors get the new version.
"""
import glob
import html
import json
import os

from build_dev import GUESS, V as SITE

V = 2
ROOT = os.path.dirname(os.path.abspath(__file__))
HOME = os.path.join(ROOT, "gudinland")
FONTS = "https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@62..125,100..900&amp;family=Protest+Revolution&amp;display=swap"

HEAD = """<!doctype html>
<html lang="en">
<head>
  <!-- Built by build_gudinland.py. Edit gudinland/_src/scans.json or the script, not this file. -->
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <title>{title}</title>
  <meta name="description" content="{desc}">
  <meta name="theme-color" content="#000000">
{robots}  {guess}
  <link rel="icon" type="image/png" href="/assets/brand/favicon.png">
  <meta property="og:type" content="{kind}">
  <meta property="og:site_name" content="skyvaint">
  <meta property="og:title" content="{title}">
  <meta property="og:description" content="{desc}">
  <meta property="og:url" content="https://skyvaint.com{path}">
  <meta property="og:image" content="https://skyvaint.com{image}">
  <meta name="twitter:card" content="summary_large_image">
  <link rel="canonical" href="https://skyvaint.com{path}">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="{fonts}" rel="stylesheet">
"""

LIBRARY = """  <link rel="stylesheet" href="/assets/style.css?v={site}">
  <link rel="stylesheet" href="/assets/dev.css?v={site}">
  <link rel="stylesheet" href="/assets/gudinland.css?v={v}">
  <script defer src="/portfolio.js?v={site}"></script>
{scripts}
  <script defer src="/assets/gudinland.js?v={v}"></script>
  <noscript><link rel="stylesheet" href="/assets/noscript.css"></noscript>
</head>
<body class="dev gud">
  <a class="skip" href="#main">Skip to content</a>
  <canvas id="scene" aria-hidden="true"></canvas>

  <header class="site-header" id="top">
    <a class="brand" href="/gudinland/" aria-label="skyvaint, Gudinland"><img src="/assets/brand/favicon.png" width="30" height="30" alt="">skyvaint<i>gudinland</i></a>
    <button class="nav-toggle" type="button" aria-controls="navigation" aria-expanded="false">Menu</button>
    <nav id="navigation" aria-label="Main navigation">
      {nav}<a href="/dev/">Dev grounds</a><a class="mobile-contact" href="/">Portfolio</a>
    </nav>
    <button class="sound-toggle" type="button" aria-pressed="true">Sound on</button>
    <a class="btn btn-sm header-cta" href="/"><span>Portfolio</span></a>
    <i class="progress" aria-hidden="true"></i>
  </header>

  <main id="main" data-page="gudinland" data-word="Gudinland">
<section class="gd-hero" data-tone="black" aria-label="Gudinland">
  <img class="gd-splash" src="/gudinland/splash.webp" alt="Younesu’s face split in two: his own on the left, Skyvainto’s on the right" width="1400" height="1160" fetchpriority="high">
  <div class="shell gd-copy" data-quiet><h1 class="title">Gudin&shy;land.</h1><p class="hero-text">Les Gudins, the manga. Every scan is here.</p><div class="actions"><a class="btn" href="/gudinland/{last}/" data-resume><span>Read scan {last}</span></a>{first}</div></div>
</section>
<section class="sec gd-shelf" id="scans" data-tone="black" aria-labelledby="gd-title">
  <div class="shell">
    <div class="head"><div data-quiet><h2 id="gd-title" class="title">All scans.</h2></div><i class="obj" data-shape="panels" aria-hidden="true"></i></div>
    <ol class="gd-list">
{cards}
    </ol>
    <p class="dv-small" data-quiet>In French. Read from right to left.</p>
  </div>
</section>
  </main>

  <footer class="footer" data-tone="black">
    <p class="last" aria-hidden="true"><span data-shape="name" data-text="SKYVAINT">SKYVAINT</span></p>
    <div class="shell footer-row" data-quiet>
      <span>© <span id="year">2026</span> skyvaint</span>
      <div class="footer-links"><a href="/">Portfolio</a><a href="/dev/">Dev grounds</a><button class="motion-toggle" type="button" aria-pressed="false">Pause motion</button></div>
    </div>
  </footer>

  <div class="perf-box">
    <p class="perf-note" role="status"></p>
    <button class="perf-btn" type="button" aria-pressed="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.2 18.5a9.5 9.5 0 1 1 15.6 0"/><path class="needle" d="M12 14.5V7.6"/></svg><span>Performance mode <b aria-hidden="true">off</b></span></button>
  </div>

  <canvas id="mesh" aria-hidden="true"></canvas>
  <div class="cursor" aria-hidden="true"><i></i><b></b></div>
</body>
</html>
"""

CARD = """      <li class="gd-card"><a href="/gudinland/{n}/" data-scan="{n}"><span class="gd-cover"><img src="/gudinland/{n}/cover.webp" alt="Cover of scan {n}, {title}" width="700" height="1000" loading="lazy"></span><span class="gd-info" data-quiet><b class="gd-num">{n}</b><strong>{title}</strong><span class="gd-text">{text}</span><span class="gd-meta">{pages} pages. {note}.</span><span class="gd-go" data-go>Read it</span></span></a></li>"""

READER = """  <link rel="stylesheet" href="/assets/gudinland.css?v={v}">
  <script defer src="/assets/gudinland.js?v={v}"></script>
</head>
<body class="rd" data-scan="{n}" data-pages="{pages}">
  <header class="rd-bar">
    <a class="rd-back" href="/gudinland/">All scans</a>
    <h1>Scan {n}: {title}</h1>
    <div class="rd-tools"><button type="button" id="rd-mode" hidden>Scroll</button><button type="button" id="rd-full" hidden>Full screen</button></div>
  </header>
  <main class="rd-stage" id="stage" aria-label="Scan {n}, {title}. Read from right to left.">
{images}
  </main>
  <nav class="rd-nav" id="rd-nav" aria-label="Pages" hidden>
    <button type="button" id="rd-next">Next</button>
    <label><span class="sr">Page</span><input type="range" id="rd-range" min="0" max="{max}" value="0" dir="rtl"></label>
    <output id="rd-count" for="rd-range">1 / {pages}</output>
    <button type="button" id="rd-prev">Back</button>
  </nav>
  <aside class="rd-end" id="rd-end">{end}</aside>
</body>
</html>
"""


def write(path, text):
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        f.write(text)


def main():
    scans = json.load(open(os.path.join(HOME, "_src", "scans.json"), encoding="utf-8"))["scans"]
    for s in scans:
        s["pages"] = len(glob.glob(os.path.join(HOME, str(s["n"]), "[0-9][0-9].webp")))
    shown = [s for s in scans if not s.get("hidden")]
    last = shown[-1]["n"]
    esc = {s["n"]: {k: html.escape(v) if isinstance(v, str) else v for k, v in s.items()} for s in scans}
    scripts = "\n".join(f'  <script defer src="/assets/{x}.js?v={SITE}"></script>' for x in ["fx", "ink-gl", "scene", "strokes", "mesh", "melt", "sound", "gate", "dev"])
    head = lambda **k: HEAD.format(guess=GUESS, fonts=FONTS, **k)
    write(os.path.join(HOME, "index.html"), head(title="Gudinland, the Les Gudins manga", desc="Read every scan of Les Gudins, the manga by skyvaint.", kind="website", robots='  <meta name="robots" content="noindex">\n', path="/gudinland/", image="/gudinland/share.jpg")
          + LIBRARY.format(site=SITE, v=V, scripts=scripts, last=last, first='<a class="link" href="/gudinland/1/"><span>Start from scan 1</span></a>' if last != 1 else "", nav="".join(f'<a href="/gudinland/{n}/">Scan {n}</a>' for n in ([s["n"] for s in shown] if len(shown) < 5 else [shown[0]["n"], last])) + ('<a href="#scans">All scans</a>' if len(shown) > 4 else ""), cards="\n".join(CARD.format(**esc[n]) for n in [s["n"] for s in reversed(shown)])))
    for i, s in enumerate(scans):
        e, nxt = esc[s["n"]], next((x["n"] for x in scans[i + 1:] if not x.get("hidden")), None)
        images = "\n".join(f'    <img src="/gudinland/{e["n"]}/{p:02d}.webp" alt="Scan {e["n"]}, {"cover" if p == 0 else f"page {p}"}" width="1400" height="2000"{"" if p < 2 else " loading=lazy"} decoding="async">' for p in range(e["pages"]))
        end = f'<p>End of scan {e["n"]}.</p><a class="rd-btn" href="/gudinland/{nxt}/">Read scan {nxt}</a>' if nxt else f'<p>End of scan {e["n"]}. The next one isn’t out yet.</p><a class="rd-btn" href="/gudinland/">All scans</a>'
        write(os.path.join(HOME, str(e["n"]), "index.html"), head(title=f'Scan {e["n"]}: {e["title"]}, Les Gudins', desc=e["text"], kind="article", robots='  <meta name="robots" content="noindex">\n', path=f'/gudinland/{e["n"]}/', image=f'/gudinland/{e["n"]}/share.jpg')
              + READER.format(v=V, max=e["pages"] - 1, images=images, end=end, **{k: e[k] for k in ("n", "title", "pages")}))
        print("scan", e["n"], e["pages"], "pages")


if __name__ == "__main__":
    main()
