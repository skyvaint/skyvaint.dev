/* Gudinland. On the shelf: remembers where you stopped. In the reader: pages from right to left, or one long scroll.
   Without this file the reader is still a plain page with every image under each other. */
(function () {
  "use strict";
  const $ = (s) => document.querySelector(s), root = document.documentElement, body = document.body;
  const store = { get(k) { try { return localStorage.getItem("gud:" + k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem("gud:" + k, v); } catch (e) {} } };

  if (!body.classList.contains("rd")) {
    const at = store.get("last"), n = at && at.split("/"), link = $("[data-resume]");
    if (n && +n[1] > 0 && link && document.querySelector('[data-scan="' + (+n[0]) + '"]')) { link.href = "/gudinland/" + (+n[0]) + "/#" + (+n[1]); link.querySelector("span").textContent = "Continue scan " + (+n[0]) + ", page " + (+n[1]); }
    return;
  }

  const stage = $("#stage"), pages = [...stage.querySelectorAll("img")], last = pages.length - 1, scan = body.dataset.scan;
  const nav = $("#rd-nav"), range = $("#rd-range"), count = $("#rd-count"), next = $("#rd-next"), prev = $("#rd-prev"), mode = $("#rd-mode"), full = $("#rd-full");
  let at = Math.min(last, Math.max(0, parseInt(location.hash.slice(1), 10) || 0)), paged = store.get("mode") ? store.get("mode") === "pages" : innerWidth >= 760, done = false;

  // the cover stands alone, then 1 and 2, 3 and 4 ... share the screen when there is room for two
  const two = () => stage.clientWidth / stage.clientHeight > 1.25;
  const spread = (p) => { if (!two() || p === 0) return [p]; const a = p % 2 ? p : p - 1; return a + 1 <= last ? [a, a + 1] : [a]; };
  const load = (p) => { if (pages[p]) pages[p].loading = "eager"; };
  const label = (s) => (s.length > 1 ? s[0] + "–" + s[1] : s[0] === 0 ? "Cover" : String(s[0])) + " / " + last;

  function show(p, way) {
    done = p > last; body.classList.toggle("is-done", done); at = Math.min(last, Math.max(0, p));
    const s = spread(at); at = s[0]; stage.classList.toggle("is-two", s.length > 1); stage.style.setProperty("--from", (way || 0) * -26 + "px");
    pages.forEach((im, i) => { im.classList.toggle("is-on", s.includes(i)); im.classList.toggle("is-right", i === s[0]); im.classList.toggle("is-left", i === s[1]); });
    [...s, s[s.length - 1] + 1, s[s.length - 1] + 2, s[0] - 1].forEach(load);
    range.value = at; count.textContent = done ? "End" : label(s); prev.disabled = at === 0 && !done; next.disabled = done; keep(at);
  }
  function keep(p) { store.set("last", scan + "/" + p); if (location.hash !== "#" + p) history.replaceState(null, "", p ? "#" + p : location.pathname); }
  const go = (d) => { if (done) { if (d < 0) show(last, -1); return; } const s = spread(at); show(d > 0 ? s[s.length - 1] + 1 : s[0] - 1, d); };

  function set(to, first) {
    paged = to; if (!first) store.set("mode", to ? "pages" : "scroll"); root.classList.toggle("is-pages", to); nav.hidden = !to; mode.textContent = to ? "Scroll" : "Pages"; body.classList.remove("is-done");
    if (to) { scrollTo(0, 0); show(at); } else if (at) { pages.slice(0, at + 1).forEach((im, i) => load(i)); pages[at].scrollIntoView(); }
  }

  mode.hidden = false; mode.onclick = () => set(!paged);
  if (document.fullscreenEnabled) { full.hidden = false; full.onclick = () => (document.fullscreenElement ? document.exitFullscreen() : root.requestFullscreen()); document.addEventListener("fullscreenchange", () => { full.textContent = document.fullscreenElement ? "Exit full screen" : "Full screen"; }); }
  next.onclick = () => go(1); prev.onclick = () => go(-1); range.oninput = () => show(+range.value);
  document.addEventListener("keydown", (e) => { if (!paged || e.altKey || e.ctrlKey || e.metaKey || e.target === range) return; const k = { ArrowLeft: 1, " ": 1, PageDown: 1, ArrowRight: -1, PageUp: -1 }[e.key]; if (!k || (e.key === " " && e.target.closest("button, a"))) return; e.preventDefault(); go(k); });

  // tap the left half to go on, the right half to go back; a swipe follows the paper
  let x0 = null, y0 = 0; stage.addEventListener("pointerdown", (e) => { x0 = e.clientX; y0 = e.clientY; });
  stage.addEventListener("pointercancel", () => { x0 = null; });
  stage.addEventListener("pointerup", (e) => { if (!paged || x0 === null || e.button) return; const dx = e.clientX - x0, dy = e.clientY - y0; x0 = null; if (window.visualViewport && visualViewport.scale > 1.05) return; if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) go(dx > 0 ? 1 : -1); else if (Math.abs(dx) < 10 && Math.abs(dy) < 10) go(e.clientX < innerWidth / 2 ? 1 : -1); });
  stage.addEventListener("dragstart", (e) => e.preventDefault());
  addEventListener("resize", () => { if (paged && !done) show(at); });
  addEventListener("hashchange", () => { const p = Math.min(last, Math.max(0, parseInt(location.hash.slice(1), 10) || 0)); if (p !== at) { at = p; set(paged, true); } });

  // in the long scroll, the page in the middle of the screen is the one to come back to
  const see = new IntersectionObserver((list) => { if (!paged) list.forEach((e) => { if (e.isIntersecting) { at = pages.indexOf(e.target); keep(at); } }); }, { rootMargin: "-49% 0px -49% 0px" }); pages.forEach((im) => see.observe(im));
  set(paged, true);
})();
