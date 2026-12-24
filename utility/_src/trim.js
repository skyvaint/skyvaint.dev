// What the page on skyvaint.com leaves out, because it needs Windows. build_utility.py puts these into the app's own files.
import { send } from './host.js';

export const APP = '/dev/utility/'; // where the Windows app is

// ---- Settings: the groups that stay, and the parts and lines inside them that go
const GROUPS = ['look', 'maker', 'modes', 'scene', 'planet', 'sky', 'page', 'type', 'mouse', 'keys', 'start', 'sound', 'mix', 'work'];
const PARTS = ['This PC', 'Each program', 'When a game starts', 'With Windows', 'The window', 'Bars, widgets and lights', 'Folders to read code from', 'Terminal'];
const LINES = ['Moves with your music', 'Its sound', 'Your sound file', 'Show the memory', 'Count programs by itself', 'Which programs', 'Play the last game again', 'Pick a game for me', 'Hide to the tray', 'My own ambience'];
export function groups(all) {
  const l = all.filter((g) => !g.length || GROUPS.includes(g[0])).filter((g, i, a) => g.length || (i && a[i - 1].length)); // never two spaces in a row
  while (l.length && !l.at(-1).length) l.pop();
  return l.map((g) => (g.length ? [g[0], g[1], g[2], (again) => g[3](again).filter((p) => !PARTS.includes(p[0])).map((p) => [p[0], p[1].filter((s) => !(s && LINES.includes(s.title))), ...p.slice(2)])] : g));
}

// ---- Ctrl+K
const GONE = ['Look for new games', 'Go back to an older version', 'Hide to the tray', 'Play the last game again', 'Pick a game for me', 'Fix application', 'Clips', 'Desktop skins', 'Install tools', 'Help and tutorials', 'Wallpaper studio', 'Hear yourself (microphone)', 'Use skyvaint as my browser for every link'];
export const finds = (l) => [...l.filter((x) => !GONE.includes(x.name)), { name: 'Get the Windows app', more: 'download install games', kind: 'skyvaint.com', ic: 'download', w: 1, run: () => { location.href = APP; } }];

// ---- the menu that Escape opens
export const leaving = (rest) => [
  { head: 'skyvaint utility' },
  { icon: 'clock', label: 'Rest', sub: 'The planet becomes a clock', run: rest },
  { icon: 'full', label: 'Full screen', sub: 'F11', run: () => send('window', { op: 'full' }) },
  { icon: 'download', label: 'Get the Windows app', sub: 'Your games, friends and desktop too', run: () => { location.href = APP; } },
  { icon: 'back', label: 'Back to skyvaint.com', run: () => { location.href = '/dev/'; } },
];

// A place that is not here: web addresses open in a new tab.
export function elsewhere(name, args) {
  if (name !== 'browser') return false;
  const url = args.url || (args.q ? 'https://www.google.com/search?q=' + encodeURIComponent(args.q) : ''); if (url) send('openUrl', { url }); return true;
}
