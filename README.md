# I'm BUSY (忙着呢)

A chat-shaped answer to "where are you?". Someone you know asks for a photo; the
reply you compose is a single outgoing bubble — 24 scenes × four time slots, an
editable phone model and location, and a Send button that saves the photo with
real EXIF baked into the JPEG.

Live: <https://wblyy.github.io/im-busy/>

## What it does

- **A conversation, not a tool page.** The thread opens with two messages from
  someone asking where you are; the reply is one large outgoing bubble.
- **24 busy scenes** in 8 categories, as chips in the bubble plus a full sheet.
- **Time-aware**: the current hour decides the default scene, which photo slot
  is shown first, the chips, and the UI atmosphere colour.
- **Swipe** the photo to move between morning / afternoon / evening / night shots
  of the same scene.
- **Make your own**: the camera button in the chat bar takes or uploads a photo,
  then hands it to an image generator (see *Image generation*).
- **EXIF editor**: tap the badge on the photo to change phone brand/model,
  coordinates, or search an address; the sent JPEG gets the edited values.
- **Send = save.** On a phone this opens the share sheet (the photo can go
  straight into the chat you are in); desktop downloads it; in a cross-origin
  iframe it shows a long-press overlay instead of pretending a save happened.
- **English-first, bilingual** zh/en: a first visit is English (the audience is
  US/UK); the header toggle and `?lang=zh` switch to Chinese and it sticks.
- **Offline**: service worker caches the shell and scene photos on first use.
- **Two themes** mapped to WhatsApp's palette, light by default (beige wallpaper,
  white incoming, #D9FDD3 replies), dark on request (#0B141A / #202C33 / #005C4B);
  #00A884 primary, #53BDEB read ticks. Remembered per device, `?theme=dark`
  overrides for one visit.

## Stack

Vanilla ES modules + Vite 5, Vitest for unit tests, `piexifjs` as the only
runtime dependency. No framework by design: the whole app is one screen.

## Layout

```
src/
  main.js                 entry: mount app, register service worker
  app.js                  the chat shell: thread, reply bubble, send flow, camera
  components/
    photo-viewer.js       photo, swipe slots, dots, EXIF badge + editor sheet
    scene-selector.js     category grid, emits scenechange
    quick-pick-bar.js     five time-aware pills + More
    camera-capture.js     upload / camera / generate / retry
  services/
    exif.js               EXIF build + save (share → download → manual)
    photo.js              scene photo URLs, probing, preloading
    i18n.js               t(), language persistence, langchange event
    time.js               morning/afternoon/evening/night slots
    smart-defaults.js     default scene + quick picks per hour
    storage.js            localStorage that never throws
    manual-save.js        long-press save overlay for iframes
  data/
    scenes.js             all 24 scenes — the single source of truth
    categories.js         8 categories (emoji + bilingual label)
    devices.js            9 brands / 96 phone models for the EXIF editor
  styles/main.css         the whole visual system (tokens, both themes, layout)
  services/theme.js       dark/light preference, ?theme= override, first-paint script
  utils/html.js           esc() — required for every interpolated string
public/
  scenes/{id}/{slot}.{webp,jpg}   scene photos (26 MB total)
  icons/, manifest.json, sw.js
tests/                    Vitest: time, i18n, scenes, exif, photo, storage, theme,
                          escaping, locale parity, prompt coverage
docs/AUDIT.md             what was broken on the live build + optimisation plan
docs/UI.md                the visual system and why it changed
```

### Adding a scene

1. Append an entry to `SCENES` in `src/data/scenes.js` (`id`, `category`, `emoji`,
   `names`, `cameraHint`, `gps`).
2. Drop four photos into `public/scenes/{id}/`: `morning`, `afternoon`, `evening`,
   `night` (`.webp` preferred, `.jpg` accepted).
3. `npm test` — `tests/scenes.test.js` verifies every scene has all four slots.

## Image generation

The app POSTs to `VITE_GENERATE_ENDPOINT` (default `/api/generate`) with the
uploaded image, scene id and hint:

```json
{ "image": "data:image/jpeg;base64,…", "sceneId": "meeting",
  "sceneName": "In a Meeting", "sceneCategory": "work", "hint": "拍一下会议室" }
→ { "image": "data:image/jpeg;base64,…", "provider": "fal" }
```

GitHub Pages cannot answer that request (405), which is why the deployed build
used to fail at this step. `server/worker.js` is the missing piece: a Cloudflare
Worker that holds the provider key, builds a scene prompt from the request, calls
an image-editing model (FLUX Kontext / Gemini Flash Image / Seedream 4.0) and
returns the edited photo as a data URL.

```bash
# local, with a real key (same port the dev proxy expects)
PROVIDER=fal FAL_KEY=xxxx node server/live.mjs
npm run dev

# no key: echoes the uploaded photo, enough to exercise the UI
PROVIDER=mock node server/live.mjs

# production
cd server && npx wrangler deploy && npx wrangler secret put FAL_KEY
VITE_GENERATE_ENDPOINT="https://im-busy-gen.<subdomain>.workers.dev/generate" npm run build
```

Full setup, provider pricing and the API contract: [`server/README.md`](server/README.md).

## Develop

```bash
npm install
npm run dev        # http://localhost:5173/im-busy/  (base path matters)
npm run build      # → dist/, ready for GitHub Pages
npm test           # 43 unit tests
npm run preview    # http://localhost:8080/im-busy/
```

The app is always served under `/im-busy/`; `vite.config.js` sets `base` from
`VITE_BASE` if you need a different sub-path.

## Branches and deploy

| Branch | Contents |
| --- | --- |
| `dev` | Source of truth: `src/`, `public/`, tests, this README. |
| `main` | Build output only — what GitHub Pages serves at `/im-busy/`. |

Deploy = `scripts/publish.sh` on `dev`: builds, copies `dist/**` over `main` in a
throwaway worktree, commits and pushes. `main` is never edited by hand.

## Notes for the next person

- Every interpolated string goes through `esc()`. Copy containing quotes broke
  attribute values before this existed.
- The saved JPEG's EXIF must match the on-screen badge. `saveWithExif()` takes
  `{ device }` and the caller passes the viewer's edited location; do not
  reintroduce a second source of truth for the GPS point.
- `PROBE_CACHE` in `photo-viewer.js` is per-session only. A build-time photo
  manifest would remove the four HEAD requests per scene (see `docs/AUDIT.md`).
- The EXIF sheet is mounted on `<body>`, not inside the photo card: the card is a
  stacking context and would clip the sheet behind the quick bar.
- Colours, radii, shadows and easing come from tokens in `main.css`. A new
  component must look right in both themes and all four time-of-day tints.
