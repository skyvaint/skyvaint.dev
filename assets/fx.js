"use strict";
/* ==========================================================================
   Small shared pieces: how much may move, performance mode, the cursor,
   magnetic buttons.

   The page is always in one of three states:
     live               the 3D scene, the drawn page switches, the melting clips
     performance mode   html.perf: pictures of the scene instead (assets/still/),
                        short and simple motion, one clip at a time, and no work for
                        the graphics card
     motion off         html.still: nothing moves (a system setting, or the button in
                        the footer)
   html.static is set in the last two. The first guess about a device is made in the
   <head> of every page, before anything loads. scene.js measures it after that.
   ========================================================================== */
window.FX = (() => {
  const root = document.documentElement, has = (c) => root.classList.contains(c), $ = (s) => document.querySelector(s);
  const reduced = matchMedia("(prefers-reduced-motion: reduce)"), fine = matchMedia("(hover: hover) and (pointer: fine)");
  const motionOff = () => reduced.matches || has("motion-paused"), perf = () => has("perf"), live = () => !motionOff() && !perf();
  function sync() {
    root.classList.toggle("still", motionOff()); root.classList.toggle("static", !live()); root.classList.toggle("has-cursor", fine.matches && !perf());
    pictures(); document.dispatchEvent(new Event("sky:motion"));
  }
  for (const q of [reduced, fine]) q.addEventListener?.("change", sync);

  /* Pictures of the scene, for when it isn't running. They only load once they are about to be seen */
  const PICTURES = new Set("fighter goku ball avatar knot panels city gem plane saturn helix chain ask".split(" ")), folder = new URL("still/", document.currentScript.src).href;
  const add = (n, name) => { const i = new Image(); i.loading = "lazy"; i.decoding = "async"; i.alt = ""; i.src = `${folder}${name}.webp`; n.append(i); };
  function pictures() {
    if (!live()) for (const n of document.querySelectorAll("[data-shape]")) {
      if (!PICTURES.has(n.dataset.shape) || n.querySelector("img")) continue;
      add(n, n.dataset.shape);
    }
    const core = $("[data-core]"); if (!live() && core && !core.firstChild) add(core, "hole");
  }
  document.addEventListener("DOMContentLoaded", pictures); // the parts that site.js and dev.js have built by then

  /* ------------------------------------------------------- performance mode
     Remembered as "on" or "off" when somebody picked it by hand, which always wins, or as "slow:<until>"
     when the device itself turned out to be slow. After that time the scene gets another try. */
  const KEY = "sky:performance", DAY = 864e5, SLOW = "This device looked slow, so performance mode is on.", button = $(".perf-btn"), note = $(".perf-note"); let hide;
  const saved = () => { try { return localStorage.getItem(KEY) || ""; } catch { return ""; } }, save = (v) => { try { localStorage.setItem(KEY, v); } catch {} };
  const show = () => { button.setAttribute("aria-pressed", String(perf())); button.querySelector("b").textContent = perf() ? "on" : "off"; };
  const say = (text) => { note.textContent = text; note.classList.add("on"); clearTimeout(hide); hide = setTimeout(() => note.classList.remove("on"), 6500); };
  const set = (on) => { root.classList.toggle("perf", on); show(); sync(); };
  button.addEventListener("click", () => { const on = !perf(); save(on ? "on" : "off"); set(on); say(on ? "Performance mode is on. The 3D effects are off." : "The 3D effects are back on."); });
  /* too slow for the scene: changes the page over and remembers it for that many days, unless this visitor wants the effects anyway */
  function slow(days) { if (saved() === "off") return false; if (!perf()) { save("slow:" + Math.round(Date.now() + days * DAY)); set(true); say(SLOW); } return true; }
  /* no 3D graphics in this browser at all, so there is nothing to choose */
  function none() { root.classList.add("no-gl"); set(true); }
  if (perf() && !saved()) { save("slow:" + (Date.now() + 14 * DAY)); say(SLOW); }
  show(); sync();
  let small = false; const shrink = () => { const s = scrollY > 140; if (s !== small) button.classList.toggle("is-small", small = s); }; addEventListener("scroll", shrink, { passive: true }); shrink();

  /* ----------------------------------------------------- cursor and magnets */
  const cursor = $(".cursor"), label = cursor.querySelector("b"), at = { x: -99, y: -99 }, dot = { x: -99, y: -99 }; let running = false, pull = null;
  function follow() {
    dot.x += (at.x - dot.x) * .35; dot.y += (at.y - dot.y) * .35; cursor.style.transform = `translate3d(${dot.x}px, ${dot.y}px, 0)`;
    if (Math.abs(at.x - dot.x) + Math.abs(at.y - dot.y) > .1) requestAnimationFrame(follow); else running = false;
  }
  addEventListener("pointermove", (e) => {
    if (e.pointerType === "touch" || perf()) return; if (at.x < 0) { dot.x = e.clientX; dot.y = e.clientY; } at.x = e.clientX; at.y = e.clientY; if (!running) { running = true; requestAnimationFrame(follow); }
    if (pull && live()) { const r = pull.getBoundingClientRect(); pull.style.translate = `${((e.clientX - r.left) / r.width - .5) * 12}px ${((e.clientY - r.top) / r.height - .5) * 10}px`; }
  }, { passive: true });
  document.addEventListener("pointerover", (e) => {
    const n = e.target.closest("a, button, summary, select, input, textarea, [data-cursor], [role=button]"), text = e.target.closest("input, select, textarea");
    cursor.classList.toggle("is-hover", !!n && !text); cursor.classList.toggle("is-text", !!text); label.textContent = n?.dataset.cursor || "";
    const b = e.target.closest(".btn"); if (b !== pull) { if (pull) pull.style.translate = ""; pull = e.pointerType === "touch" ? null : b; }
  });
  // an opened picture (a dialog) lies above everything else on the page, so the cursor moves up there with it
  if (cursor.showPopover) { cursor.popover = "manual"; const raise = () => { if (cursor.matches(":popover-open")) cursor.hidePopover(); if (document.querySelector("dialog[open]")) cursor.showPopover(); }; for (const d of document.querySelectorAll("dialog")) new MutationObserver(raise).observe(d, { attributeFilter: ["open"] }); }
  document.addEventListener("mouseleave", () => { at.x = at.y = dot.x = dot.y = -99; cursor.style.transform = "translate3d(-99px,-99px,0)"; });
  addEventListener("pointerdown", () => cursor.classList.add("is-down")); addEventListener("pointerup", () => cursor.classList.remove("is-down"));

  return { motionOff, perf, live, sync, slow, none, pictures };
})();
