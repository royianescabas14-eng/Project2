# Albion Zerg Board

A static, browser-only tactical planning board for Albion Online zergs. Think of a
basketball coach's whiteboard, but for a zerg: open the exact zone being fought
over, place every member on the map, assign weapons, draw kite routes and collect
sign-ups before the fight.

[![Live site](https://img.shields.io/badge/live-albion--zerg--board.vercel.app-2ea44f?style=flat-square)](https://albion-zerg-board.vercel.app)

**Live site:** <https://albion-zerg-board.vercel.app>

No build step, no backend, no accounts. Everything is plain HTML, CSS and
JavaScript, and all board data stays in the browser's `localStorage`.

## Features

- **Planner** — roster of zerg members with weapon, class, task and kite
  instructions. Switch between the world overview and **414 individual zone maps**
  (Outlands and Royal Continent), then drag member tokens and draw kite routes on
  the exact zone being fought over. Every zone remembers its own token positions
  and paths.
- **Kite paths** — select a member, click **Draw path**, then click the zone map to
  drop waypoints. Paths are drawn as glowing lines with arrows and a templated
  instruction such as "Kite from north-west to east via 2 waypoints." Paths can be
  edited, undone, cleared or cancelled, separately for each zone.
- **Weapon library** — all 155 Tier 8 weapon lines, grouped by type (Axe, Sword,
  Hammer, Mace, Bow, Crossbow, Dagger, Spear, Quarterstaff, every staff, War
  Gloves, Shield, Torch, Tome). Search and filter by warrior/hunter/mage.
- **Regrid planner** — plan each member's next weapon, apply swaps one at a time or
  all ready swaps at once, and keep a history of applied regrids.
- **Sign-up sheet** — collect IGN, weapon, class, task, availability and notes,
  then add players to the roster with one click (or all at once).
- **Portable board** — Export the whole board to JSON and Import it on another
  device or share it with a co-organiser.
- **Responsive** — works on a desktop, tablet or phone.

## Run locally

The site is fully static. Any static file server works:

```powershell
python -m http.server 8123
# then open http://127.0.0.1:8123/
```

Opening `index.html` directly also works in most browsers because all data and
assets are local, but a local server is recommended so the browser treats the
weapon data and icons normally.

## Deploy to Vercel (free Hobby plan)

The site is already deployed at <https://albion-zerg-board.vercel.app>. The Vercel
project `albion-zerg-board` is connected to this GitHub repository, so every push
to `main` deploys to production automatically.

The repository root is the site root. `index.html`, `styles.css`, `app.js`,
`data/` and `assets/` are the only files that need to be deployed.

### Option A — CLI (fastest for a local folder)

```powershell
vercel login
vercel --prod
```

The first deploy asks a few questions. Accept the defaults: link to a new
project, framework preset **Other**, no build command, output directory `.`.
`vercel.json` adds clean URLs and long-lived cache headers for icons and data.

### Option B — Git repository + dashboard

1. Push this folder to a GitHub/GitLab/Bitbucket repository.
2. Go to <https://vercel.com/new> and import the repository.
3. Framework preset: **Other**. Build command: none. Output directory: `.`.
4. Deploy.

`.vercelignore` keeps local scratch files (raw data dumps, source map images and
the fetch script) out of the deployment.

The Hobby plan is free for personal, non-commercial projects and includes
generous static hosting limits. Note that Vercel's Hobby terms do not allow
commercial use; use a Pro team if this board ever becomes commercial.

## Data and credits

- **Weapon data**: [OpenAlbion](https://openalbion.com) API v3, sourced from
  `ao-bin-dumps`. The generated copy lives in `data/weapons.js`.
- **Weapon icons**: Albion Online render service
  (`render.albiononline.com`), downloaded to `assets/weapons/` so the board works
  offline.
- **World map**: All Things Albion world map base image
  (`allthingsalbion.com/maps/world/base.webp`), stored as `assets/map.webp`.
- **Zone maps**: All Things Albion zone map art
  (`allthingsalbion.com/maps/<zone-id>.webp`), stored in `assets/zones/`. Zone
  names, tiers and bands come from the same open-world zone index.
- This is an unofficial fan tool, not affiliated with Sandbox Interactive.

## Project layout

```
index.html            single-page app shell and modals
styles.css            all styling, responsive layout
app.js                state, rendering, map drag/draw, localStorage
data/weapons.js       generated weapon dataset (tier 8)
data/zones.js         generated zone index (414 open-world zones)
assets/map.webp       Albion world map
assets/zones/*.webp   individual zone maps
assets/weapons/*.png  local weapon icons
assets/favicon.svg    favicon
scripts/fetch_assets.py   regenerates icons + data from weapons_t8.json
scripts/fetch_zones.js    rebuilds the zone index and downloads zone maps
vercel.json           Vercel static config
```

## Regenerating the weapon assets

`weapons_t8.json` is the tier-8 extract from the OpenAlbion API. To rebuild the
icons and `data/weapons.js`:

```powershell
python scripts/fetch_assets.py
```

## Regenerating the zone maps

`zone-meta.json` is the parsed open-world zone index. To re-download every zone
map and rebuild `data/zones.js`:

```powershell
node scripts/fetch_zones.js
```

The script skips images that already exist, so it only fetches missing zones.
