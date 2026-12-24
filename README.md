# skyvaint.com

Portfolio and commission site for skyvaint, a Roblox developer. It's plain HTML, CSS and JS, plus two small serverless routes in `api/`.

## Files

| Path | What it is |
| --- | --- |
| `portfolio.js` | **All editable content**: games, showreel chapters, system clips, UI shots, studios, tools, client quotes and contact links |
| `index.html` | Page structure, pricing, FAQ and terms text. The attributes the 3D scene reads are explained at the top of `assets/scene.js` |
| `assets/style.css` | The look: black pages, with purple, cyan, blue and pink as the only colours. `noscript.css` is the plain version for browsers without JavaScript |
| `assets/site.js` | Rendering, live stats, big numbers, clips, gallery, form |
| `assets/scene.js` | The live 3D scene behind the page (WebGL2): black hole, fighter, particles and the moving mesh between pages (where `data-band` starts or ends) |
| `assets/mesh.js`, `assets/strokes.js` | The page switches: five ink slashes over a net, and the pink and blue kamehameha between the portfolio and the dev grounds |
| `assets/melt.js` | Clips melting into each other |
| `assets/acts/`, `assets/sfx/` | The pictures and the recordings those switches use |
| `assets/ink-gl.js`, `assets/fx.js` | Shared graphics helpers; cursor and motion settings |
| `assets/clips/` | Silent gameplay clips (`.mp4`) with a poster of the same name (`.webp`), plus `reel.mp4` |
| `assets/vfx/`, `assets/sfx/` | Overlays and a hover sound from an earlier version, not used right now |
| `assets/ui/`, `assets/games/`, `assets/brand/` | UI gallery, saved Roblox thumbnails and icons, avatar, favicon and `share.jpg` (the picture shown when the link is posted) |
| `api/stats.js` | `GET /api/stats?ids=…`: live Roblox players, visits, favorites and likes, cached for 60s |
| `api/commission.js` | `POST /api/commission`: validates the form and posts it to the Discord webhook |
| `dev/_src/` | **Text of the dev grounds** (`/dev/`, utility, updates, about, profiles, links, FAQ). `build_dev.py` turns it into the pages |
| `utility/` | **skyvaint utility in the browser** (`/utility/`). Built by `build_utility.py` from a released version of the app; only `utility/_src/` is written by hand |
| `assets/dev.js`, `assets/dev.css`, `assets/dev/` | The dev pages: live versions from GitHub, page switch, small tools, look and app pictures |
| `assets/sound.js` | Sounds of the whole site, calculated in the browser: drums, wooden blocks, a blade, a beam, and the koto string on everything you point at. The YOOOO between pages is a recording: `yo` and `yoHit` in `portfolio.js` |
| `assets/gate.js` | The PORTFOLIO / DEV GROUNDS entrance, and the way between the two |
| `gudinland/` | **The Les Gudins manga**: one folder per scan (`00.webp` is the cover, then `01.webp`, `02.webp` ...). To add one, drop its pages in, add it to `gudinland/_src/scans.json` and run `python build_gudinland.py` |
| `assets/gudinland.css`, `assets/gudinland.js` | The manga shelf and the right-to-left reader |
| `dev_server.py` | Local preview that imitates both routes |

## Edit content

- **Games**: add an entry to `games` in `portfolio.js` with its `universeId` and `placeId`. Live numbers come from Roblox; `snapshot` is shown only when Roblox can't be reached. Save thumbnails as `assets/games/<universeId>-1.webp` (up to `-3`) and the icon as `-icon.webp`.
- **Trailers**: set `trailer` to an `.mp4`/`.webm` in `assets/` (it plays muted on the card) or to a YouTube link (it plays in the details view).
- **UI**: drop images in `assets/ui/` and append them to `ui`.

- **Showreel**: replace `assets/clips/reel.mp4` and set each chapter's start second in `reel`.
- **Systems**: add an entry to `systems` with a clip and its poster.
- **Client quotes**: add entries to `testimonials`. The section stays hidden while it is empty.
- **Direct links**: `/?for=investors`, `/?for=studios` and `/?for=devs` open the page on that tab.

## Dev grounds

Edit the files in `dev/_src/`, never the built `dev/**/index.html`, then run:

```
python build_dev.py           # builds the pages
python build_dev.py --notes   # also saves the newest release notes, shown when GitHub can't be reached
```

New versions of skyvaint utility show up by themselves. After changing a file in `assets/`, raise `V` in `build_dev.py` together with the number in `index.html`.

## The utility in the browser

`/utility/` is the app's own page with `utility/_src/web.js` in the place of Windows. It has Classes, Lab, Work, Time and Settings; everything that needs Windows is left out (`utility/_src/trim.js`). What a visitor does is kept in their browser and sent nowhere.

After a new version of the app is released:

```
python build_utility.py <GameLauncher folder>          # the newest released version
python build_utility.py <GameLauncher folder> v4.3.1   # or a chosen one
```

It reads the released version from the app's Git history, never unfinished files. If the app changed in a place the build depends on, it stops, says where, and changes nothing. Edit `PATCHES` in `build_utility.py`, never the built files.

## Motion and weak devices

- The 3D scene lowers its own resolution and particle count when frames get slow, and phones start with a third of the particles.
- Without WebGL2, with "reduce motion" switched on in the system, or after **Pause motion** in the footer, visitors get a still black version with every feature.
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

## Performance mode

The button at the bottom right of every page (`assets/fx.js`, styles at the end of `assets/style.css`) swaps the 3D scene for pictures of it in `assets/still/`, plays one clip at a time and uses simple page switches. It turns itself on when the device is weak (a guess in each page's `<head>`), when there is no usable graphics card, or when the scene measures itself as too slow (`assets/scene.js`). What a visitor picks by hand is remembered and always wins.
