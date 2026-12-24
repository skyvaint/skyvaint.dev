"""Builds /utility/: skyvaint utility running in the browser, made from the app's own page.

    python build_utility.py <GameLauncher folder>            from the newest released version
    python build_utility.py <GameLauncher folder> v4.3.1     from that version

It reads a released version out of the app's Git history (never the files you are working on), copies only what the
page needs, and changes the few places in PATCHES. If a new version of the app no longer has one of those places, the
build stops and says which, and nothing is written.

The parts written for the web are in utility/_src: web.js (does what Windows does in the app) and trim.js (what is left
out) and phone.css (small screens). Edit those, never the built files.
"""
import os
import posixpath
import re
import shutil
import subprocess
import sys

ROOT = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(ROOT, "utility")
SRC = os.path.join(OUT, "_src")

# Places that need Windows. They are never asked for (web.js, FEATURES), so their files stay out.
SKIP = {"js/mock.js", "js/tour.js", "js/pickone.js", "js/sections/help.js", "js/sections/wall.js"} | {
    f"js/sections/{n}.js" for n in "browser games roblox friends stats console code agents ai avatar pads animating".split()}
EXTRA = {"js/web.js": "web.js", "js/trim.js": "trim.js", "css/phone.css": "phone.css"}
# Read by name while the page runs, so no import mentions them: the style of each place, and the lessons.
NAMED = ["css/phone.css", "css/base.css", "css/plus.css", "css/lab.css", "css/classes.css", "css/work.css", "css/extras.css", "css/settings.css"]

HEAD = """<title>skyvaint utility, in your browser</title>
<meta name="description" content="94 Luau and UI lessons with code you run right there, 36 small tools for Roblox developers, and a place for your tasks, hours and commissions. Nothing to download.">
<meta name="theme-color" content="#020307">
<link rel="icon" type="image/png" href="/assets/brand/favicon.png">
<link rel="canonical" href="https://skyvaint.com/utility/">
<meta property="og:type" content="website">
<meta property="og:site_name" content="skyvaint">
<meta property="og:title" content="skyvaint utility, in your browser">
<meta property="og:description" content="94 Luau and UI lessons, 36 small tools and a place for your work. Nothing to download.">
<meta property="og:url" content="https://skyvaint.com/utility/">
<meta property="og:image" content="https://skyvaint.com/assets/brand/share.jpg">
<meta name="twitter:card" content="summary_large_image">"""
CHROME = ('<header id="chrome"><div class="drag"></div><button data-op="quick" data-i="side" title="Quick panel (Ctrl+J)"></button>'
          '<button data-op="full" data-i="full" title="Full screen (F11)"></button></header>\n'
          '<noscript><p style="position:fixed;inset:0;display:grid;place-items:center;margin:0">skyvaint utility needs JavaScript.</p></noscript>')

# file: [(what is there, what it becomes)]. Each one has to be there exactly once.
PATCHES = {
    "index.html": [
        ('<title>skyvaint utility</title>\n<link rel="icon" href="data:,">', HEAD),
        ('<link rel="stylesheet" href="css/plus.css">', '<link rel="stylesheet" href="css/plus.css">\n<link rel="stylesheet" href="css/phone.css">'),
        (" https://media.skyvaint.example https://lib.skyvaint.example", " data: blob:"),
        ('<header id="chrome"><div class="drag"></div><button data-op="quick" data-i="side" title="Quick panel (Ctrl+J)"></button><button data-op="min" data-i="min" title="Minimise"></button><button data-op="max" data-i="full" title="Full size"></button><button data-op="close" data-i="x" title="Close"></button></header>', CHROME),
    ],
    "js/modes.js": [("The least work for this PC", "The least work for your device")],
    "js/pointer.js": [("['windows', 'Like Windows']", "['windows', 'The usual one']")],
    "js/sky.js": [("'My 3.x aurora', 'The one from before, in your colours'", "'Aurora of old', 'In your colours'")],
    "css/base.css": [("#chrome button:last-child:hover { background: #c8303a; color: #fff; }", "")],
    "js/host.js": [("import('./mock.js')", "import('./web.js')")],
    "js/sound.js": [("import('../../js/audio.js')", "import('./audio.js')")],
    "js/alarms.js": [("tell(); if (document.hidden) return; // the tray says it then", "tell();")],
    "js/main.js": [
        ("export async function go(name, view, args = {}) {\n", "export async function go(name, view, args = {}) {\n  if (elsewhere(name, args)) return;\n"),
        ("import { start } from './launch.js';", "import { start } from './launch.js';\nimport { elsewhere } from './trim.js';"),
    ],
    "js/menu.js": [
        ("extras: 'Extras', settings: 'Settings' };", "extras: 'Time', settings: 'Settings' };"),
        ("extras: 'layers', settings: 'gear' };", "extras: 'clock', settings: 'gear' };"),
        ("'Fix, clean up, clips and tools'", "'Timers, alarms, a stopwatch and clocks'"),
        ("settings: () => 'Look, sky, bars, sound and more'", "settings: () => 'Themes, sky, planet, sound and more'"),
        ("import { turning } from './spin.js';", "import { turning } from './spin.js';\nimport { leaving } from './trim.js';"),
        ("export function leave(at = { x: innerWidth / 2 - 140, y: innerHeight / 2 - 90 }) {\n", "export function leave(at = { x: innerWidth / 2 - 140, y: innerHeight / 2 - 90 }) {\n  return popup(at, leaving(() => import('./main.js').then((m) => m.app.rest())));\n"),
        ("['back', store.cfg.behavior.escape === 'ask' ? 'Leave' : 'Hide'], ['menu', 'Leave']]", "['menu', 'Options']]"),
    ],
    "js/finder.js": [
        ("import { typed, extra } from './orders.js';", "import { typed, extra } from './orders.js';\nimport { finds } from './trim.js';"),
        ("function base(app) {", "const base = (app) => finds(everything(app));\nfunction everything(app) {"),
    ],
    "js/orders.js": [("kind: 'Extras', ic: 'clock'", "kind: 'Time', ic: 'clock'")],
    "js/work-model.js": [("[{ id: id(), kind: 'studio', name: 'Roblox Studio' }, { id: id(), kind: 'mcp', name: 'MCP tools' }, { id: id(), kind: 'terminal', name: 'Terminal' }, { id: id(), kind: 'vscode', name: 'VS Code' }, { id: id(), kind: 'site', name: 'Creator Hub', target: 'https://create.roblox.com' }]",
        "[{ id: id(), kind: 'site', name: 'Creator Hub', target: 'https://create.roblox.com' }, { id: id(), kind: 'site', name: 'Roblox docs', target: 'https://create.roblox.com/docs' }, { id: id(), kind: 'site', name: 'DevForum', target: 'https://devforum.roblox.com' }]")],
    "js/quick.js": [(", ['Controller while a game runs', () => store.cfg.behavior.padInGame, (v) => put('behavior.padInGame', v)]", "")],
    "js/keymap.js": [
        ("['random', 'Pick a game for me', '', 'Ctrl+Shift+G'], ['last', 'Play the last game again', '', 'Ctrl+Shift+L'],", ""),
        ("['hide', 'Hide to the tray', '', 'off'], ", ""),
    ],
    "js/sections/settings.js": [
        ("import * as lk from './settings-look.js';", "import * as lk from './settings-look.js';\nimport { groups } from '../trim.js';"),
        ("const GROUPS = [\n", "const GROUPS = groups([\n"),
        ("'You, shortcuts, updates and your data', system],\n];", "'You, shortcuts, updates and your data', system],\n]);"),
        ("The tray tells you when it is over, even with skyvaint utility hidden.", "You hear it when it is over, while this tab is open."),
        ("['auto', 'Like Windows']", "['auto', 'Like your device']"),
    ],
    "js/sections/extras.js": [
        ("const VIEWS = [['help', 'Help'], ['install', 'Install tools'], ['time', 'Time'], ['fix', 'Fix'], ['clips', 'Clips'], ['desktop', 'Desktop'], ['lights', 'Lights'], ['discord', 'Discord'], ['tools', 'Skins'], ['credits', 'Credits']];", "const VIEWS = [['time', 'Time'], ['credits', 'Credits']];"),
        ("title: 'Extras', views: VIEWS", "title: 'Time', views: VIEWS"),
        ("import { helpView } from './help.js';\nimport { installView } from './tools.js';\n", ""),
        ("import { studio, mini, desk } from './wall.js';\n", ""),
    ],
    "js/sections/work.js": [
        ("add.onclick = () => addCut(add);", "add.onclick = () => addSite();"),
        ("function addCut(at) {\n", """// In a browser a shortcut can only be a website.
async function addSite() {
  const v = await question({ title: 'Website', fields: [{ key: 'target', label: 'Address', need: true, hint: 'https://' }, { key: 'name', label: 'Name' }] }); if (!v) return;
  const u = /^https?:/i.test(v.target) ? v.target : 'https://' + v.target; M.shortcuts().push({ id: M.id(), kind: 'site', target: u, name: v.name || u.replace(/^https?:\\/\\/(www\\.)?/, '').split('/')[0] }); M.saveWork();
}
function addCut(at) {
"""),
        ("function seen(R, iso) {\n", "function seen(R, iso) {\n  return; // counting programs needs Windows\n"),
        ('<span class="sub">this PC</span>', '<span class="sub">this device</span>'),
    ],
    "js/sections/settings-look.js": [
        ("Windows did not let the page copy", "Your browser did not let the page copy"),
        ("or a video from this PC. Videos play without sound.", "or a video, up to 1.5 MB. Videos play without sound."),
        ("Fonts found on this PC.", "Fonts found on this device."),
    ],
    "js/sections/time.js": [("'Timers and alarms also ring while you play.'", "'They ring as long as this tab is open.'")],
    "js/sections/media.js": [("toast(`Saved as ${r.name}`, 'good', { label: 'Show it', run: () => tell('reveal', r) });", "toast(`Saved as ${r.name}`, 'good');")],
}


def git(repo, *args):
    p = subprocess.run(["git", "-C", repo, *args], capture_output=True)
    if p.returncode:
        sys.exit(p.stderr.decode(errors="replace").strip())
    return p.stdout


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    repo = sys.argv[1]
    tag = sys.argv[2] if len(sys.argv) > 2 else git(repo, "describe", "--tags", "--abbrev=0", "--match", "v*").decode().strip()
    there = set(git(repo, "ls-tree", "-r", "--name-only", tag, "wwwroot/app").decode().splitlines())
    done = {}

    def load(name):
        """One file of the app, with its patches."""
        if name in EXTRA:
            return open(os.path.join(SRC, EXTRA[name]), encoding="utf8").read().replace("__VERSION__", tag.lstrip("v"))
        path = "wwwroot/js/audio.js" if name == "js/audio.js" else "wwwroot/app/" + name
        if name != "js/audio.js" and path not in there:
            sys.exit(f"{tag} has no {path}")
        text = git(repo, "show", f"{tag}:{path}").decode("utf8").replace("\r\n", "\n")
        if name.endswith(".js"):
            text = text.replace("\\u2014", "-").replace("—", "-")  # the site has no long dashes
        for old, new in PATCHES.get(name, []):
            if text.count(old) != 1:
                sys.exit(f"{name}: found {text.count(old)} times instead of once, so this version needs a new patch:\n  {old[:140]}")
            text = text.replace(old, new)
        return text

    todo = ["index.html", *NAMED, "js/main.js"]
    needs = {}  # what each script always loads
    while todo:
        name = todo.pop()
        if name in done or name in SKIP:
            continue
        done[name] = text = load(name)
        if name.endswith(".css"):  # styles that bring in other styles
            todo += [posixpath.normpath(posixpath.join(posixpath.dirname(name), t)) for t in re.findall(r"""@import\s+(?:url\()?['"]?([\w./-]+\.css)""", text)]
        if not name.endswith(".js"):
            continue
        here = posixpath.dirname(name)
        fixed = re.findall(r"""^\s*(?:import|export)\s[^;'"]*?from\s*['"](\.[^'"]+)['"]|^\s*import\s*['"](\.[^'"]+)['"]""", text, re.M)
        for a, b in fixed:
            target = posixpath.normpath(posixpath.join(here, a or b))
            if target in SKIP:
                sys.exit(f"{name} always loads {target}, which is left out")
            todo.append(target)
            needs.setdefault(name, []).append(target)
        later = re.findall(r"""import\(\s*['"](\.[^'"]+)['"]\s*\)""", text) + re.findall(r"""new URL\(\s*['"]([\w./-]+)['"],\s*import\.meta\.url""", text)
        todo += [posixpath.normpath(posixpath.join(here, t)) for t in later]
        todo += [f"css/{c}.css" for c in re.findall(r"""href="css/(\w+)\.css""", text)]
        if name == "js/luau/course.js":
            todo += [f"js/luau/course-{n}.md" for n in re.findall(r"\['(\w+)', '\w+'\]", text.split("const FILES", 1)[1].split("\n", 1)[0])]
    # The browser would find the scripts one layer at a time, waiting for each. Named here, they all come at once.
    first, line = [], ["js/main.js"]
    while line:
        n = line.pop(0)
        if n not in first:
            first.append(n)
            line += needs.get(n, [])
    mark = '<link rel="modulepreload" href="js/sky.js">'
    if done["index.html"].count(mark) != 1:
        sys.exit("index.html: no place for the preloads")
    done["index.html"] = done["index.html"].replace(mark, "\n".join(f'<link rel="modulepreload" href="{n}">' for n in [*first, "js/web.js"]))
    unused = set(PATCHES) - set(done)
    if unused:
        sys.exit(f"Patched but not used: {', '.join(sorted(unused))}")

    # Everything is ready, so now the old build may go. _src stays.
    for old in ("css", "js"):
        shutil.rmtree(os.path.join(OUT, old), ignore_errors=True)
    for name, text in done.items():
        path = os.path.join(OUT, *name.split("/"))
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "w", encoding="utf8", newline="\n") as f:
            f.write(text)
    print(f"built /utility/ from {tag}: {len(done)} files, {sum(len(t.encode()) for t in done.values()) / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
