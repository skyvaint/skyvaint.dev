// Stands in for Windows when skyvaint utility runs as a page on skyvaint.com. The page sends the same messages as inside
// the app (host.js); what a browser can do is answered here, and everything else is left out of the page (trim.js).
// Everything a visitor makes stays in their own browser, in localStorage. Nothing is sent anywhere.
const CONFIG = 'skyvaint-utility:config', WORK = 'skyvaint-utility:work', VERSION = '__VERSION__';
// The places that work without Windows.
const FEATURES = ['classes', 'lab', 'work', 'extras', 'settings'];
// A first visit starts from these; the page fills in the rest itself (store.js).
const FIRST = {
  profile: { name: '', avatar: '' }, behavior: { escape: 'ask' },
  skyvaint: { boot: { kind: 'short' }, tour: { done: true }, look: { memory: false, menu: innerWidth <= 760 ? 'list' : 'planet' }, extras: { view: 'time' }, classes: {} },
};
const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };

let say = () => {}, stale = false, full = false, rings = [], focus = 0;
const note = (text, ok) => say({ type: 'notice', text, ok });

function write(k, v) {
  if (stale) return; // a newer copy was saved by another tab: never write over it
  try { localStorage.setItem(k, JSON.stringify(v)); full = false; }
  catch { if (!full) note('Your browser has no room left for skyvaint utility, so the last change is not saved. Remove a picture or two.', false); full = true; }
}
// Open twice: the tab that did not make the change reads it again as soon as you come back to it.
addEventListener('storage', (e) => { if (e.key === CONFIG || e.key === WORK || e.key === null) { stale = true; if (document.hasFocus()) location.reload(); } });
for (const t of ['focus', 'visibilitychange']) addEventListener(t, () => { if (stale && !document.hidden) location.reload(); });

function download(name, blob) {
  const a = document.createElement('a'), url = URL.createObjectURL(blob); a.href = url; a.download = name.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'skyvaint'; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000);
}
async function copy(text) {
  try { await navigator.clipboard.writeText(text); } catch { note('Your browser did not let the page copy that.', false); }
}
// Only ordinary web addresses are opened, and the new page gets no hold on this one.
function open(url) { if (/^https?:\/\//i.test(url || '')) window.open(url, '_blank', 'noopener,noreferrer'); }

// ---- files: a picture is made smaller, because everything has to fit in what a browser keeps for one site
const ACCEPT = { image: 'image/*', media: 'image/*,video/*', audio: 'audio/*' }, MOST = 1.5e6;
const asData = (b) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(b); });
async function shrink(file) {
  const p = await createImageBitmap(file), k = Math.min(1, 1600 / Math.max(p.width, p.height)), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(p.width * k)); c.height = Math.max(1, Math.round(p.height * k)); c.getContext('2d').drawImage(p, 0, 0, c.width, c.height); p.close();
  return new Promise((ok) => c.toBlob(ok, 'image/webp', 0.82));
}
function pickFile(m, answer) {
  if (!ACCEPT[m.kind]) return answer({});
  const i = document.createElement('input'); i.type = 'file'; i.accept = ACCEPT[m.kind]; i.oncancel = () => answer({});
  i.onchange = async () => {
    const f = i.files[0]; if (!f) return answer({});
    try {
      const b = f.type.startsWith('image/') && !/gif|svg/.test(f.type) ? await shrink(f) : f;
      if (b.size > MOST) { note('That file is too big to keep in the browser. Up to 1.5 MB works here; the Windows app has no limit.', false); return answer({}); }
      answer({ url: await asData(b), name: f.name, title: f.name.replace(/\.[^.]+$/, '') });
    } catch { note('That file could not be read.', false); answer({}); }
  };
  i.click();
}

// ---- time: rings while this tab is open, also when another one is in front
function alarms(list) {
  rings.forEach(clearTimeout);
  rings = list.filter((x) => x.at - Date.now() < 2e9).map((x) => setTimeout(() => say({ type: 'alarm', id: x.id, name: x.name }), Math.max(0, x.at - Date.now())));
}

export function answer(m, deliver) {
  say = deliver; const back = (type, d = {}) => setTimeout(() => deliver({ type, token: m.token, ...d }), 0);
  switch (m.type) {
    case 'ready': {
      const kept = read(CONFIG); back('init', { config: kept || structuredClone(FIRST), stats: {}, scan: [], mode: 'home', version: VERSION, features: FEATURES });
      if (!kept) addEventListener('pointerdown', () => setTimeout(() => note('What you do here is saved in this browser, on this device.'), 1500), { once: true });
      return;
    }
    case 'saveConfig': return write(CONFIG, m.config);
    case 'workLoad': return back('work', { work: read(WORK) || {}, activity: {} }); // {} and not nothing: the app's own first presets need its assistants
    case 'workSave': return write(WORK, m.work);
    case 'copyText': return void copy(m.text);
    case 'openUrl': return open(m.url);
    case 'pickFile': return pickFile(m, (d) => back('filePicked', d));
    case 'exportText': return download(m.name, new Blob([m.text], { type: 'text/plain;charset=utf-8' }));
    case 'exportPage': return download(`${m.name}.html`, new Blob([m.html], { type: 'text/html;charset=utf-8' }));
    case 'lib': // a picture or a sound made in the Lab
      if (m.op !== 'save') return back('lib', { error: 'Only the Windows app can do that.' });
      return void fetch(m.data).then((r) => r.blob()).then((b) => { download(m.name, b); back('lib', { ok: true, name: m.name }); }).catch(() => back('lib', { error: 'That could not be saved.' }));
    case 'alarms': return alarms(m.list || []);
    case 'focusAlarm': clearTimeout(focus); if (m.at) focus = setTimeout(() => { note(m.text, true); deliver({ type: 'focusDone' }); }, Math.max(0, m.at - Date.now())); return;
    case 'window': if (m.op === 'full') { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.().catch(() => {}); } return;
    case 'restart': return location.reload();
    default: // the rest is about Windows, and nothing on this page asks for an answer to it
  }
}
