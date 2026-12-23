"use strict";
/* ==========================================================================
   skyvaint: page logic. Content from portfolio.js, live Roblox stats, clips,
   gallery, commission form, navigation. Graphics live in scene.js (the 3D
   scene), mesh.js (page switches) and melt.js (clip transitions).
   ========================================================================== */

const P = window.Portfolio;
const root = document.documentElement;
const $ = (s, scope = document) => scope.querySelector(s);
const $$ = (s, scope = document) => [...scope.querySelectorAll(s)];
const svgNS = "http://www.w3.org/2000/svg";

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}
function safeURL(value) {
  if (!value) return null;
  try {
    const url = new URL(value, document.baseURI);
    return ["https:", "http:"].includes(url.protocol) ? url : null;
  } catch { return null; }
}
function outLink(label, href, className) {
  const a = el("a", className);
  a.href = href; a.target = "_blank"; a.rel = "noopener noreferrer";
  a.append(el("span", null, label));
  return a;
}
const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
const full = new Intl.NumberFormat("en");
const fmt = {
  compact: (n) => (n == null ? "—" : compact.format(n)),
  full: (n) => (n == null ? "—" : full.format(Math.round(n))),
  pct: (n) => (n == null ? "—" : Math.round(n) + "%"),
};

/* Count a number up/down to its new value. */
function tween(node, to, format) {
  const from = Number(node.dataset.n || 0);
  node.dataset.n = to;
  if (FX.motionOff() || from === to) { node.textContent = format(to); return; }
  const start = performance.now(), dur = 1300;
  (function step(now) {
    const t = Math.min(1, (now - start) / dur), e = 1 - Math.pow(1 - t, 4);
    node.textContent = format(from + (to - from) * e);
    if (t < 1) requestAnimationFrame(step);
  })(start);
}

function youtubeId(value) {
  const url = safeURL(value);
  if (!url) return null;
  const host = url.hostname.replace(/^www\./, "");
  const id = host === "youtu.be" ? url.pathname.slice(1)
    : /youtube(-nocookie)?\.com$/.test(host) ? url.searchParams.get("v") || url.pathname.match(/^\/(?:embed|shorts)\/([^/]+)/)?.[1] : null;
  return /^[\w-]{11}$/.test(id || "") ? id : null;
}
const isVideoFile = (v) => /\.(mp4|webm)$/i.test(v || "");

/* ==========================================================================
   Clips: muted loops that load and play only while they are on screen.
   Performance mode plays one at a time, whichever is most in view.
   ========================================================================== */
const clipsInView = new Map(); // clip: how much of it is on screen, in px²
function playClip(v) {
  if (!v.src && v.dataset.src) v.src = v.dataset.src;
  v.play().catch(() => {});
}
const clipObserver = new IntersectionObserver((entries) => {
  for (const { target: v, intersectionRatio, intersectionRect: r } of entries) {
    if (intersectionRatio > .29) clipsInView.set(v, r.width * r.height); else { clipsInView.delete(v); v.pause(); }
  }
  syncClips();
}, { threshold: [0, .3, .6, .9] });
function syncClips() {
  let only = null; if (FX.perf()) for (const [v, seen] of clipsInView) if (!v.userPaused && (!only || seen > clipsInView.get(only) * 1.05)) only = v;
  for (const v of clipsInView.keys()) FX.motionOff() || v.userPaused || (only && v !== only) ? v.pause() : playClip(v);
}
document.addEventListener("sky:motion", syncClips);
function makeClip(src, label, poster) {
  const v = el("video");
  Object.assign(v, { muted: true, loop: true, playsInline: true, preload: "none" });
  v.dataset.src = src;
  v.poster = poster || src.replace(/\.(mp4|webm)$/i, ".webp");
  if (label) v.setAttribute("aria-label", label); else v.setAttribute("aria-hidden", "true");
  clipObserver.observe(v);
  return v;
}
function dropClip(v) { if (v?.tagName !== "VIDEO") return; clipObserver.unobserve(v); clipsInView.delete(v); v.onended = null; }

/* One screen, several clips: each melts into the next (see melt.js). It moves on
   by itself when a clip ends, until somebody picks one. */
function makeScreen(box, items, { auto = true, onShow } = {}) {
  const melt = Melt.player(box); let at = -1, timer, picked = false, near = false; const buttons = [];
  new IntersectionObserver(([e]) => { near = e.isIntersecting; }, { threshold: .2 }).observe(box);
  const show = (i, spot, byHand) => {
    i = (i + items.length) % items.length; if (byHand) picked = true; if (i === at) { const v = melt.showing; if (byHand && v?.tagName === "VIDEO") v.loop = true; return; }
    const it = items[i], old = melt.showing; at = i; let n;
    if (isVideoFile(it.src)) { n = makeClip(it.src, it.label, it.poster); n.loop = picked || !auto; n.onended = () => show(at + 1); } else { n = el("img"); n.src = it.src; n.alt = it.label || ""; n.decoding = "async"; }
    clearTimeout(timer); if (auto && n.tagName === "IMG") timer = setInterval(() => { if (picked) clearInterval(timer); else if (near && !document.hidden && !FX.motionOff()) { clearInterval(timer); show(at + 1); } }, 4200);
    dropClip(old); melt.to(n, spot); buttons.forEach((b, k) => b.setAttribute("aria-pressed", String(k === i))); onShow?.(it, i, byHand);
  };
  return {
    show, buttons,
    dots(into) { into.classList.add("dots"); items.forEach((it, i) => { const b = el("button", null, it.name || it.label); b.type = "button"; b.setAttribute("aria-pressed", String(i === at)); b.addEventListener("click", () => show(i, { x: (i + .5) / items.length, y: 1 }, true)); buttons.push(b); into.append(b); }); },
  };
}
async function copyText(text, button, done) {
  const label = $("span", button), before = button.dataset.label || label.textContent;
  button.dataset.label = before;
  try { await navigator.clipboard.writeText(text); label.textContent = done; }
  catch { label.textContent = "Couldn’t copy"; }
  clearTimeout(button._t);
  button._t = setTimeout(() => { label.textContent = before; }, 2000);
}

/* ==========================================================================
   Games
   ========================================================================== */
const gameRefs = new Map();
// Roblox thumbnails saved in assets/games/<universeId>-<n>.webp (set `thumbs` if a game has fewer than 3)
const thumbsOf = (g) => Array.from({ length: g.thumbs || 3 }, (_, i) => `assets/games/${g.universeId}-${i + 1}.webp`);
const roleOf = (g) => { const p = el("p", "game-role", g.role); if (g.studio) p.append(el("span", null, ", " + g.studio)); return p; };

/* The game in development: giant name, its clips on one screen, and where to follow it. */
function renderUpcoming(g) {
  const shell = el("div", "shell"), head = el("div", "head"), copy = el("div"), obj = el("i", "obj"), grid = el("div", "build-grid"), text = el("div"), player = el("figure", "build-player"), screen = el("div", "screen"), dots = el("figcaption");
  obj.dataset.shape = "ball"; obj.setAttribute("aria-hidden", "true"); copy.dataset.quiet = text.dataset.quiet = dots.dataset.quiet = ""; screen.dataset.cursor = "Follow";
  const title = el("h2", "title", g.name); copy.append(el("span", "upcoming-tag", "Upcoming"), title); head.append(copy, obj);
  const genre = el("div", "genre"); (g.genre || []).forEach((x) => genre.append(el("i", null, x)));
  const foot = el("div", "actions"), follow = outLink("Follow on Roblox", `https://www.roblox.com/games/${g.placeId}`, "btn"); screen.addEventListener("click", () => follow.click());
  foot.append(follow); if (g.owner) foot.append(outLink(`Owned by ${g.owner.name}`, g.owner.url, "link")); text.append(roleOf(g), el("p", "lede", g.blurb), genre, foot);
  player.append(screen, dots); grid.append(text, player); shell.append(head, grid); $("#building").append(shell);
  const stage = makeScreen(screen, [{ src: g.banner, name: "Key art", label: `${g.name} banner` }, ...(g.clips || []).map((c) => ({ ...c, name: c.short || c.label.split(",")[0] }))]); stage.dots(dots); stage.show(0);
}

/* Order: games with players right now at full size, then the quiet ones as compact rows; most visits first. */
const kindOf = (g) => (/founder|owner/i.test(g.role) ? "own" : /liveops/i.test(g.role) ? "liveops" : "code");
let gameFilter = "all";
function arrangeGames(stats) {
  const grid = $("#game-grid"), list = $("#game-rows");
  const rows = [...gameRefs.values()].map((ref) => ({ ref, s: stats.get(ref.g.universeId) || ref.g.snapshot || {} }));
  const shown = rows.filter((x) => gameFilter === "all" || kindOf(x.ref.g) === gameFilter);
  rows.forEach((x) => { x.ref.card.hidden = !shown.includes(x); });
  const active = shown.filter((x) => (x.s.playing || 0) > 0).sort((a, b) => (b.s.visits || 0) - (a.s.visits || 0));
  const idle = shown.filter((x) => !(x.s.playing > 0)).sort((a, b) => (b.s.visits || 0) - (a.s.visits || 0));
  active.forEach((x) => x.ref.card.classList.remove("is-compact")); idle.forEach((x) => x.ref.card.classList.add("is-compact"));
  const place = (box, items) => { const order = items.map((x) => x.ref.card); if (order.some((c, i) => box.children[i] !== c)) box.prepend(...order); };
  place(grid, active); place(list, idle);
  grid.hidden = !active.length; list.hidden = !idle.length;
}
function renderFilters() {
  const box = $("#game-filters");
  const count = (k) => P.games.filter((g) => g.status !== "upcoming" && (k === "all" || kindOf(g) === k)).length;
  [["all", "All"], ["own", "My own games"], ["liveops", "Liveops"], ["code", "Programming"]].forEach(([k, name]) => {
    const n = count(k); if (!n) return;
    const b = el("button", null, name); b.type = "button"; b.append(el("small", null, String(n)));
    b.setAttribute("aria-pressed", String(k === gameFilter));
    b.addEventListener("click", () => {
      gameFilter = k;
      $$("button", box).forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      arrangeGames(lastStats || new Map());
    });
    box.append(b);
  });
}

function renderGames() {
  const grid = $("#game-grid");
  for (const g of P.games) {
    if (g.status === "upcoming") { renderUpcoming(g); continue; }
    const card = el("article", "game-card"), inner = el("div", "game-inner");

    const num = el("div", "game-num"), visits = el("b", null, "—"), under = el("span", null, "visits"), live = el("span", "live-pill"), liveNum = el("b", null, "—");
    live.append(liveNum, " playing now"); under.append(live); num.append(visits, under);

    const body = el("div", "game-body"), head = el("div", "game-head"), titles = el("div");
    const icon = el("img", "game-icon"); icon.src = `assets/games/${g.universeId}-icon.webp`; icon.alt = ""; icon.width = 64; icon.height = 64; icon.loading = "lazy";
    titles.append(el("h3", "game-name", g.name), roleOf(g)); head.append(icon, titles);
    const stats = el("div", "game-stats");
    const stat = (label) => { const s = el("div", "gstat"), b = el("b", null, "—"); s.append(el("span", null, label), b); stats.append(s); return b; };
    const favs = stat("Favorites"), rating = stat("Player rating"), peak = stat(g.peakCcu ? "Peak CCU" : "Status");
    peak.textContent = g.peakCcu ? fmt.compact(g.peakCcu) : (g.ccuNote || "—");
    const bar = el("div", "hp-bar"), fill = el("i"); bar.append(fill);
    const foot = el("div", "game-foot"), more = el("button", "link"); more.type = "button"; more.append(el("span", null, "Details")); foot.append(outLink("Play", `https://www.roblox.com/games/${g.placeId}`, "btn btn-sm"), more);
    body.append(head); if (g.blurb) body.append(el("p", "game-blurb", g.blurb)); body.append(stats, foot); rating.parentElement.prepend(bar);

    const media = el("div", "game-media"); media.tabIndex = 0; media.setAttribute("role", "button"); media.setAttribute("aria-label", `Open ${g.name} details`); media.dataset.cursor = g.trailer ? "Play" : "View";
    if (isVideoFile(g.trailer)) media.append(makeClip(g.trailer, "", thumbsOf(g)[0]));
    else {
      thumbsOf(g).forEach((src, i) => {
        const img = el("img", "slide" + (i === 0 ? " on" : ""));
        img.src = src; img.alt = ""; img.loading = "lazy"; img.decoding = "async";
        img.addEventListener("error", () => img.remove(), { once: true });
        media.append(img);
      });
      if (youtubeId(g.trailer)) media.append(Object.assign(el("span", "play-chip", "▶"), { ariaHidden: "true" }));
    }
    inner.append(num, body, media); card.append(inner); grid.append(card);

    const open = () => openGame(g);
    media.addEventListener("click", open);
    media.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } });
    more.addEventListener("click", open);
    gameRefs.set(g.universeId, { g, card, media, live, liveNum, visits, favs, rating, fill });
  }
}

/* Slideshows: rotate thumbnails while a row is on screen. */
const onScreen = new Set();
const slideObserver = new IntersectionObserver((entries) => { for (const e of entries) e.isIntersecting ? onScreen.add(e.target) : onScreen.delete(e.target); }, { threshold: .35 });
setInterval(() => {
  if (document.hidden || FX.motionOff()) return;
  for (const media of onScreen) {
    const slides = $$(".slide", media);
    if (slides.length < 2) continue;
    const i = slides.findIndex((s) => s.classList.contains("on"));
    slides[i]?.classList.remove("on");
    slides[(i + 1) % slides.length].classList.add("on");
  }
}, 3600);

/* Live stats: own API (Vercel) → public CORS proxy → saved snapshot. */
const statGames = P.games.filter((g) => g.status !== "upcoming");
const ids = statGames.map((g) => g.universeId).join(",");
async function getJSON(url) {
  const r = await fetch(url, { cache: "no-store" });
  if (!r.ok) throw new Error(r.status);
  return r.json();
}
async function fetchStats() {
  try {
    const d = await getJSON(`/api/stats?ids=${ids}`);
    if (Array.isArray(d.games) && d.games.length) return { games: d.games, live: true };
  } catch {}
  try {
    const [g, v] = await Promise.all([
      getJSON(`https://games.roproxy.com/v1/games?universeIds=${ids}`),
      getJSON(`https://games.roproxy.com/v1/games/votes?universeIds=${ids}`).catch(() => ({ data: [] })),
    ]);
    const snap = new Map(statGames.map((x) => [x.universeId, x.snapshot]));
    const votes = new Map(v.data.map((x) => [x.id, x]));
    for (const [id, s] of snap) if (!votes.has(id)) votes.set(id, { upVotes: s.up, downVotes: s.down });
    return {
      live: true,
      games: g.data.map((x) => ({ id: x.id, playing: x.playing, visits: x.visits, favorites: x.favoritedCount, up: votes.get(x.id)?.upVotes ?? null, down: votes.get(x.id)?.downVotes ?? null })),
    };
  } catch {}
  return { live: false, games: statGames.map((g) => ({ id: g.universeId, ...g.snapshot })) };
}

let lastStats = null;
const statOf = (g) => lastStats?.get(g.universeId) || g.snapshot || {};
function applyStats({ games, live }) {
  lastStats = new Map(games.map((s) => [Number(s.id), s]));
  let playing = 0, visits = 0;
  for (const [id, ref] of gameRefs) {
    const s = lastStats.get(id);
    if (!s) continue;
    playing += s.playing || 0; visits += s.visits || 0;
    tween(ref.liveNum, s.playing || 0, fmt.full);
    ref.live.classList.toggle("is-zero", !s.playing);
    tween(ref.visits, s.visits || 0, fmt.compact);
    tween(ref.favs, s.favorites || 0, fmt.compact);
    const total = (s.up || 0) + (s.down || 0);
    const pct = total ? (s.up / total) * 100 : null;
    ref.rating.textContent = fmt.pct(pct);
    ref.fill.style.setProperty("--v", (pct ?? 0) + "%");
  }
  arrangeGames(lastStats);
  for (const node of $$('[data-live="totalPlaying"]')) tween(node, playing, fmt.full);
  for (const node of $$('[data-live="totalVisits"]')) tween(node, visits, (n) => fmt.compact(n) + "+");
  const stamp = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  for (const node of $$('[data-live="updated"]')) node.textContent = live ? `Updated ${stamp}, refreshes every minute.` : "Showing saved numbers, Roblox didn’t answer.";
  paintNumbers(playing, visits);
}
async function refreshStats() { applyStats(await fetchStats()); }

/* ==========================================================================
   The four giant numbers after the home page, each with what it is made of
   ========================================================================== */
const teams = new Set();
P.games.filter((g) => !/founder|owner/i.test(g.role)).forEach((g) => teams.add(g.studio.replace(/ studios?$/i, "")));
P.studios.filter((s) => !/founder|owner/i.test(s.role)).forEach((s) => teams.add(s.name.replace(/ studios?$/i, "")));
function listInto(id, rows) { const box = $(id); box.replaceChildren(...rows.map(([n, text]) => { const li = el("li"); li.append(el("b", null, n), el("span", null, text)); return li; })); }
function paintNumbers(playing, visits) {
  const top = (k) => [...statGames].sort((a, b) => (statOf(b)[k] || 0) - (statOf(a)[k] || 0)).slice(0, 3), peaks = P.games.filter((g) => g.peakCcu).sort((a, b) => b.peakCcu - a.peakCcu), favorites = statGames.reduce((n, g) => n + (statOf(g).favorites || 0), 0);
  $('[data-big="visits"]').textContent = fmt.compact(visits) + "+"; $('[data-big="playing"]').textContent = fmt.full(playing);
  listInto("#top-visits", top("visits").map((g) => [fmt.compact(statOf(g).visits), g.name]));
  listInto("#top-playing", top("playing").map((g) => [fmt.full(statOf(g).playing || 0), g.name]));
  listInto("#top-peaks", [...peaks.slice(1, 2).map((g) => [fmt.compact(g.peakCcu), `peak in ${g.name}`]), [fmt.compact(favorites) + "+", "favorites across all games"]]);
  listInto("#top-years", [[String(P.games.length), "games"], [String(teams.size), "teams and studios"], [String(P.ui.length), "interfaces in the gallery"]]);
  fitNumbers();
}
/* as large as the window allows, whatever the number is; measured on a hidden copy so the page never jumps */
const ruler = el("div", "ruler"); ruler.setAttribute("aria-hidden", "true"); document.body.append(ruler); let fitted = "";
function fitNumbers() {
  const big = $$(".num-big"), room = root.clientWidth, w = Math.min(room, 2000) - 2 * parseFloat(getComputedStyle(big[0].parentNode).paddingLeft), h = Math.min(innerHeight, $(".hero").offsetHeight + 64) * (room < 760 ? .3 : .38);
  const key = [w, Math.round(h), !!document.fonts?.check("900 20px Archivo"), ...big.map((n) => n.textContent)].join("|"); if (key === fitted) return; fitted = key;
  ruler.replaceChildren(...big.map((n) => el("span", "num-big", n.textContent))); const wide = [...ruler.children].map((n) => n.offsetWidth || 1); ruler.replaceChildren();
  big.forEach((n, i) => { n.dataset.text = n.textContent; n.classList.toggle("has-tail", /[,yg]/.test(n.textContent)); n.style.setProperty("--fs", Math.floor(Math.min(w / wide[i] * 100, h / .84)) + "px"); });
  Scene.refresh();
}
let fitT; addEventListener("resize", () => { clearTimeout(fitT); fitT = setTimeout(fitNumbers, 60); }); document.fonts?.ready.then(fitNumbers);

/* Game details dialog */
const gameDialog = $("#game-dialog"), gameDialogTitle = $("#game-dialog-title"), gameDialogContent = $("#game-dialog-content");
function openGame(g) {
  gameDialogTitle.textContent = g.name;
  gameDialogContent.replaceChildren();
  const media = el("div", "dlg-media screen"), yt = youtubeId(g.trailer);
  gameDialogContent.append(media);
  if (yt) {
    const f = el("iframe");
    f.src = `https://www.youtube-nocookie.com/embed/${yt}?autoplay=1&mute=1&rel=0`;
    f.title = `${g.name} trailer`; f.allow = "autoplay; fullscreen; picture-in-picture; encrypted-media"; f.allowFullscreen = true;
    media.append(f);
  } else {
    const row = el("div", "dlg-thumbs"), items = [...(isVideoFile(g.trailer) ? [{ src: g.trailer, thumb: g.trailer.replace(/\.(mp4|webm)$/i, ".webp"), label: `${g.name} gameplay`, name: "Gameplay clip" }] : []), ...thumbsOf(g).map((src, i) => ({ src, thumb: src, label: `${g.name} thumbnail`, name: `Thumbnail ${i + 1}` }))];
    const stage = makeScreen(media, items, { auto: false, onShow: (it, i) => $$("button", row).forEach((b) => b.classList.toggle("on", b.dataset.i === String(i))) });
    items.forEach((it, i) => {
      const b = el("button"), im = el("img"); b.type = "button"; b.dataset.i = i; b.setAttribute("aria-label", it.name); im.src = it.thumb; im.alt = "";
      im.addEventListener("error", () => b.remove(), { once: true });
      b.append(im); b.addEventListener("click", () => stage.show(i, { x: (i + .5) / items.length, y: 1 }, true)); row.append(b);
    });
    gameDialogContent.append(row); stage.show(0);
  }
  const s = statOf(g), total = (s.up || 0) + (s.down || 0), stats = el("div", "dlg-stats");
  [["Visits", fmt.compact(s.visits)], ["Playing now", fmt.full(s.playing)], ["Favorites", fmt.compact(s.favorites)], ["Rating", fmt.pct(total ? (s.up / total) * 100 : null)], [g.peakCcu ? "Peak CCU" : "Status", g.peakCcu ? fmt.compact(g.peakCcu) : g.ccuNote || "—"]]
    .forEach(([k, v]) => { const d = el("div", "gstat"); d.append(el("span", null, k), el("b", null, v)); stats.append(d); });
  const actions = el("div", "actions"), hire = el("a", "link"); hire.href = "#commission"; hire.append(el("span", null, "Build one with me"));
  actions.append(outLink("Play on Roblox", `https://www.roblox.com/games/${g.placeId}`, "btn"), hire);
  hire.addEventListener("click", () => gameDialog.close());
  gameDialogContent.append(stats, roleOf(g)); if (g.blurb) gameDialogContent.append(el("p", null, g.blurb)); gameDialogContent.append(el("p", null, ""), actions);
  if (!gameDialog.open) gameDialog.showModal();
}
$(".dialog-close", gameDialog).addEventListener("click", () => gameDialog.close());
gameDialog.addEventListener("click", (e) => { if (e.target === gameDialog) gameDialog.close(); });
gameDialog.addEventListener("close", () => { $$("video", gameDialogContent).forEach(dropClip); gameDialogContent.replaceChildren(); });

/* ==========================================================================
   UI gallery + lightbox
   ========================================================================== */
const SHOWN = 9;
function renderUI() {
  const grid = $("#ui-grid");
  P.ui.forEach((item, i) => {
    const b = el("button", "ui-item" + (i >= SHOWN ? " is-extra" : ""));
    b.type = "button"; b.dataset.cursor = "View";
    b.setAttribute("aria-label", `Open ${item.alt}`);
    const img = el("img"); img.src = item.thumb || item.src; img.alt = item.alt; img.loading = "lazy"; img.decoding = "async";
    b.append(img);
    b.addEventListener("click", () => openLightbox(i));
    grid.append(b);
  });
  // two rows drifting in opposite directions; "Show all" lays them out as a grid
  const flow = $("#ui-flow"), half = Math.ceil(P.ui.length / 2);
  [P.ui.slice(0, half), P.ui.slice(half)].forEach((items) => {
    const row = el("div", "ui-row");
    for (const copy of [0, 1]) for (const item of items) {
      const b = el("button"), img = el("img"); b.type = "button"; b.dataset.cursor = "View"; img.src = item.thumb || item.src; img.alt = ""; img.loading = "lazy";
      if (copy) { b.tabIndex = -1; b.setAttribute("aria-hidden", "true"); } else b.setAttribute("aria-label", `Open ${item.alt}`);
      b.append(img); b.addEventListener("click", () => openLightbox(P.ui.indexOf(item))); row.append(b);
    }
    flow.append(row);
  });
  const layoutUI = () => $("#ui").classList.toggle("flowing", FX.live() && !grid.classList.contains("show-all"));
  layoutUI(); document.addEventListener("sky:motion", layoutUI);
  const more = $("#ui-more"), label = $("span", more);
  if (P.ui.length <= SHOWN) more.hidden = true;
  label.textContent = `Show all ${P.ui.length}`;
  more.addEventListener("click", () => {
    const open = grid.classList.toggle("show-all"); layoutUI();
    label.textContent = open ? "Show less" : `Show all ${P.ui.length}`;
    if (!open) $("#ui").scrollIntoView({ behavior: FX.motionOff() ? "auto" : "smooth" });
  });
  if (P.uiClips?.length) { const stage = makeScreen($("#ui-screen"), P.uiClips); stage.dots($("#ui-dots")); stage.show(0); }
}
const lightbox = $("#lightbox"), lbImg = $(".lb-figure img", lightbox), lbCap = $(".lb-figure figcaption", lightbox);
let lbIndex = 0;
function showLightbox(i) {
  lbIndex = (i + P.ui.length) % P.ui.length;
  const item = P.ui[lbIndex];
  lbImg.src = item.src; lbImg.alt = item.alt;
  lbImg.style.animation = "none"; void lbImg.offsetWidth; lbImg.style.animation = "";
  lbCap.textContent = `${lbIndex + 1} / ${P.ui.length}`;
}
function openLightbox(i) { showLightbox(i); if (!lightbox.open) lightbox.showModal(); }
$(".lb-close", lightbox).addEventListener("click", () => lightbox.close());
$(".lb-prev", lightbox).addEventListener("click", () => showLightbox(lbIndex - 1));
$(".lb-next", lightbox).addEventListener("click", () => showLightbox(lbIndex + 1));
lightbox.addEventListener("click", (e) => { if (e.target === lightbox || e.target.classList.contains("lb-figure")) lightbox.close(); });
lightbox.addEventListener("keydown", (e) => {
  if (e.key === "ArrowLeft") showLightbox(lbIndex - 1);
  if (e.key === "ArrowRight") showLightbox(lbIndex + 1);
});
let swipeX = null;
lightbox.addEventListener("pointerdown", (e) => { swipeX = e.clientX; });
lightbox.addEventListener("pointerup", (e) => {
  if (swipeX == null) return;
  const dx = e.clientX - swipeX; swipeX = null;
  if (Math.abs(dx) > 50) showLightbox(lbIndex + (dx < 0 ? 1 : -1));
});

/* ==========================================================================
   Showreel: one film with chapters. Jumps and the film's own cuts both melt.
   ========================================================================== */
function renderReel() {
  const v = $("#reel-video"), frame = $(".reel"), play = $(".reel-play"), box = $("#reel-chapters"), marks = P.reel || [], melt = Melt.player($(".reel .screen"));
  melt.adopt(v); melt.watch(v, marks.map((m) => m.t));
  const buttons = marks.map((m, i) => {
    const b = el("button"); b.type = "button"; b.append(el("i"), el("span", null, m.name));
    b.addEventListener("click", () => { v.userPaused = false; if (!v.src) playClip(v); melt.cut(v, m.t + .06, { x: 0, y: (i + .5) / marks.length }); if (!FX.motionOff()) playClip(v); });
    box.append(b); return b;
  });
  let current = -1;
  const paint = () => {
    const t = v.currentTime, i = Math.max(0, marks.findLastIndex((m) => t >= m.t)), end = marks[i + 1]?.t ?? (v.duration || marks[i].t + 1);
    buttons[i].style.setProperty("--p", Math.min(1, (t - marks[i].t) / (end - marks[i].t)));
    if (i === current) return; current = i; buttons.forEach((b, k) => { b.classList.toggle("on", k === i); b.setAttribute("aria-current", String(k === i)); });
  };
  if (marks.length) { v.addEventListener("timeupdate", paint); paint(); }
  const toggle = () => { v.userPaused = !v.paused; v.paused ? playClip(v) : v.pause(); };
  play.addEventListener("click", toggle); $(".reel .screen").addEventListener("click", toggle);
  const state = () => { frame.classList.toggle("is-playing", !v.paused); play.setAttribute("aria-label", v.paused ? "Play showreel" : "Pause showreel"); };
  v.addEventListener("play", state); v.addEventListener("pause", state);
  clipObserver.observe(v);
}

/* ==========================================================================
   Audience tabs. Share a view directly: skyvaint.com/?for=investors | studios | devs
   ========================================================================== */
/* The headline types itself in; the layout stays put. */
function typeLine(node) {
  const text = node.getAttribute("aria-label") || node.textContent;
  clearInterval(node._type);
  if (FX.motionOff()) { node.textContent = text; return; }
  node.setAttribute("aria-label", text);
  const shown = el("span", null, ""), rest = el("span", "untyped", text);
  node.replaceChildren(shown, rest);
  let i = 0;
  node._type = setInterval(() => {
    i += 2; shown.textContent = text.slice(0, i); rest.textContent = text.slice(i);
    if (i >= text.length) { clearInterval(node._type); node.textContent = text; }
  }, 20);
}
const linkedAudience = new URLSearchParams(location.search).get("for");
function renderAudience() {
  const tabs = $$('.tabs [role="tab"]');
  const pick = (tab, focus, loud) => {
    tabs.forEach((t) => {
      const on = t === tab;
      t.setAttribute("aria-selected", String(on)); t.tabIndex = on ? 0 : -1;
      $("#" + t.getAttribute("aria-controls")).hidden = !on;
    });
    if (focus) tab.focus();
    if (loud) { typeLine($("h3", $("#" + tab.getAttribute("aria-controls")))); Scene.kick(); }
  };
  tabs.forEach((t, i) => {
    t.addEventListener("click", () => pick(t, false, true));
    t.addEventListener("keydown", (e) => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (step) { e.preventDefault(); pick(tabs[(i + step + tabs.length) % tabs.length], true, true); }
    });
  });
  const linked = tabs.find((t) => t.dataset.for === linkedAudience);
  if (linked) pick(linked);

  $('[data-fact="studios"]').textContent = teams.size;
  $('[data-fact="owned"]').textContent = P.games.filter((g) => kindOf(g) === "own").length;
  $('[data-fact="ui"]').textContent = P.ui.length;
  if (P.tools?.length) $("#tools").textContent = P.tools.join(", ");

  // working-hours note in the visitor's own terms
  try {
    const at = (tz) => { const d = new Date(); return new Date(d.toLocaleString("en-US", tz ? { timeZone: tz } : {})); };
    const h = Math.round((at(P.timezone) - at()) / 36e5 * 2) / 2;
    $("#tz-note").textContent = h === 0 ? "We share a time zone." : `I’m ${Math.abs(h)} hour${Math.abs(h) === 1 ? "" : "s"} ${h > 0 ? "ahead of" : "behind"} you.`;
  } catch {}

  $("#copy-summary").addEventListener("click", (e) => {
    const sum = (k) => statGames.reduce((n, g) => n + (statOf(g)[k] || 0), 0);
    copyText([
      "skyvaint: Roblox programmer, UI designer and liveops, 7 years of experience",
      `${fmt.compact(sum("visits"))}+ visits on games worked on, 80K peak CCU (Aura Ascension)`,
      ...P.studios.map((s) => `${s.name}, ${s.role} (${s.when})`),
      `Discord: ${P.contact.discord.handle} | Roblox: ${P.contact.roblox.url}`,
      "https://skyvaint.com/?for=studios",
    ].join("\n"), e.currentTarget, "Summary copied");
  });
  $("#copy-discord").addEventListener("click", (e) => copyText(P.contact.discord.handle, e.currentTarget, "Username copied"));
}

/* ==========================================================================
   Systems: one big screen, one strip per system
   ========================================================================== */
function renderSystems() {
  const list = $("#lab-list"), desc = $("#lab-desc"), name = $("#lab-name"), strips = []; let picked = P.systems[0];
  const stage = makeScreen($("#lab-screen"), P.systems.map((s) => ({ ...s, src: s.clip, label: `${s.name} running in Roblox` })), { onShow: (s, i, byHand) => { picked = s; if (byHand) desc.setAttribute("aria-live", "polite"); name.textContent = s.name; desc.textContent = s.desc; strips.forEach((b, k) => b.setAttribute("aria-pressed", String(k === i))); } });
  P.systems.forEach((s, i) => {
    const b = el("button", "strip"), box = el("span", "strip-box"), im = el("img"), kanji = el("span", "strip-kanji", s.kanji || ""); b.type = "button"; b.dataset.cursor = s.name;
    im.src = s.clip.replace(/\.mp4$/, ".webp"); im.alt = ""; im.loading = "lazy"; kanji.setAttribute("aria-hidden", "true");
    box.append(im); b.append(box, kanji, el("span", "strip-name", s.name)); b.addEventListener("click", () => stage.show(i, { x: 1, y: .5 }, true)); strips.push(b); list.append(b);
  });
  stage.show(0);
  $("#lab-request").addEventListener("click", () => prefill("Scripting system", `I want a system like your ${picked.name} one.\n\n`));
}

/* ==========================================================================
   Work places, quotes, socials
   ========================================================================== */
function renderExtras() {
  for (const s of P.studios) {
    const li = el("li"), mid = el("div"), about = el("p"); about.append(el("span", "tl-role", s.role + ". "), s.desc); mid.append(el("h3", null, s.name), about); li.append(el("span", "tl-when", s.when), mid);
    // the biggest game made there, if it is on this page
    const key = s.name.replace(/ studios?$/i, "").toLowerCase(), g = statGames.find((x) => [x.studio, x.name].some((n) => n.replace(/ studios?$/i, "").toLowerCase() === key));
    if (g && (g.snapshot?.visits || 0) > 1e5) { const n = el("div", "tl-num"), b = el("b", null, fmt.compact(g.snapshot.visits)); n.append(b, el("span", null, `visits on ${g.name}`)); li.append(n); document.addEventListener("sky:stats", () => { b.textContent = fmt.compact(statOf(g).visits); }); }
    $("#timeline").append(li);
  }
  loadDiscord();
  for (const q of P.testimonials || []) {
    const b = el("blockquote"); b.append(el("p", null, q.text), el("cite", null, q.name + (q.role ? ", " + q.role : "")));
    $("#quotes-list").append(b); $("#quotes").hidden = false;
  }
  const socials = $("#socials");
  [["Discord", "assets/icons/discord.svg", P.contact.discord], ["Roblox", "assets/icons/roblox.svg", P.contact.roblox], ["X", "assets/icons/x.svg", P.contact.x]].forEach(([name, icon, c]) => {
    if (!c?.url) return;
    const li = el("li"), a = el("a"), img = el("img"); a.href = c.url; a.target = "_blank"; a.rel = "noopener noreferrer"; img.src = icon; img.alt = "";
    a.append(img, el("strong", null, name), el("span", null, "@" + c.handle)); li.append(a); socials.append(li);
  });
  $("#year").textContent = new Date().getFullYear();
}

/* Discord card: names/avatar refresh live from japi.rest (a public Discord
   user lookup); the files in assets/discord/ stay as the fallback. */
async function loadDiscord() {
  const d = P.discordProfile;
  if (!d) return;
  const clanText = $(".dc-clan").lastChild;
  $(".dc-name").textContent = d.globalName || d.username;
  $(".dc-user").textContent = "@" + d.username;
  if (d.about) $(".dc-about").textContent = d.about;
  if (d.clanTag) clanText.textContent = d.clanTag;
  $(".dc-link").href = `https://discord.com/users/${d.id}`;
  try {
    const r = await fetch(`https://japi.rest/discord/v1/user/${d.id}`);
    if (!r.ok) return;
    const u = (await r.json()).data;
    if (!u) return;
    $(".dc-name").textContent = u.global_name || u.username;
    $(".dc-user").textContent = "@" + u.username;
    if (u.avatar && /^\w+$/.test(u.avatar)) {
      const ext = u.avatar.startsWith("a_") ? "gif" : "webp";
      const av = $(".dc-avatar .av");
      const next = new Image();
      next.onload = () => { av.src = next.src; };
      next.src = `https://cdn.discordapp.com/avatars/${d.id}/${u.avatar}.${ext}?size=160`;
    }
    const tag = u.primary_guild?.tag || u.clan?.tag;
    if (tag) clanText.textContent = tag;
  } catch {}
}

/* ==========================================================================
   Commission form → /api/commission → Discord webhook (server side)
   ========================================================================== */
const form = $("#commission-form");
const status = $(".form-status", form);
const shownAt = Date.now();
const details = form.elements.details;
const counter = $(".count b", form);
details.addEventListener("input", () => { counter.textContent = details.value.length; });

/* Every jump between pages is a cut from where you clicked (assets/mesh.js). */
let lastClick = null; addEventListener("pointerdown", (e) => { lastClick = { x: e.clientX, y: e.clientY, t: performance.now() }; }, true);
function travel(target, after) {
  const fresh = lastClick && performance.now() - lastClick.t < 1500;
  Mesh.go(() => { target.scrollIntoView({ behavior: "instant" }); after?.(); }, { ...(fresh ? { x: lastClick.x, y: lastClick.y } : {}), from: Scene.colours, to: Scene.coloursAt(target) });
}
document.addEventListener("click", (e) => {
  const a = e.target.closest('a[href^="#"]');
  if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey || a.classList.contains("skip")) return;
  const target = document.getElementById(a.getAttribute("href").slice(1));
  if (!target) return;
  e.preventDefault();
  history.pushState(null, "", a.getAttribute("href"));
  if (target.id === "top") { Mesh.go(() => scrollTo({ top: 0, behavior: "instant" }), { from: Scene.colours, to: Scene.coloursAt($(".hero")) }); return; }
  travel(target, () => { target.tabIndex = -1; target.focus({ preventScroll: true }); });
});

function prefill(type, text) {
  form.elements.type.value = type;
  if (text && !details.value.startsWith(text.trim())) details.value = text + details.value;
  counter.textContent = details.value.length;
  travel($("#commission"), () => { if (innerWidth <= 760) form.scrollIntoView({ behavior: "instant" }); details.focus({ preventScroll: true }); });
}
$$("[data-request]").forEach((b) => b.addEventListener("click", () => prefill(b.dataset.request, "")));

function setStatus(text, isError, html) {
  status.classList.toggle("is-error", !!isError);
  if (html) status.innerHTML = html; else status.textContent = text;
}
function validate() {
  const f = form.elements;
  const bad = [];
  const discord = f.discord.value.trim();
  if (!/^[\w.]{2,32}(#\d{4})?$/.test(discord)) bad.push([f.discord, "Add your Discord username so I can reply."]);
  if (!f.type.value) bad.push([f.type, "Pick a project type."]);
  if (f.link.value.trim() && !safeURL(f.link.value.trim())) bad.push([f.link, "That link doesn’t look right."]);
  if (details.value.trim().length < 20) bad.push([details, "Tell me a bit more (20+ characters)."]);
  $$(".field", form).forEach((x) => x.classList.remove("is-bad"));
  bad.forEach(([input]) => input.closest(".field").classList.add("is-bad"));
  if (bad.length) { bad[0][0].focus(); setStatus(bad[0][1], true); return false; }
  return true;
}
const discordFallback = `<a href="${P.contact.discord.url}" target="_blank" rel="noopener noreferrer">message me on Discord (@${P.contact.discord.handle})</a>`;
/* Static hosting (GitHub Pages) has no /api route, so the form posts to Discord
   directly through the scrambled relay in assets/relay.js. */
const RATE_KEY = "sky-sent";
function rateLimited() {
  const now = Date.now();
  const recent = JSON.parse(localStorage.getItem(RATE_KEY) || "[]").filter((t) => now - t < 10 * 60 * 1000);
  return recent.length >= 3;
}
function markSent() {
  const now = Date.now();
  const recent = JSON.parse(localStorage.getItem(RATE_KEY) || "[]").filter((t) => now - t < 10 * 60 * 1000);
  recent.push(now);
  localStorage.setItem(RATE_KEY, JSON.stringify(recent));
}
const tame = (v) => v.replace(/@(everyone|here)/gi, "@\u200b$1").replace(/<@[!&]?\d+>/g, "[mention]").replace(/\]\(/g, "]\u200b(");
async function sendDirect(p) {
  if (typeof window.Relay !== "function") throw Object.assign(new Error("offline"), { offline: true });
  const fields = [
    { name: "Discord", value: "`" + p.discord + "`", inline: true },
    { name: "Type", value: p.type, inline: true },
    { name: "Budget", value: p.budget || "Not sure yet", inline: true },
    { name: "Timeline", value: p.timeline || "Flexible", inline: true },
  ];
  if (p.name) fields.unshift({ name: "Name", value: tame(p.name.slice(0, 60)), inline: true });
  if (p.link) fields.push({ name: "Link", value: p.link.slice(0, 200), inline: false });
  const who = "@" + p.discord + (p.name ? ` (${tame(p.name.slice(0, 60))})` : "");
  const body = {
    username: "skyvaint.com",
    content: `**New ${p.type === "Investment" ? "investment inquiry" : "request"} from ${who}**`,
    allowed_mentions: { parse: [] },
    embeds: [{
      author: { name: who },
      title: p.type === "Investment" ? "💰 New investment inquiry" : "⚡ New commission request",
      description: tame(p.details.slice(0, 1500)),
      color: 0xffffff,
      fields,
      footer: { text: "Sent from skyvaint.com" },
      timestamp: new Date().toISOString(),
    }],
  };
  const r = await fetch(window.Relay() + "?wait=true", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (r.status === 429) throw new Error("Too many requests — try again in a minute.");
  if (!r.ok) throw new Error("Couldn’t deliver the message right now.");
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (form.classList.contains("is-sending") || !validate()) return;
  const f = form.elements;
  const payload = {
    name: f.name.value.trim(), discord: f.discord.value.trim(), type: f.type.value, budget: f.budget.value,
    timeline: f.timeline.value, link: f.link.value.trim(), details: details.value.trim(), website: f.website.value, t: Date.now() - shownAt,
  };
  const done = () => {
    form.reset(); counter.textContent = "0";
    setStatus("Sent! I’ll reply on Discord.");
    summon(payload.discord);
  };
  // bots: honeypot filled or submitted faster than a person could type
  if (payload.website || payload.t < 3000) { done(); return; }
  if (rateLimited()) { setStatus("", true, `You’ve sent a few already — give it a few minutes, or ${discordFallback}.`); return; }
  form.classList.add("is-sending");
  setStatus("Sending…");
  try {
    let viaApi = false;
    try {
      const r = await fetch("/api/commission", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      if (![404, 405, 501].includes(r.status)) {
        viaApi = true;
        const data = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(data.error || "Something went wrong.");
      }
    } catch (err) {
      if (viaApi) throw err;
    }
    if (!viaApi) await sendDirect(payload);
    markSent();
    done();
  } catch (err) {
    if (err.offline) setStatus("", true, `The form isn’t connected on this host yet — ${discordFallback}.`);
    else setStatus("", true, `${err.message === "Failed to fetch" ? "Couldn’t reach the server." : err.message} You can also ${discordFallback}.`);
  } finally {
    form.classList.remove("is-sending");
  }
});

/* Shown after a request is sent */
const summonEl = $("#summon");
function summon(discord) {
  $(".summon-discord", summonEl).textContent = "@" + discord;
  summonEl.hidden = false;
  root.style.overflow = "hidden";
  Scene.rush(1); Scene.hit(innerWidth / 2, innerHeight / 2, 3);
  setTimeout(() => $(".summon-close", summonEl).focus(), 500);
}
function closeSummon() { summonEl.hidden = true; root.style.overflow = ""; }
$(".summon-close", summonEl).addEventListener("click", closeSummon);
summonEl.addEventListener("click", (e) => { if (e.target === summonEl) closeSummon(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !summonEl.hidden) closeSummon(); });

/* ==========================================================================
   Navigation, motion switch, clock, reveals
   ========================================================================== */
const navToggle = $(".nav-toggle"), navigation = $("#navigation");
function setMenu(open) { navigation.classList.toggle("is-open", open); navToggle.setAttribute("aria-expanded", String(open)); navToggle.textContent = open ? "Close" : "Menu"; }
navToggle.addEventListener("click", () => setMenu(navToggle.getAttribute("aria-expanded") === "false"));
navigation.addEventListener("click", (e) => { if (e.target.closest("a")) setMenu(false); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && navToggle.getAttribute("aria-expanded") === "true") { setMenu(false); navToggle.focus(); } });
const navLinks = $$('#navigation a[href^="#"]'); // the rest lead to other pages
const spy = new IntersectionObserver((entries) => {
  for (const e of entries) if (e.isIntersecting) navLinks.forEach((a) => a.classList.toggle("is-active", a.getAttribute("href") === "#" + e.target.id));
}, { rootMargin: "-45% 0px -50% 0px" });
[$(".hero"), ...$$(".num"), $("#reel"), $("#for"), $("#building"), ...navLinks.map((a) => $(a.getAttribute("href")))].filter(Boolean).forEach((s) => spy.observe(s));

const motionToggle = $(".motion-toggle");
function setMotionPaused(paused, save = true) {
  root.classList.toggle("motion-paused", paused); FX.sync();
  motionToggle.setAttribute("aria-pressed", String(paused));
  motionToggle.textContent = paused ? "Resume motion" : "Pause motion";
  if (save) localStorage.setItem("sky-motion", paused ? "off" : "on");
  requestAnimationFrame(fitNumbers);
}
motionToggle.addEventListener("click", () => { const n = motionToggle; setMotionPaused(n.getAttribute("aria-pressed") === "false"); n.scrollIntoView({ block: "end", behavior: "instant" }); });

const timeEl = $("#stat-time");
$("#stat-place").textContent = P.location || "Spain";
function tickClock() {
  try { timeEl.textContent = new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: P.timezone }); }
  catch { timeEl.textContent = new Date().toLocaleTimeString(); }
}
setInterval(tickClock, 1000); tickClock();

/* sound: wooden blocks on every button, a drum when you hit the scene, a string for every system */
document.addEventListener("click", (e) => {
  const b = e.target.closest("button, summary, a, .game-media, .reel .screen, #building .screen");
  if (b) { if (!b.matches('.sound-toggle, [data-request], #lab-request, a[href^="#"], .door')) Sound.clack(); }
  else if (e.target.closest(".hero-hit")) Sound.don(.6);
});
document.addEventListener("sky:enter", () => { fitted = ""; fitNumbers(); });

/* headings rise word by word */
for (const node of $$("[data-rise]")) {
  const text = node.textContent; node.setAttribute("aria-label", text); node.textContent = "";
  text.split(" ").forEach((w, i) => { const s = el("span", "word", w); s.style.setProperty("--i", i); s.setAttribute("aria-hidden", "true"); node.append(s, " "); });
}
const revealer = new IntersectionObserver((entries) => {
  for (const e of entries) if (e.isIntersecting) { revealer.unobserve(e.target); e.target.classList.add("in"); }
}, { threshold: .12, rootMargin: "0px 0px -5% 0px" });
$$(".reveal, [data-rise]").forEach((n) => revealer.observe(n));

/* character card tilt */
const charCard = $(".char-card");
charCard.addEventListener("pointermove", (e) => {
  if (FX.motionOff() || e.pointerType === "touch") return;
  const r = charCard.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
  charCard.style.setProperty("--ry", (x - .5) * 18 + "deg"); charCard.style.setProperty("--rx", (.5 - y) * 14 + "deg");
  charCard.style.setProperty("--mx", x * 100 + "%"); charCard.style.setProperty("--my", y * 100 + "%");
});
charCard.addEventListener("pointerleave", () => ["--rx", "--ry", "--mx", "--my"].forEach((p) => charCard.style.removeProperty(p)));

/* ==========================================================================
   Start
   ========================================================================== */
if (localStorage.getItem("sky-motion") === "off") setMotionPaused(true, false);
renderGames();
renderFilters();
renderUI();
renderExtras();
renderReel();
renderAudience();
renderSystems();
$$(".game-media").forEach((m) => slideObserver.observe(m));
applyStats({ live: false, games: statGames.map((g) => ({ id: g.universeId, ...g.snapshot })) });
for (const node of $$('[data-live="updated"]')) node.textContent = "";
refreshStats().then(() => document.dispatchEvent(new Event("sky:stats")));
setInterval(() => { if (!document.hidden) refreshStats().then(() => document.dispatchEvent(new Event("sky:stats"))); }, 60000);
// shared links open on their own page
if (linkedAudience || location.hash.length > 1) { const go = () => $(linkedAudience ? "#for" : location.hash)?.scrollIntoView({ behavior: "instant" }); try { go(); addEventListener("load", go, { once: true }); } catch {} }
