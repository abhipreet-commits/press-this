<p align="center"><img src="public/icon.svg" width="72" alt="Press This logo"></p>

# Press This
### Point. Ask. Press.

> An AI-powered visual assistant for the physical world.
> Point your phone at a machine, say what you want in your language, and see exactly which button to press.

![Press This landing page](docs/screenshots/hero.jpg)

| Camera guidance on a registered machine | Instant scan of unseen equipment | Owner command centre |
|---|---|---|
| ![Ring on POWER of a 25°-rotated photo](docs/screenshots/scanner-power.jpg) | ![Controls detected by contours + OCR](docs/screenshots/instant-detection.jpg) | ![Guest report arriving live](docs/screenshots/owner-live-ticket.jpg) |

**Live demo:** https://press-this.onrender.com (free tier: first load after idle can take ~1 minute). **Demo video:** not recorded yet. All screenshots are from the running app (see [docs/TESTING.md](docs/TESTING.md) for what was and was not tested on a real phone).

## Quick start

Requires **Node.js 22.13+** (built and tested on Node 24).

```bash
git clone <repository-url>
cd press-this
npm install
npm run dev
```

Open http://localhost:3000. No API key, database account or cloud service is needed: the app runs in **local mode** with on-device computer vision, OCR, owner-verified guidance and a SQLite database created on first run.

- Try the camera flow on the printable test panel: open **/fixture**, print it (or show it on another screen), then **/m/pt01/scan** on your phone.
- Owner centre: **/owner**, local key `demo-owner` (set `OWNER_KEY` to change it).

---

## 01. The problem
Every machine comes with a manual. Nobody reads it. Guests in hostels, Airbnbs, offices and care homes face unfamiliar washers, AC remotes and coffee machines, in a language that isn't theirs. Owners answer the same questions and find out about broken equipment late.

## 02. Our solution
Press This puts a **visual instruction layer** on physical equipment. A phone camera finds the machine's panel, locates its physical controls and highlights the exact button for each step, in English, हिन्दी, Hinglish or Español. Every registered machine has a digital identity: verified control positions, supported tasks, house rules, service status and maintenance history.

## 03. How it works
1. **Point**: scan the QR sticker (or just open Instant scan). The camera view registers the live frame against the machine's reference photo.
2. **Ask**: type or speak: “Mujhe jaldi kapde dhone hain”, “make the room cooler”.
3. **Press**: a yellow targeting ring tracks the physical button. Next / Back steps through the sequence. Report a problem at any time.

## 04. Interactive demonstration
See [docs/DEMO.md](docs/DEMO.md) for a 60-second walkthrough and reproducible steps (multilingual, restrictions, offline, maintenance loop).

## 05. Key features
- **Three modes in one product**
  - **Verified machine** (`/m/<id>/scan`): reference-photo registration, owner-verified controls and tasks, house rules, live service status.
  - **Instant scan** (`/scan`): contour detection + per-shape OCR on unseen equipment, category recognised from printed words, clearly **unverified**.
  - **Owner command centre** (`/owner`): equipment, status, tickets, history, QR stickers, control editor.
- **Live AR-style tracking**: ORB features → RANSAC homography → validated projection, Lucas-Kanade optical flow between re-matches, ArUco marker fallback, and *Tracking lost* when the pose can't be trusted (highlights are hidden, never left stale).
- **Fallbacks**: still-photo guidance (labelled *Captured photo · not live*) and 4-tap manual alignment.
- **State-aware instructions**: knows that turning the dial resets the temperature, so press counts are exact. When the state is unknown it says “until the display shows 24°C”, and the guest can tell it what the display shows to get an exact count (with TEMP + / TEMP − chosen automatically).
- **Owner rules enforced in code** (e.g. “no 90°C”, “not below 18°C”).
- **Live maintenance loop**: guest report → structured ticket on the owner dashboard (SSE) → owner sets *Out of service* → the guest's open page stops guidance and suggests another in-service machine from the same group.
- **Printable QR stickers** with an ArUco tracking marker; QR codes never point at `localhost` (LAN address or `PUBLIC_BASE_URL`).
- Multilingual UI and instructions; speech input and read-aloud where the browser supports them.

## 06. What makes Press This different
A chatbot can describe a washing machine. It cannot point at *your* machine's button, knows nothing about its house rules, and can invent controls. Press This:
- grounds every highlight in **geometry from a verified reference** (or detected shapes), never in AI-invented coordinates;
- validates every AI plan against the machine's real controls, settings and state model before showing it;
- works **without an API key** for the core flow.

## 07. Technical architecture

```mermaid
flowchart LR
  subgraph Phone["Phone browser"]
    CAM[Camera / photo] --> PRE[Orientation + resize]
    PRE --> W["Web Worker · OpenCV.js<br/>ORB · RANSAC · LK flow · ArUco · contours"]
    W --> OV[SVG overlay · cover/contain mapping]
    PRE --> OCR[Tesseract OCR per shape]
    UI[Guest UI · speech] --> ENG[Deterministic engine<br/>validation · state · templates]
    ENG --> OV
  end
  subgraph Server["Next.js server (Node)"]
    API[API routes] --> DB[(SQLite · node:sqlite)]
    API --> SSE[SSE event bus]
    API --> AI[Claude · structured outputs<br/>optional]
  end
  UI -- request text --> API
  API -- validated plan --> ENG
  SSE -- status / tickets --> UI
  OWN[Owner command centre] <--> API
```

Details: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## 08. AI and computer-vision pipeline
Photo → preprocessing (orientation, ≤1600 px) → control detection (contours + rotation-aware OCR crops; Claude vision when configured, accepted only where it overlaps a detected shape) → normalised coordinates → owner verification → structured machine config → intent (on-device keyword/number matching; Claude structured output when configured) → deterministic validation and state simulation → template-written steps → registered overlay on the live frame.
Full explanation, including how unreliable detections are rejected: [docs/AI_PIPELINE.md](docs/AI_PIPELINE.md).

## 09. Installation
See Quick start. Optional HTTPS for phone camera testing is described in [docs/DEMO.md](docs/DEMO.md#testing-on-your-phone).

| Command | What it does |
|---|---|
| `npm run dev` | Dev server on `0.0.0.0:3000` (copies OpenCV/OCR assets first) |
| `npm run build` / `npm start` | Production build / server |
| `npm test` | 31 automated tests (CV ground truth + logic) |
| `npm run lint` / `npm run typecheck` | ESLint / TypeScript |
| `npm run gen:assets` | Regenerate the demo washer SVG and PT-01 fixture |

## 10. Environment variables
Copy `.env.example` to `.env.local`. All optional.

| Variable | Purpose |
|---|---|
| `ANTHROPIC_API_KEY` | Enables live AI: request understanding, photo reading, ticket summaries. Server-side only. |
| `ANTHROPIC_MODEL` | Default `claude-opus-5-5` |
| `PLAN_EFFORT` / `DETECT_EFFORT` | Model effort for planning (default `low`) / photo reading (`medium`) |
| `OWNER_KEY` | Owner centre key (default `demo-owner` for local demos only) |
| `PUBLIC_BASE_URL` | Base URL printed into QR codes |
| `PRESS_THIS_DB` | SQLite path (default `./data/press-this.db`) |

## 11. Running without API keys
Everything in the demo works: camera/photo registration and tracking, contour + OCR detection, owner-verified tasks matched on the device (English, Hindi, Hinglish, Spanish keywords and numbers), restrictions, maintenance tickets (rule-based summaries), dashboard and live status. The UI labels the source of every answer: *Owner-verified*, *AI plan, checked*, *Unverified* or *Offline demo · saved answer*.

## 12. Testing and validation
`npm test`: 31 tests, all passing at the time of writing. Highlights from the synthetic ground-truth suite (`tests/cv.test.ts`), using photos of the fixture warped by **known** homographies:

| Case | Method | Max control-centre error |
|---|---|---|
| straight | features | 0.8 px |
| rotated 25° | features | 0.6 px |
| perspective | features | 1.1 px |
| dim (30% light) | features | 1.2 px |
| occluded (hand over a corner) | features | 0.4 px |
| small & far | marker + features | 1.6 px |
| blurred | marker + features | 1.3 px |
| unrelated image / wrong reference | — | correctly rejected |

These are **synthetic** images. Real-phone results: see [docs/TESTING.md](docs/TESTING.md).

## 13. Security and privacy
- API key and owner key stay on the server; the owner session is an httpOnly cookie; per-machine edit links are hashed tokens.
- Camera frames are processed on the phone and not uploaded. Instant scan sends the photo to the AI provider **only** when live AI is on (the UI says so).
- Guest text, OCR text, owner notes and AI output are treated as untrusted data; AI plans are validated against stored configuration; guests cannot replace a registered machine's configuration.
- Safety screen (gas, wiring, medical devices, bypassing safety features) runs before any AI call; refusals are never retried on another model.
- Rate limits on AI, report, login and creation routes; image type and size checked from the file bytes.

## 14. Current limitations
- Live tracking has been tested on synthetic warps and still photos in a desktop browser, **not yet on a physical phone** (the dev preview blocks the camera).
- Feature tracking needs a textured, mostly flat panel. Plain glossy remotes need the ArUco sticker beside them or manual alignment.
- On-device OCR reads labels well on roughly front-on photos; strong perspective defeats it (shapes are still found and can be named by the user or by AI).
- Instant scan recognises categories (AC remote, washer) from printed words only; it never claims a make or model.
- Automatic display verification (reading the LCD to confirm “24°C”) is **not implemented**; guests confirm readings by choosing what they see.
- Single-process event bus and SQLite: fine for one property / one server, not for multi-instance hosting.
- Mobile camera APIs need HTTPS (or localhost).

## 15. Business model
Per-machine subscription for operators of shared equipment (hostels, short-term rentals, hotels, offices, laundromats, care homes): stickers + dashboard + maintenance loop. Pilot pricing to be validated with operators; no customers yet.

## 16. Future roadmap
Seven-segment display reading for automatic verification · more categories (TV remotes, printers, coffee machines) · multi-property accounts · Postgres + hosted pub/sub · technician assignment and SLAs · usage analytics from real guest sessions.

## 17. Team and contributions
Built for a hackathon by the repository owner, with AI pair-programming assistance (see below).

## 18. AI tools and third-party dependencies
- Development: code written with Claude Code (Anthropic) as an AI pair programmer; commits are co-authored accordingly.
- Runtime AI (optional): Anthropic Claude via the official `@anthropic-ai/sdk`.
- Libraries: Next.js, React, Zod, OpenCV.js (`@techstark/opencv-js`), Tesseract.js, `qrcode`. The English OCR model is downloaded from the Tesseract CDN on first use.
- All demo artwork (washer illustration, PT-01 fixture) is original and generated by scripts in `scripts/`.
