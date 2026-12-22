# skyvaint.com

Portfolio and commission site for skyvaint, a Roblox developer. It's plain HTML, CSS and JS, plus two small serverless routes in `api/`.

## Files

| Path | What it is |
| --- | --- |
| `portfolio.js` | **All editable content**: games, showreel chapters, system clips, UI shots, studios, tools, client quotes and contact links |
| `index.html` | Page structure, pricing, FAQ and terms text. The attributes the 3D scene reads are explained at the top of `assets/scene.js` |
| `assets/style.css` | The look: black or white pages, with purple, cyan, blue and pink as the only colours. `noscript.css` is the plain version for browsers without JavaScript |
| `assets/site.js` | Rendering, live stats, big numbers, clips, gallery, form |
| `assets/scene.js` | The live 3D scene behind the page (WebGL2): black hole, fighter, particles and the mesh between black and white pages |
| `assets/mesh.js`, `assets/melt.js` | The page switch, and clips melting into each other |
| `assets/ink-gl.js`, `assets/fx.js` | Shared graphics helpers; cursor and motion settings |
| `assets/clips/` | Silent gameplay clips (`.mp4`) with a poster of the same name (`.webp`), plus `reel.mp4` |
| `assets/vfx/`, `assets/sfx/` | Overlays and a hover sound from an earlier version, not used right now |
| `assets/ui/`, `assets/games/`, `assets/brand/` | UI gallery, saved Roblox thumbnails and icons, avatar, favicon and `share.jpg` (the picture shown when the link is posted) |
| `api/stats.js` | `GET /api/stats?ids=…`: live Roblox players, visits, favorites and likes, cached for 60s |
| `api/commission.js` | `POST /api/commission`: validates the form and posts it to the Discord webhook |
| `dev_server.py` | Local preview that imitates both routes |

## Edit content

- **Games**: add an entry to `games` in `portfolio.js` with its `universeId` and `placeId`. Live numbers come from Roblox; `snapshot` is shown only when Roblox can't be reached. Save thumbnails as `assets/games/<universeId>-1.webp` (up to `-3`) and the icon as `-icon.webp`.
- **Trailers**: set `trailer` to an `.mp4`/`.webm` in `assets/` (it plays muted on the card) or to a YouTube link (it plays in the details view).
- **UI**: drop images in `assets/ui/` and append them to `ui`.

- **Showreel**: replace `assets/clips/reel.mp4` and set each chapter's start second in `reel`.
- **Systems**: add an entry to `systems` with a clip and its poster.
- **Client quotes**: add entries to `testimonials`. The section stays hidden while it is empty.
- **Direct links**: `/?for=investors`, `/?for=studios` and `/?for=devs` open the page on that tab.

## Motion and weak devices

- The 3D scene lowers its own resolution and particle count when frames get slow, and phones start with a third of the particles.
- Without WebGL2, with "reduce motion" switched on in the system, or after **Pause motion** in the footer, visitors get a still black and white version with every feature.
- After changing a file in `assets/`, raise the `?v=` number in `index.html` so returning visitors get the new version.

## Discord webhook (commission form)

The site is served by GitHub Pages, which can't keep secrets, so the form posts to Discord straight from the visitor's browser.

- The real URL lives only in `.env`, which is git-ignored.
- `python build_relay.py` writes a **scrambled** copy to `assets/relay.js`. It isn't plain text, so leak scanners don't delete the webhook, but it is obfuscation, not security.
- The browser allows 3 sends per 10 minutes, and the form has a hidden spam trap.
- **If the webhook gets spammed:** delete it in Discord, create a new one, put it in `.env`, run `python build_relay.py`, then commit and push.
- If the site ever moves to Vercel, `api/commission.js` is used instead and keeps the webhook fully server-side. Set `DISCORD_WEBHOOK_URL` in Vercel. The form tries `/api/commission` first and falls back to the relay.

## Run locally

```
python dev_server.py --live   # http://localhost:8417 — the form really posts to your Discord
python dev_server.py          # same, but the form is a dry run and only prints
```

## Deploy

Commit and push to `main` of `skyvaint/skyvaint.dev`. GitHub Pages publishes it to skyvaint.com within a minute or two. Keep the `CNAME` file.
