"use strict";
/* ==========================================================================
   The dev pages: /dev/ and what is under it. Every page is a real file, but a
   link between them only swaps <main>, so the 3D scene never stops: the
   particles of one page fly on and build the next.
   Text lives in dev/_src (see build_dev.py), games and contacts in portfolio.js.
   ========================================================================== */
(() => {
  const P = window.Portfolio, root = document.documentElement, $ = (s, n = document) => n.querySelector(s), $$ = (s, n = document) => [...n.querySelectorAll(s)];
  const main = $("#main"), clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), TAU = Math.PI * 2;
  const DISCORD = "https://discord.gg/KArvzTq5TA", REPO = "https://github.com/skyvaint/skyvaint-game-launcher";
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const full = new Intl.NumberFormat("en"), compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
  const day = (d) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  const button = (label, fn) => { const b = el("button", null, label); b.type = "button"; b.addEventListener("click", fn); return b; };
  const press = (list, on) => list.forEach((b, i) => b.setAttribute("aria-pressed", String(i === on)));
  async function copy(text, b) { const s = $("span", b), was = b.dataset.was ||= s.textContent; try { await navigator.clipboard.writeText(text); s.textContent = "Copied"; } catch { s.textContent = "Couldn’t copy"; } clearTimeout(b.t); b.t = setTimeout(() => { s.textContent = was; }, 1800); }

  /* ------------------------------------------------ what a page leaves behind */
  let ends = [];
  const life = {
    every(ms, fn) { const t = setInterval(fn, ms); ends.push(() => clearInterval(t)); },
    on(node, type, fn, opts) { node.addEventListener(type, fn, opts); ends.push(() => node.removeEventListener(type, fn, opts)); },
    frame(fn) { let id = requestAnimationFrame(function go(t) { id = requestAnimationFrame(go); fn(t); }); ends.push(() => cancelAnimationFrame(id)); },
    see(node, fn, opts) { const o = new IntersectionObserver(([e]) => fn(e.isIntersecting), opts); o.observe(node); ends.push(() => o.disconnect()); },
    end(fn) { ends.push(fn); },
  };

  /* --------------------------------------------------------------- live data */
  const cached = {};
  async function get(url, minutes = 10) {
    const key = "sky:" + url; try { const c = JSON.parse(sessionStorage.getItem(key)); if (c && Date.now() - c.at < minutes * 6e4) return c.data; } catch {}
    const stop = new AbortController(), t = setTimeout(() => stop.abort(), 8000);
    try { const r = await fetch(url, { signal: stop.signal }); if (!r.ok) throw new Error(r.status); const data = await r.json(); try { sessionStorage.setItem(key, JSON.stringify({ at: Date.now(), data })); } catch {} return data; } finally { clearTimeout(t); }
  }
  const once = (name, fn) => (cached[name] ||= fn().catch((e) => { delete cached[name]; throw e; }));

  // the name is always written small, except in a file name
  const small = (s) => s.split(/(`[^`]*`|\S*[/\\]\S*)/).map((p, i) => (i % 2 ? p : p.replace(/\bSKYVAINT\b|\bSkyvaint\b(?!\.exe)/g, "skyvaint"))).join("");
  function release(r) {
    const v = r.tag_name.replace(/^v/, ""), body = small((r.body || "").replace(/\r/g, "")).replace(/\n## Install[\s\S]*$/, "").replace(/^## Install[\s\S]*$/, "").replace(/\*\*Full Changelog\*\*.*$/m, "").trim();
    const top = body.match(/^##\s*[\d.]+:\s*(.+)$/m), own = /game launcher|^v?\d|^updated$|utility \d/i.test(r.name || "") ? "" : small(r.name || ""), zip = (r.assets || []).find((a) => /\.zip$/.test(a.name));
    return { v, at: r.published_at, title: top ? top[1].trim() : own, body: body.replace(/^##\s.*$/m, "").trim(), url: r.html_url, zip: zip?.browser_download_url, size: zip?.size };
  }
  const releases = () => once("rel", async () => { let raw; try { raw = await get("https://api.github.com/repos/skyvaint/skyvaint-game-launcher/releases?per_page=100"); if (!raw.length) throw 0; } catch { raw = await (await fetch("/dev/releases.json")).json(); } return raw.filter((r) => !r.draft && !r.prerelease).map(release).sort((a, b) => b.at.localeCompare(a.at)); });
  const games = () => once("games", async () => { const ids = P.games.filter((g) => g.snapshot).map((g) => g.universeId).join(","), d = (await get(`https://games.roproxy.com/v1/games?universeIds=${ids}`, 1)).data; if (!d?.length) throw new Error("no games"); return { visits: d.reduce((n, g) => n + g.visits, 0), playing: d.reduce((n, g) => n + g.playing, 0) }; });

  async function fillReleases(box) {
    if (!$("[data-rel]", box)) return; let list; try { list = await releases(); } catch { return; } const r = list[0]; if (!r || !box.isConnected) return;
    const put = { v: r.v, size: r.size ? Math.round(r.size / 1048576) + " MB" : "", when: `, out since ${day(r.at)}`, count: String(list.length) };
    $$("[data-rel]", box).forEach((n) => { const k = n.dataset.rel; if (k === "zip") { if (r.zip) n.href = r.zip; } else n.textContent = put[k]; }); fit();
  }

  /* ------------------------------------------------------- numbers that fill the page */
  const ruler = el("div", "ruler"); ruler.setAttribute("aria-hidden", "true"); document.body.append(ruler);
  function fit() {
    const big = $$(".num-big", main); if (big.length) {
      const room = root.clientWidth, w = Math.min(room, 2000) - 2 * parseFloat(getComputedStyle(big[0].parentNode).paddingLeft), h = innerHeight * (room < 760 ? .3 : .4);
      ruler.replaceChildren(...big.map((n) => { const c = el("span", n.className, n.textContent); c.style.fontVariantNumeric = getComputedStyle(n).fontVariantNumeric; return c; })); const wide = [...ruler.children].map((n) => n.offsetWidth || 1); ruler.replaceChildren();
      big.forEach((n, i) => { n.dataset.text = n.textContent; n.classList.toggle("has-tail", /[,yg]/.test(n.textContent)); n.style.setProperty("--fs", Math.floor(Math.min(w / wide[i] * 100, h / .84)) + "px"); });
    }
    Scene.refresh();
  }
  let fitT; addEventListener("resize", () => { clearTimeout(fitT); fitT = setTimeout(fit, 60); }); document.fonts?.ready.then(fit);

  const clock = (o) => new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: P.timezone, ...o });
  function clocks() { let changed = false; $$("[data-clock]", main).forEach((n) => { const t = clock(); if (n.textContent !== t) { n.textContent = t; changed ||= n.dataset.clock === "big"; } }); if (changed) fit(); }

  /* ================================================================== pages */
  const SHOTS = [
    ["home", "The planet", "Every place circles it. Turn it with the arrows, the wheel, a click or a controller."],
    ["games", "Games", "Steam, Epic, Riot, Roblox and anything else on the PC. Pick the account before it starts, or host a game for friends."],
    ["friends", "Friends", "Roblox, Steam and Riot friends in one list, with nicknames, requests and joining."],
    ["work", "Work", "Tasks, commissions, time and money, with a code editor, agents and Roblox AI beside them."],
    ["classes", "Classes", "94 lessons from the first line of Luau to systems for many players. The code runs right there."],
    ["lab", "The Lab", "36 small tools: curves, gradients, flipbooks, odds, noise terrain, aim training. Most give you the Luau."],
    ["console", "Console", "Your PlayStation 2 discs and memory cards, and what each button of your controller does."],
  ];
  function player(box, onShow) { // pictures that break into triangles and melt into the next
    const melt = Melt.player(box), pics = SHOTS.map(([n]) => { const i = new Image(); i.src = `/assets/dev/${n}.webp`; i.alt = ""; return i; }); let at = -1, since = performance.now(), picked = false, near = false;
    const show = (i, spot, hand) => { i = (i + SHOTS.length) % SHOTS.length; if (hand) picked = true; since = performance.now(); if (i === at) return; at = i; const n = pics[i].cloneNode(); n.alt = `skyvaint utility, ${SHOTS[i][1]}`; melt.to(n, spot); onShow?.(i); };
    life.see(box, (v) => { near = v; since = performance.now(); }, { threshold: .3 }); show(0);
    let told = 0; life.frame((t) => { if (FX.perf() && t - told < 240) return; told = t; if (!near || picked || document.hidden || FX.motionOff()) { onShow?.(at, 0); return; } const p = (performance.now() - since) / 5200; onShow?.(at, clamp(p)); if (p >= 1) show(at + 1); });
    return { show, get at() { return at; } };
  }

  const pages = {
    hub() {
      const hero = $(".dv-hub", main), links = $$(".orbit a", main), spin = Scene.spin, N = links.length, orbit = $(".orbit", main), solid = $$(".hub-copy > *, .hub-facts", main), range = document.createRange(); let front = 0, held = false;
      const turnTo = (i) => { const goal = i / N * TAU - Math.PI / 2, now = spin.a; spin.to = now + Math.atan2(Math.sin(goal - now), Math.cos(goal - now)); held = true; };
      spin.a = -Math.PI / 2 - .9; turnTo(0); setTimeout(() => { if (held) { spin.to = null; held = false; } }, 1600);
      links.forEach((a, i) => { a.addEventListener("focus", () => { if (a.matches(":focus-visible")) { turnTo(i); Sound.koto(i); } }); a.addEventListener("pointerenter", () => { spin.drift = 0; }); a.addEventListener("pointerleave", () => { spin.drift = .09; }); });
      spin.drift = .09;
      life.on(document, "keydown", (e) => { if (!/^Arrow(Left|Right)$/.test(e.key) || e.ctrlKey || e.metaKey || e.altKey || scrollY > innerHeight * .5 || e.target.matches?.("input, textarea")) return; e.preventDefault(); const i = (front + (e.key === "ArrowRight" ? 1 : N - 1)) % N; links[i].focus({ preventScroll: true }); turnTo(i); });
      const column = matchMedia("(max-width: 760px), (max-width: 1100px) and (orientation: portrait)");
      // the same places for the picture of the planet: tilted and leaning like the live one (see matrix() in scene.js)
      const still = (o, a) => { const b = .36, l = -.17, x = Math.cos(a) * 1.98, z = Math.sin(a) * 1.98, y = -Math.sin(b) * z, d = Math.cos(b) * z, S = o.height / innerHeight, k = 3 / (3 - d * S) * o.height / 2; return { x: o.left + o.width / 2 + (x * Math.cos(l) - y * Math.sin(l)) * k, y: o.top + o.height / 2 - (x * Math.sin(l) + y * Math.cos(l)) * k, near: d / 3.96 + .5 }; };
      let laid = "";
      life.frame(() => {
        if (FX.live()) laid = ""; else if (!column.matches) { const key = [innerWidth, innerHeight, document.fonts?.status, root.className].join(); if (key === laid) return; laid = key; }
        if (column.matches) { if (orbit.classList.contains("is-live")) { orbit.classList.remove("is-live"); links.forEach((a) => a.removeAttribute("style")); } return; }
        const r = hero.getBoundingClientRect(); if (r.bottom < 0 && FX.live()) return; const f = FX.live() ? clamp((scrollY - innerHeight * .06) / (innerHeight * .5)) : 0, pull = f * f * (3 - 2 * f); const o = $(".hub-planet", hero).getBoundingClientRect(), mid = o.left + o.width / 2, size = o.width; let best = -1; // the words go into the hole with the planet
        const at = links.map((_, i) => { if (!FX.live()) return still(o, i / N * TAU - Math.PI / 2); const a = i / N * TAU + pull * 3.2, d = 1.98 * (1 - pull); return Scene.at("saturn", [Math.cos(a) * d, 0, Math.sin(a) * d]); }); if (!at[0]) return;
        at.forEach((p, i) => { if (p.near > best) { best = p.near; front = i; } });
        const walls = solid.map((n) => { range.selectNodeContents(n); return range.getBoundingClientRect(); }).filter((b) => b.width);
        at.forEach((p, i) => { const s = (.5 + p.near * .62) * (1 - pull * .92), hw = links[i].offsetWidth * s / 2 + 14, hh = links[i].offsetHeight * s / 2 + 10; for (const b of walls) { const side = clamp((Math.min(p.x + hw, b.right) - Math.max(p.x - hw, b.left) + 60) / 60), low = b.bottom + hh; if (side && p.y < low && p.y > b.top - hh) p.y += (low - p.y) * side; } links[i].style.transform = `translate3d(${(p.x - r.left).toFixed(1)}px, ${(p.y - r.top).toFixed(1)}px, 0) translate(-50%, -50%) scale(${s.toFixed(3)})`; links[i].style.opacity = ((.42 + p.near * .58) * (1 - pull) * (p.near < .5 ? .08 + .92 * clamp((Math.abs(p.x - mid) / size - .3) / .12) : 1)).toFixed(3); links[i].style.zIndex = Math.round(p.near * 10); links[i].classList.toggle("is-front", i === front && pull < .1); });
        orbit.classList.add("is-live");
      });
      const shown = $("[data-tour-auto]", main); player(shown);
    },

    utility() {
      const list = $(".tour-list", main), text = $(".tour-text", main), screen = $(".tour-screen", main);
      const tour = {}; const buttons = SHOTS.map(([, name], i) => { const b = button(name, () => tour.p.show(i, { x: 0, y: i / SHOTS.length }, true)); b.append(el("i")); list.append(b); return b; }); let last = -1;
      tour.p = player(screen, (i, p) => { if (i !== last) { last = i; press(buttons, i); text.textContent = SHOTS[i][2]; buttons.forEach((b) => b.style.removeProperty("--p")); } if (p != null) buttons[i].style.setProperty("--p", p ? p.toFixed(3) : 1); });
      screen.addEventListener("click", (e) => { const r = screen.getBoundingClientRect(); tour.p.show(tour.p.at + 1, { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }, true); });

      /* tween curves: the same shapes TweenService uses */
      const bounce = (t) => (t < 1 / 2.75 ? 7.5625 * t * t : t < 2 / 2.75 ? 7.5625 * (t -= 1.5 / 2.75) * t + .75 : t < 2.5 / 2.75 ? 7.5625 * (t -= 2.25 / 2.75) * t + .9375 : 7.5625 * (t -= 2.625 / 2.75) * t + .984375);
      const IN = { Linear: (t) => t, Sine: (t) => 1 - Math.cos(t * Math.PI / 2), Quad: (t) => t ** 2, Cubic: (t) => t ** 3, Quart: (t) => t ** 4, Quint: (t) => t ** 5, Exponential: (t) => (t <= 0 ? 0 : 2 ** (10 * t - 10)), Circular: (t) => 1 - Math.sqrt(1 - t * t), Back: (t) => 2.70158 * t ** 3 - 1.70158 * t * t, Elastic: (t) => (t <= 0 ? 0 : t >= 1 ? 1 : -(2 ** (10 * t - 10)) * Math.sin((t * 10 - 10.75) * TAU / 3)), Bounce: (t) => 1 - bounce(1 - t) };
      const DIR = { In: (f) => f, Out: (f) => (t) => 1 - f(1 - t), InOut: (f) => (t) => (t < .5 ? f(t * 2) / 2 : 1 - f(2 - t * 2) / 2) };
      const styles = Object.keys(IN), dirs = Object.keys(DIR), range = $("#tw-r", main), box = $(".tw-track i", main), track = $(".tw-track", main), dot = $(".tw-dot", main), line = $(".tw-line", main), code = $("#tw-code", main); let s = 9, d = 1, run = 0;
      const X = (t) => 20 + t * 560, Y = (v) => 230 - v * 140, curve = () => DIR[dirs[d]](IN[styles[s]]), at = (t, v) => { dot.setAttribute("cx", X(t)); dot.setAttribute("cy", Y(v)); box.style.transform = `translateX(${v * track.clientWidth * .6}px)`; };
      const code1 = () => `TweenInfo.new(${+range.value}, Enum.EasingStyle.${styles[s]}, Enum.EasingDirection.${dirs[d]})`;
      function play() { const f = curve(), me = ++run, ms = range.value * 1000, t0 = performance.now(); if (FX.motionOff()) { at(1, 1); return; } requestAnimationFrame(function go(n) { if (me !== run) return; const t = clamp((n - t0) / ms); at(t, f(t)); if (t < 1) return requestAnimationFrame(go); const r = box.getBoundingClientRect(); if (r.top > 0 && r.bottom < innerHeight) { Scene.hit(r.left + r.width / 2, r.top + r.height / 2, .5); Sound.don(.28, 1.5); } }); }
      function draw(go = true) { const f = curve(); line.setAttribute("d", Array.from({ length: 121 }, (_, i) => `${i ? "L" : "M"}${X(i / 120).toFixed(1)} ${Y(f(i / 120)).toFixed(1)}`).join("")); press(sb, s); press(db, d); $("#tw-s", main).textContent = (+range.value).toFixed(1); code.textContent = code1(); if (go) play(); else at(0, 0); }
      const sb = styles.map((n, i) => button(n, () => { s = i; draw(); })), db = dirs.map((n, i) => button(n, () => { d = i; draw(); })); $("#tw-style", main).append(...sb); $("#tw-dir", main).append(...db);
      range.addEventListener("input", () => draw(false)); range.addEventListener("change", () => play()); $("#tw-play", main).addEventListener("click", play); $("#tw-copy", main).addEventListener("click", (e) => copy(code1(), e.currentTarget)); draw(false); life.end(() => run++);
      let first = true; life.see(track, (v) => { if (v && first) { first = false; play(); } }, { threshold: 1 });

      /* reaction time */
      const rx = $("#rx", main), big = $("b", rx), sub = $("span", rx), times = []; let state = "idle", timer, t0 = 0; const say = (a, b) => { big.textContent = a; sub.textContent = b; };
      const hit = () => {
        if (state === "wait") { clearTimeout(timer); state = "idle"; say("Too early", "Press to try again."); return; }
        if (state === "go") { const ms = Math.round(performance.now() - t0), r = rx.getBoundingClientRect(); state = "idle"; rx.classList.remove("is-go"); times.push(ms); say(ms + " ms", "Press to go again."); $("#rx-last", main).textContent = ms; $("#rx-best", main).textContent = Math.min(...times); $("#rx-avg", main).textContent = Math.round(times.reduce((a, b) => a + b, 0) / times.length); Scene.hit(r.left + r.width / 2, r.top + r.height / 2, 1); Sound.don(.7, 1.2); return; }
        state = "wait"; say("Wait", "Not yet."); timer = setTimeout(() => { state = "go"; rx.classList.add("is-go"); say("Now", ""); requestAnimationFrame(() => { t0 = performance.now(); }); }, 1200 + Math.random() * 2600);
      };
      rx.addEventListener("pointerdown", (e) => { if (e.button === 0) hit(); }); rx.addEventListener("keydown", (e) => { if ((e.key === " " || e.key === "Enter") && !e.repeat) { e.preventDefault(); hit(); } }); life.end(() => clearTimeout(timer));
    },

    async updates() {
      let list; const v = $("#up-v", main), title = $("#up-title", main), when = $("#up-when", main), range = $("#up-r", main), notes = $("#up-notes", main), rows = $("#up-list", main), q = $("#up-q", main), hits = $("#up-hits", main), older = $("#up-older", main), newer = $("#up-newer", main);
      try { list = await releases(); } catch { title.textContent = "The notes couldn’t be loaded."; notes.append(el("p", null, "Every version is also on GitHub.")); return; }
      if (!main.contains(v)) return; const N = list.length; let at = -1; range.max = N - 1;
      function show(i, go) {
        i = clamp(i, 0, N - 1); const r = list[i]; range.value = N - 1 - i; range.setAttribute("aria-valuetext", r.v); if (go) travel("#version"); if (i === at) return; if (at >= 0) Sound.koto(Math.min(14, N - 1 - i), .3); at = i;
        v.textContent = r.v; title.textContent = r.title || (r.body ? "What changed" : "No notes were written for this one"); when.textContent = day(r.at); older.disabled = i === N - 1; newer.disabled = i === 0; $("#up-git", main).href = r.url;
        notes.replaceChildren(...markdown(r.body)); if (!r.body) notes.append(el("p", null, "This version came out without notes.")); notes.classList.remove("is-new"); void notes.offsetWidth; notes.classList.add("is-new"); fit();
        const b = v.getBoundingClientRect(); if (b.bottom > 0 && b.top < innerHeight) Scene.hit(b.left + b.width / 2, b.top + b.height / 2, .55);
      }
      range.addEventListener("input", () => show(N - 1 - range.value)); older.addEventListener("click", () => show(at + 1)); newer.addEventListener("click", () => show(at - 1));
      const plain = list.map((r) => r.body.replace(/^###?\s*(.*)$/gm, "").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/[*`]/g, "").split("\n").map((l) => l.replace(/^\s*[-\d.]+\s+/, "").trim()).filter(Boolean));
      function find() {
        const word = q.value.trim().toLowerCase(), found = []; list.forEach((r, i) => { const lines = word ? plain[i].filter((l) => l.toLowerCase().includes(word)) : []; if (!word || lines.length || (r.v + " " + r.title).toLowerCase().includes(word)) found.push([r, i, lines]); });
        rows.replaceChildren(...found.map(([r, i, lines]) => { const li = el("li"), b = el("button", "row"), p = el("p"); b.type = "button"; b.append(el("h3", null, r.v)); if (lines.length) lit(p, lines[0], word); else p.textContent = r.title || plain[i][0] || "No notes"; b.append(p, el("span", null, lines.length > 1 ? `${lines.length} changes` : day(r.at))); b.addEventListener("click", () => show(i, true)); li.append(b); return li; }));
        hits.textContent = word ? (found.length ? `In ${found.length} ${found.length === 1 ? "version" : "versions"}.` : "No version mentions that.") : `${N} versions since ${day(list[N - 1].at)}.`; Scene.refresh();
      }
      q.addEventListener("input", find); find(); const wanted = list.findIndex((r) => r.v === location.hash.slice(2)); show(Math.max(0, wanted));
    },

    about() {
      const big = $$("[data-live]", main); games().then((g) => big.forEach((n) => { n.textContent = n.dataset.live === "visits" ? compact.format(g.visits) + "+" : full.format(g.playing); })).then(fit).catch(() => {});
      const zone = (tz) => { const d = new Date(), f = (z) => new Date(d.toLocaleString("en-US", z ? { timeZone: z } : {})); return (f(tz) - f()) / 36e5; }, h = Math.round(zone(P.timezone) * 2) / 2, n = Math.abs(h), t = `${Math.floor(n) || ""}${n % 1 ? "½" : ""} ${n > 1 ? "hours" : n === 1 ? "hour" : "an hour"}`.trim();
      $("#tz-diff", main).textContent = !h ? "We’re on the same time." : `You’re ${t} ${h > 0 ? "behind" : "ahead of"} me.`;

      /* a tiny console: it reads a few kinds of lines, and runs nothing */
      const out = $("#lu-out", main), input = $("#lu-i", main), past = []; let back = 0; const line = (text, cls) => { out.append(el("p", cls, text)); out.scrollTop = out.scrollHeight; };
      const me = { name: "skyvaint", role: "Fullstack Luau programmer and UI designer", years: 7, from: "Ciudad Real, Spain", tools: ["Luau", "Roblox Studio", "Figma"], making: ["SCORE", "skyvaint utility"], games: P.games.map((g) => g.name), peak: 80000, commissions: true, get time() { return clock(); } };
      const show = (x) => (Array.isArray(x) ? `{ ${x.map((s) => JSON.stringify(s)).join(", ")} }` : String(x));
      function value(src) {
        src = src.trim(); let m; if (/^(["']).*\1$/.test(src)) return src.slice(1, -1); if (/^-?\d+(\.\d+)?$/.test(src)) return +src; if (/^(true|false|nil)$/.test(src)) return src;
        if ((m = src.match(/^#\s*skyvaint\.(\w+)$/))) { const x = me[m[1]]; if (x == null || typeof x === "number") throw `skyvaint.${m[1]} has no length`; return x.length; }
        if ((m = src.match(/^skyvaint\.(\w+)\s*\[\s*(\d+)\s*\]$/))) return Array.isArray(me[m[1]]) ? me[m[1]][m[2] - 1] ?? "nil" : "nil"; if ((m = src.match(/^skyvaint\.(\w+)$/))) { if (!Object.hasOwn(me, m[1])) throw `skyvaint.${m[1]} is nil. Try help()`; return me[m[1]]; }
        if (src === "skyvaint") return "{ " + Object.keys(me).join(", ") + " }"; throw `I can’t read “${src}”. Try help()`;
      }
      function exec(src) {
        src = src.trim().replace(/;$/, ""); if (!src) return; line(src, "is-in"); past.push(src); back = past.length; let m;
        try {
          if (/^help(\(\))?$/.test(src)) line("print(skyvaint)              what you can ask\nprint(skyvaint.role)         one thing\nprint(#skyvaint.games)       how many\nfor k, v in skyvaint do print(k, v) end\nskyvaint:wave()              hello\nskyvaint:hire()              how to work with me\nclear()");
          else if (/^clear\(\)$/.test(src)) out.replaceChildren(); else if (/^for\s+(\w+)\s*,\s*(\w+)\s+in\s+(pairs\()?\s*skyvaint\s*\)?\s+do\s+print\(\s*\1\s*,\s*\2\s*\)\s+end$/.test(src)) for (const k in me) line(`${k}  ${show(me[k])}`);
          else if (/^skyvaint:wave\(\)$/.test(src)) { line("hello :)"); Sound.don(.7); const r = out.getBoundingClientRect(); Scene.hit(r.left + r.width * .5, r.top + r.height * .5, 1.8); Scene.rush(.4); }
          else if (/^skyvaint:hire\(\)$/.test(src)) { line("Send the form on my portfolio, or message @skyvaint on Discord."); const p = el("p"), a = el("a", null, "Open the form"); a.href = "/#commission"; p.append(a); out.append(p); out.scrollTop = out.scrollHeight; }
          else if ((m = src.match(/^print\s*\((.*)\)$/))) line(m[1].trim() ? m[1].split(/,(?=(?:[^"']*["'][^"']*["'])*[^"']*$)/).map((x) => show(value(x))).join("  ") : ""); else line(show(value(src)));
        } catch (e) { line(String(e.message || e), "is-bad"); }
      }
      $("#lu-form", main).addEventListener("submit", (e) => { e.preventDefault(); exec(input.value); input.value = ""; });
      input.addEventListener("keydown", (e) => { if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return; e.preventDefault(); back = clamp(back + (e.key === "ArrowUp" ? -1 : 1), 0, past.length); input.value = past[back] || ""; });
      $("#lu-chips", main).append(...["skyvaint.role", "skyvaint.making", "#skyvaint.games", "skyvaint.time", "skyvaint:wave()", "help()"].map((c) => button(c, () => exec(/^(skyvaint\.|#)/.test(c) ? `print(${c})` : c)))); line("skyvaint, ready. Type help() if you’re lost.");
    },

    profiles() {
      const id = P.robloxUserId, D = P.discordProfile, since = (d) => String(new Date(d).getFullYear()), num = (n) => (n > 9999 ? compact : full).format(n);
      const list = [
        { site: "Discord", pic: "/assets/discord/avatar.webp", name: D.globalName, handle: D.username, about: D.about, url: P.contact.discord.url, async more() { const u = (await get(`https://japi.rest/discord/v1/user/${D.id}`)).data; return { name: u.global_name || D.globalName, handle: u.username }; } },
        { site: "Roblox", pic: "/assets/brand/avatar.webp", name: "skyvaint", handle: "skyvaint", about: "The games I made and worked on, and my avatar.", url: P.contact.roblox.url, async more() { const [u, a, b, t] = await Promise.all([get(`https://users.roproxy.com/v1/users/${id}`), get(`https://friends.roproxy.com/v1/users/${id}/followers/count`), get(`https://friends.roproxy.com/v1/users/${id}/friends/count`).catch(() => null), get(`https://thumbnails.roproxy.com/v1/users/avatar?userIds=${id}&size=420x420&format=Png`).catch(() => null)]); return { name: u.displayName, handle: u.name, pic: t?.data?.[0]?.imageUrl, facts: [["followers", num(a.count)], ...(b ? [["friends", num(b.count)]] : []), ["joined", since(u.created)]] }; } },
        { site: "GitHub", pic: "/assets/brand/favicon.png", name: "skyvaint", handle: "skyvaint", about: "The code of skyvaint utility and of this site.", url: "https://github.com/skyvaint", async more() { const [u, r] = await Promise.all([get("https://api.github.com/users/skyvaint"), releases().catch(() => [])]); return { pic: u.avatar_url, facts: [["public projects", num(u.public_repos)], ...(r.length ? [["versions out", num(r.length)], ["newest", r[0].v]] : [])] }; } },
        { site: "X", pic: "/assets/brand/avatar-headshot.webp", name: "skyvaint", handle: "skyvaint", about: "Posts about what I’m making.", url: P.contact.x.url },
      ];
      const pic = $(".pf-pic", main), show = dissolver($("canvas", pic)), buttons = list.map((p, i) => button(p.site, () => open(i))); $(".pf-list", main).append(...buttons); let at = -1;
      function paint(p) { $("#pf-name", main).textContent = p.name; $("#pf-handle", main).textContent = `@${p.handle}`; $("#pf-about", main).textContent = p.about; $("#pf-facts", main).replaceChildren(...(p.facts || []).map(([k, v]) => { const d = el("div"); d.append(el("dt", null, k), el("dd", null, v)); return d; })); $("#pf-open", main).href = p.url; $("#pf-open span", main).textContent = `Open ${p.site}`; }
      function open(i) { i %= list.length; if (i === at) return; at = i; const p = list[i]; press(buttons, i); paint(p); show(p.pic); if (p.more && !p.asked) { p.asked = true; p.more().then((m) => { for (const k in m) if (m[k]) p[k] = m[k]; if (at === i && pic.isConnected) { paint(p); if (m.pic) show(m.pic); } }).catch(() => { p.asked = false; }); } }
      pic.addEventListener("click", () => open(at + 1)); $("#pf-copy", main).addEventListener("click", (e) => copy(list[at].handle, e.currentTarget));
      pic.addEventListener("pointermove", (e) => { if (FX.motionOff() || e.pointerType === "touch") return; const r = pic.getBoundingClientRect(); pic.style.setProperty("--ry", ((e.clientX - r.left) / r.width - .5) * 22 + "deg"); pic.style.setProperty("--rx", (.5 - (e.clientY - r.top) / r.height) * 18 + "deg"); }); pic.addEventListener("pointerleave", () => { pic.style.removeProperty("--rx"); pic.style.removeProperty("--ry"); });
      open(0);
    },

    links() {
      const all = [
        ["Me", "Portfolio", "https://skyvaint.com/"], ["Me", "Discord server", DISCORD], ["Me", "Discord profile", P.contact.discord.url], ["Me", "Roblox profile", P.contact.roblox.url], ["Me", "X", P.contact.x.url], ["Me", "GitHub", "https://github.com/skyvaint"], ["Me", "Ace’s portfolio", "https://portfolio.devace.net/"],
        ["The app", "About the app", "https://skyvaint.com/dev/utility/"], ["The app", "Newest version", REPO + "/releases/latest"], ["The app", "All versions", REPO + "/releases"], ["The app", "The code", REPO],
        ...P.games.map((g) => ["Games", g.name, `https://www.roblox.com/games/${g.placeId}`]),
        ["Luau", "Roblox docs", "https://create.roblox.com/docs"], ["Luau", "Luau", "https://luau.org/"], ["Luau", "Luau style guide", "https://roblox.github.io/lua-style-guide/"], ["Luau", "ProfileStore", "https://madstudioroblox.github.io/ProfileStore/"], ["Luau", "RbxUtil", "https://sleitnick.github.io/RbxUtil/"], ["Luau", "Selene", "https://kampfkarren.github.io/selene/"], ["Luau", "Lune", "https://lune-org.github.io/docs"],
      ];
      const kinds = ["All", ...new Set(all.map((l) => l[0]))], q = $("#lk-q", main), list = $("#lk-list", main); let kind = 0;
      const buttons = kinds.map((k, i) => { const b = button(k, () => { kind = i; draw(); }); b.append(el("small", null, i ? all.filter((l) => l[0] === k).length : all.length)); return b; }); $("#lk-filters", main).append(...buttons);
      const rows = all.map(([k, name, url]) => { const li = el("li", "row"), a = el("a"), u = new URL(url), b = el("button", "link"); a.href = u.origin === location.origin || u.hostname === "skyvaint.com" ? u.pathname : url; if (!a.getAttribute("href").startsWith("/")) { a.target = "_blank"; a.rel = "noopener noreferrer"; } a.append(el("h3", null, name)); b.type = "button"; b.append(el("span", null, "Copy")); b.setAttribute("aria-label", `Copy the link to ${name}`); b.addEventListener("click", () => copy(url, b)); li.append(a, el("p", null, url.replace(/^https:\/\/(www\.)?/, "").replace(/\/$/, "")), b); return { li, k, text: (name + url).toLowerCase() }; }); list.append(...rows.map((r) => r.li));
      function draw() { press(buttons, kind); const word = q.value.trim().toLowerCase(); let n = 0; rows.forEach((r) => { const on = (!kind || r.k === kinds[kind]) && r.text.includes(word); r.li.hidden = !on; n += on; }); $("#lk-none", main).hidden = n > 0; Scene.refresh(); }
      q.addEventListener("input", draw); draw();
    },

    faq() {
      const q = $("#fq-q", main), items = $$(".fq details", main), hits = $("#fq-hits", main); let t;
      const words = (d) => d.textContent.toLowerCase();
      q.addEventListener("input", () => { const list = q.value.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2 && !/^(the|and|for|you|how|what|does|can|why|are|is|it|do|my|with)$/.test(w)); let n = 0; items.forEach((d) => { const on = !list.length || list.every((w) => words(d).includes(w.replace(/(ing|s)$/, ""))); d.hidden = !on; d.open = on && list.length > 0; n += on; }); $$(".fq-group", main).forEach((g) => { g.hidden = !$("details:not([hidden])", g); }); $("#fq-none", main).hidden = n > 0; hits.textContent = !list.length ? "Type a word, or scroll." : n ? `${n} ${n === 1 ? "answer" : "answers"}. Press Enter to read.` : "No answer has that word."; clearTimeout(t); t = setTimeout(() => Scene.refresh(), 500); });
      q.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); travel("#answers"); } });
      items.forEach((d) => d.addEventListener("toggle", () => setTimeout(() => Scene.refresh(), 500)));
    },
  };

  /* --------------------------------------------------------- release notes as text */
  function inline(into, text) { text.split(/(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\(https:\/\/[^)\s]+\))/).forEach((p) => { let m; if (/^\*\*/.test(p)) into.append(el("strong", null, p.slice(2, -2))); else if (/^`/.test(p)) into.append(el("code", null, p.slice(1, -1))); else if ((m = p.match(/^\[(.+)\]\((.+)\)$/))) { const a = el("a", null, m[1]); a.href = m[2]; a.target = "_blank"; a.rel = "noopener noreferrer"; into.append(a); } else into.append(p); }); }
  function markdown(src) {
    const out = []; let sec, ul, last; const section = (t) => { sec = el("section"); sec.style.setProperty("--i", out.length); if (t) sec.append(el("h3", null, t.replace(/[*`]/g, ""))); out.push(sec); ul = last = null; };
    for (const l of src.split("\n")) { const h = l.match(/^#{1,4}\s+(.*)/), li = l.match(/^(\s*)(?:[-*]|\d+\.)\s+(.*)/); if (h) section(h[1]); else if (!l.trim()) { ul = null; } else { if (!sec) section(); if (li) { const n = el("li"); inline(n, li[2]); if (li[1].length > 1 && last) { let sub = $("ul", last); if (!sub) last.append(sub = el("ul")); sub.append(n); } else { if (!ul) sec.append(ul = el("ul")); ul.append(n); last = n; } } else { const p = el("p"); inline(p, l.trim()); sec.append(p); ul = null; } } }
    return out;
  }
  function lit(into, text, word) { const i = text.toLowerCase().indexOf(word); if (i < 0) { into.textContent = text; return; } into.append(text.slice(0, i), el("mark", null, text.slice(i, i + word.length)), text.slice(i + word.length)); }

  /* ------------- a picture that crumbles into squares, blows away and lets the next one form */
  function dissolver(c) {
    const x = c.getContext("2d"), G = 44, bits = Array.from({ length: G * G }, () => [Math.random(), Math.random(), Math.random()]); let now = null, run = 0;
    const load = (src) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
    const size = () => { const w = Math.round(c.clientWidth * Math.min(2, devicePixelRatio || 1)); if (c.width !== w) { c.width = w; c.height = w; } return w; };
    function draw(img, p, see = 1) { // p: 0 = whole, 1 = gone
      if (!img) return; const W = c.width, S = W / 1.6, o = (W - S) / 2, s = Math.min(img.naturalWidth, img.naturalHeight), sx = (img.naturalWidth - s) / 2, sy = (img.naturalHeight - s) / 2; if (p <= 0) { x.globalAlpha = see; x.drawImage(img, sx, sy, s, s, o, o, S, S); x.globalAlpha = 1; return; }
      const q = S / G, sq = s / G; for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) { const b = bits[j * G + i], t = clamp((p * 1.75 - (1 - i / G) * .45 - b[0] * .3)); if (t >= 1) continue; const e = t * t, a = b[1] * TAU + e * 3, k = q * (1 - e * .75) + .6; x.globalAlpha = 1 - t; x.drawImage(img, sx + i * sq, sy + j * sq, sq, sq, o + i * q + (Math.cos(a) * .12 + .2) * W * e, o + j * q + (Math.sin(a) * .14 - .12 * b[2]) * W * e, k, k); } x.globalAlpha = 1;
    }
    life.on(window, "resize", () => { size(); x.clearRect(0, 0, c.width, c.height); draw(now, 0); }); life.end(() => run++);
    return async (src) => { const me = ++run, next = await load(src); if (me !== run || !next) return; const old = now; now = next; size(); const t0 = performance.now(), ms = FX.motionOff() ? 1 : FX.perf() ? 260 : 950; requestAnimationFrame(function go(t) { if (me !== run) return; const p = clamp((t - t0) / ms); x.clearRect(0, 0, c.width, c.height); if (FX.perf()) { draw(p < 1 ? old : next, 0); if (p < 1) draw(next, 0, p); else return; requestAnimationFrame(go); return; } draw(old, p * 1.15 + .01); draw(next, old || ms > 1 ? clamp(1.12 - p * 1.12) : 0); if (p < 1) requestAnimationFrame(go); }); };
  }

  /* =============================================================== every page */
  const revealer = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { revealer.unobserve(e.target); e.target.classList.add("in"); } }, { threshold: .12, rootMargin: "0px 0px -5% 0px" });
  function begin() {
    Object.assign(Scene.spin, { va: 0, vb: 0, b: 0, to: null, drift: main.dataset.page === "utility" ? .12 : 0 });
    $$("[data-rise]", main).forEach((n) => { const text = n.textContent; n.setAttribute("aria-label", text); n.textContent = ""; text.split(" ").forEach((w, i) => { const s = el("span", "word", w); s.style.setProperty("--i", i); s.setAttribute("aria-hidden", "true"); n.append(s, " "); }); revealer.observe(n); });
    FX.pictures(); clocks(); life.every(1000, clocks); fillReleases(main); pages[main.dataset.page]?.(); fit();
  }

  let last = null; addEventListener("pointerdown", (e) => { last = { x: e.clientX, y: e.clientY, t: performance.now() }; }, true);
  const from = () => (last && performance.now() - last.t < 1500 ? { x: last.x, y: last.y } : {});
  function travel(hash) { const n = $(hash, main); if (!n) return; const y = scrollY + n.getBoundingClientRect().top; if (Math.abs(y - scrollY) < innerHeight * .4) { n.scrollIntoView({ behavior: "smooth" }); return; } Mesh.go(() => { n.scrollIntoView({ behavior: "instant" }); n.tabIndex = -1; n.focus({ preventScroll: true }); }, { ...from(), from: Scene.colours, to: Scene.coloursAt(n) }); }

  /* going to another dev page */
  const store = new Map(), read = (path) => { if (!store.has(path)) { const p = fetch(path).then((r) => { if (!r.ok) throw new Error(r.status); return r.text(); }).then((t) => new DOMParser().parseFromString(t, "text/html")); p.catch(() => store.delete(path)); store.set(path, p); } return store.get(path); };
  let going = 0;
  async function visit(url, { push = true, y = 0 } = {}) {
    const me = ++going; let doc; try { doc = await read(url.pathname); } catch { location.href = url.href; return; } if (me !== going) return; const next = $("#main", doc); if (!next) { location.href = url.href; return; }
    if (push) { history.replaceState({ y: scrollY }, ""); history.pushState({ y: 0 }, "", url.pathname + url.hash); }
    Mesh.go(() => {
      if (me !== going) return; ends.forEach((f) => f()); ends = []; document.title = doc.title; $('meta[name="description"]').content = $('meta[name="description"]', doc).content; $('link[rel="canonical"]').href = $('link[rel="canonical"]', doc).href;
      main.dataset.page = next.dataset.page; main.replaceChildren(...[...next.childNodes].map((n) => document.importNode(n, true)));
      $$("#navigation a").forEach((a) => { const on = a.getAttribute("href") === url.pathname; a.classList.toggle("is-active", on); on ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"); });
      begin(); const spot = url.hash && $(`[id="${CSS.escape(url.hash.slice(1))}"]`, main); if (spot?.tagName === "DETAILS") spot.open = true; if (spot) spot.scrollIntoView({ behavior: "instant" }); else scrollTo({ top: y, behavior: "instant" }); main.tabIndex = -1; main.focus({ preventScroll: true });
    }, { ...from(), from: Scene.colours, to: Scene.coloursAt(next) });
  }
  const inside = (a) => { if (!a || a.target === "_blank" || a.hasAttribute("download")) return null; const u = new URL(a.href, location.href); return u.origin === location.origin && /^\/dev\/([a-z]+\/)?$/.test(u.pathname) ? u : null; };
  document.addEventListener("click", (e) => { const a = e.target.closest("a"), u = inside(a); if (!u || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || a.classList.contains("skip")) return; e.preventDefault(); if (u.pathname !== location.pathname) visit(u); else if (u.hash) travel(u.hash); else scrollTo({ top: 0, behavior: "smooth" }); });
  for (const type of ["pointerover", "focusin"]) document.addEventListener(type, (e) => { const u = inside(e.target.closest?.("a")); if (u && u.pathname !== location.pathname) read(u.pathname).catch(() => {}); });
  history.scrollRestoration = "manual"; let here = location.pathname; addEventListener("popstate", (e) => { if (location.pathname === here && !e.state) return; visit(new URL(location.href), { push: false, y: e.state?.y || 0 }); });
  let sT; addEventListener("scroll", () => { clearTimeout(sT); sT = setTimeout(() => { here = location.pathname; history.replaceState({ y: scrollY }, ""); }, 150); }, { passive: true });

  /* menu on small screens, motion switch */
  const toggle = $(".nav-toggle"), nav = $("#navigation"), menu = (on) => { nav.classList.toggle("is-open", on); toggle.setAttribute("aria-expanded", String(on)); toggle.textContent = on ? "Close" : "Menu"; };
  toggle.addEventListener("click", () => menu(!nav.classList.contains("is-open"))); nav.addEventListener("click", (e) => { if (e.target.closest("a")) menu(false); }); document.addEventListener("keydown", (e) => { if (e.key === "Escape" && nav.classList.contains("is-open")) { menu(false); toggle.focus(); } });
  const motion = $(".motion-toggle"), pause = (off, save = true) => { root.classList.toggle("motion-paused", off); FX.sync(); motion.setAttribute("aria-pressed", String(off)); motion.textContent = off ? "Resume motion" : "Pause motion"; if (save) localStorage.setItem("sky-motion", off ? "off" : "on"); requestAnimationFrame(fit); };
  motion.addEventListener("click", () => { pause(motion.getAttribute("aria-pressed") === "false"); motion.scrollIntoView({ block: "end", behavior: "instant" }); }); if (localStorage.getItem("sky-motion") === "off") pause(true, false);
  /* sound: wooden blocks on every button, a drum when you hit the scene */
  main.addEventListener("click", (e) => { const b = e.target.closest("button, summary, a, .tour-screen, .pf-pic"); if (b) { if (!inside(b.closest("a")) && b.id !== "rx" && b.id !== "tw-play") Sound.clack(); } else if (e.target.closest("[data-grab]") && !root.classList.contains("is-turning")) Sound.don(.6); });
  $("#year").textContent = new Date().getFullYear();

  begin(); const y0 = history.state?.y; if (location.hash) { const n = document.getElementById(location.hash.slice(1)); if (n) { if (n.tagName === "DETAILS") n.open = true; requestAnimationFrame(() => n.scrollIntoView()); } } else if (y0) requestAnimationFrame(() => scrollTo({ top: y0, behavior: "instant" }));
})();
