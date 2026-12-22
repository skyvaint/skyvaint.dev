"use strict";
/* ==========================================================================
   Small shared pieces: whether motion is allowed, the cursor, magnetic buttons.
   ========================================================================== */
window.FX = (() => {
  const root = document.documentElement, reduced = matchMedia("(prefers-reduced-motion: reduce)"), fine = matchMedia("(hover: hover) and (pointer: fine)");
  const motionOff = () => reduced.matches || root.classList.contains("motion-paused") || root.classList.contains("no-gl");
  /* "static" turns the live page into a plain black and white one */
  const syncStatic = () => root.classList.toggle("static", motionOff());
  syncStatic(); reduced.addEventListener?.("change", () => { syncStatic(); document.dispatchEvent(new Event("sky:motion")); });

  const cursor = document.querySelector(".cursor"), label = cursor.querySelector("b"), at = { x: -99, y: -99 }, dot = { x: -99, y: -99 }; let running = false, pull = null;
  const useCursor = () => root.classList.toggle("has-cursor", fine.matches); useCursor(); fine.addEventListener?.("change", useCursor);
  function follow() {
    dot.x += (at.x - dot.x) * .35; dot.y += (at.y - dot.y) * .35; cursor.style.transform = `translate3d(${dot.x}px, ${dot.y}px, 0)`;
    if (Math.abs(at.x - dot.x) + Math.abs(at.y - dot.y) > .1) requestAnimationFrame(follow); else running = false;
  }
  addEventListener("pointermove", (e) => {
    if (e.pointerType === "touch") return; if (at.x < 0) { dot.x = e.clientX; dot.y = e.clientY; } at.x = e.clientX; at.y = e.clientY; if (!running) { running = true; requestAnimationFrame(follow); }
    if (pull && !motionOff()) { const r = pull.getBoundingClientRect(); pull.style.translate = `${((e.clientX - r.left) / r.width - .5) * 12}px ${((e.clientY - r.top) / r.height - .5) * 10}px`; }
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

  return { motionOff, syncStatic };
})();
