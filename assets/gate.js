"use strict";
/* ==========================================================================
   The entrance, and the way between the portfolio and the dev grounds.

   At skyvaint.com a visitor first picks PORTFOLIO or DEV GROUNDS. Both fighters
   are there, one in the light and one in the dark. The light goes back and forth
   between them through the black hole, or to the one you point at.
   Links to a section (/#pricing), /?for=... and the back button skip it.

   Going from one place to the other: the call, a scene that ends on one flat
   colour (assets/mesh.js), and the other page opens out of that colour on the
   drum. The small script in each page's <head> holds the colour until that page
   is ready (html.is-veiled, data-act).
   ========================================================================== */
window.Gate = (() => {
  const root = document.documentElement, $ = (s) => document.querySelector(s), gate = $("#gate"), inDev = document.body.classList.contains("dev"), wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const PLACES = { work: { act: "blue", colours: "hero" }, dev: { act: "kame", colours: "saturn" } }; // a blue blast into the portfolio, a pink one into the dev grounds
  let last = null, leaving = false; addEventListener("pointerdown", (e) => { last = { x: e.clientX, y: e.clientY, t: performance.now() }; }, true);
  const from = () => (last && performance.now() - last.t < 1500 ? { x: last.x, y: last.y } : {});

  /* ------------------------------------------------------- to the other place */
  async function leave(href, place) {
    if (leaving) return; leaving = true; const { act, colours } = PLACES[place]; prepare(new URL(href));
    const pack = () => { try { sessionStorage.setItem("sky-arrive", JSON.stringify({ act, t: Date.now() })); } catch {} };
    if (FX.motionOff()) { pack(); location.href = href; return; }
    Mesh.go(() => {}, { ...from(), act, from: Scene.colours, to: Scene.coloursOf(colours), stay: true }); // the hit waits for the other side
    await wait(Mesh.IN[act] - 25); root.dataset.act = act; root.classList.add("is-veiled"); await wait(25); pack(); location.href = href;
  }
  // the script in <head> and style.css open the page by themselves; this adds the hit, and the wave once the scene is up
  async function arrive() {
    try { sessionStorage.removeItem("sky-arrive"); } catch {} if (FX.motionOff()) return; Sound.start(); Sound.hit(); if (!FX.live()) return;
    for (const end = performance.now() + 2600; !Scene.ready && performance.now() < end;) await wait(16); Scene.hit(innerWidth / 2, innerHeight / 2, 1.6);
  }
  if (root.classList.contains("is-veiled")) arrive();
  addEventListener("pageshow", (e) => { if (!e.persisted) return; leaving = false; root.classList.remove("is-veiled", "is-opening"); Mesh.clear(); }); // the back button brings the old page back as it was

  const other = (a) => { if (!a || a.target === "_blank" || a.hasAttribute("download")) return null; const u = new URL(a.href, location.href); if (u.origin !== location.origin) return null; const dev = /^\/dev(\/|$)/.test(u.pathname); return dev !== inDev && (dev || /^\/(index\.html)?$/.test(u.pathname)) ? u : null; };
  addEventListener("click", (e) => { const a = e.target.closest?.("a"), u = other(a); if (!u || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); e.stopPropagation(); leave(u.href, inDev ? "work" : "dev"); }, true);
  // Pointing at a link to the other place already fetches that page and what only it needs. (Starting the whole page in the background was slower)
  const asked = new Set(), ver = new URL(document.currentScript.src).search, OWN = inDev ? ["portfolio.js", "assets/site.js"] : ["assets/dev.css", "assets/dev.js"];
  function prepare(u) {
    if (!u || asked.has(u.pathname)) return; asked.add(u.pathname);
    for (const href of [u.pathname, ...OWN.map((f) => "/" + f + ver), `/assets/acts/beam-${PLACES[inDev ? "work" : "dev"].act}.webp`]) { const l = document.createElement("link"); l.rel = "prefetch"; l.href = href; document.head.append(l); }
  }
  for (const type of ["pointerover", "pointerdown", "focusin"]) document.addEventListener(type, (e) => prepare(other(e.target.closest?.("a"))));

  /* ------------------------------------------------------------ the entrance */
  if (!gate || !root.classList.contains("has-gate")) return { leave };
  const doors = [$("#door-work"), $("#door-dev")]; let side = null, shown = -1, turn = 0, timer = 0;
  const light = (i, loud = .5) => { if (i >= 0 && i !== shown) Sound.play("aura", { arg: i, gain: loud, gap: 90 }); doors.forEach((d, k) => d.classList.toggle("is-lit", k === i)); gate.dataset.side = i < 0 ? "" : i; Scene.steer = i < 0 ? .5 : i; shown = i; };
  const choose = (i) => { if (leaving) return; clearTimeout(timer); if (side === i && shown === i) return; side = i; light(i); };
  const drift = (ms) => { clearTimeout(timer); side = null; timer = setTimeout(() => { light(turn++ % 2, .22); drift(3600); }, ms); }; // nobody is choosing: it goes back and forth by itself
  light(-1); drift(1700);
  doors.forEach((d, i) => {
    d.addEventListener("pointerenter", (e) => { if (e.pointerType !== "touch") { turn = i + 1; choose(i); } }); d.addEventListener("pointerdown", () => choose(i));
    d.addEventListener("focus", () => { if (d.matches(":focus-visible")) { turn = i + 1; choose(i); } });
    d.addEventListener("keydown", (e) => { const k = { ArrowLeft: 0, ArrowUp: 0, ArrowRight: 1, ArrowDown: 1 }[e.key]; if (k != null) { e.preventDefault(); doors[k].focus(); choose(k); } });
  });
  document.addEventListener("pointerleave", () => { if (!leaving && gate.isConnected) drift(1600); });
  document.addEventListener("keydown", (e) => { if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && root.classList.contains("has-gate") && !doors.includes(document.activeElement)) doors[e.key === "ArrowLeft" ? 0 : 1].focus(); });
  addEventListener("load", () => setTimeout(() => prepare(new URL("/dev/", location.href)), 2500));

  doors[0].addEventListener("click", (e) => {
    e.preventDefault(); e.stopPropagation(); if (leaving) return; leaving = true; clearTimeout(timer);
    Mesh.go(() => {
      root.classList.remove("has-gate"); gate.remove(); Scene.steer = null; leaving = false; scrollTo({ top: 0, behavior: "instant" }); Scene.refresh(); document.dispatchEvent(new Event("sky:enter"));
      const main = $("#main"); main.tabIndex = -1; main.focus({ preventScroll: true });
    }, { ...from(), act: "blue", from: Scene.colours, to: Scene.coloursOf("hero") });
  });
  return { leave };
})();
