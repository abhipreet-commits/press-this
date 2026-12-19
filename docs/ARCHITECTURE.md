# Architecture

```
app/                    Next.js App Router pages + API routes
  m/[id]/               Guest page (QR destination)        m/[id]/scan  camera guidance
  scan/                 Instant scan (unregistered equipment)
  owner/                Owner command centre                new/, edit/[id]  onboarding + editor
  s/[id]/               Printable QR sticker (+ ArUco)      fixture/     printable test panel
  api/plan              Request → validated guidance (AI optional, cached per machine version)
  api/detect            Photo → controls via Claude vision (optional)
  api/machines[...]     Create / edit (owner cookie or private edit token) / status
  api/tickets[...]      Guest reports, owner ticket updates
  api/stream            Server-Sent Events (guest: own machine status; owner: everything)
components/             Scanner (camera + overlay), InstantScan, GuestApp, OwnerDashboard, Editor…
lib/
  engine.ts             Validation, state simulation, press counts, restrictions
  i18n.ts               Instruction templates + UI strings (en, hi, Hinglish, es)
  intent.ts             On-device intent matching against verified tasks
  detect-local.ts       Shape + OCR fusion, category recognition, pointing
  geometry.ts           Homography helpers, cover/contain mapping
  cv-client.ts          Main-thread wrapper for the CV worker
  ocr-client.ts         Tesseract.js (self-hosted worker/core)
  ai.ts                 Claude calls (structured outputs), server-only
  store.ts              SQLite (node:sqlite): machines, images, tickets, events
  bus.ts / owner.ts     Event bus for SSE / owner key auth
  demo.ts               Seed equipment, tasks, restrictions, offline answers
public/cv/ptcv.js       OpenCV computer-vision core (browser worker + Node tests)
public/cv/worker.js     Web Worker: registration, tracking, analysis
scripts/                Asset generators (washer SVG, PT-01 fixture, ArUco grids, synthetic photos)
tests/                  Vitest: CV ground truth (synthetic) + logic
```

## Data flow: verified machine
1. Guest opens `/m/<id>/scan`. Server renders the public machine (no secrets).
2. Worker loads OpenCV.js, computes reference features (and marker calibration).
3. Frames → worker → validated `Hn` → overlay. No frame leaves the phone.
4. Request → on-device matcher or `/api/plan` → engine → steps (same engine in the browser for owner tasks and offline answers).
5. Report → `/api/tickets` → SQLite + event → owner dashboard (SSE).
6. Owner status change → SQLite + event → guest page interrupts guidance, shows in-service machines in the same group.

## Technical challenges and solutions
- **Wrong-but-plausible homographies.** Mutual matching + inlier count/ratio + spatial-spread test; failures surface as *Tracking lost*.
- **Small/far or blurry panels.** ArUco marker → rectify → re-match → compose (1.3–1.6 px error in tests vs ~75 px for marker-only).
- **Different screen sizes / cropping.** Everything normalised; exact cover/contain mapping; SVG overlay sized to the view.
- **State uncertainty.** Engine computes counts only from known state; otherwise “until”, plus guest-confirmed readings.
- **Multilingual intent without AI.** Keyword/number matching per verified task; Hindi/Hinglish/Spanish templates.
- **Hallucinated controls.** AI output must reference stored control IDs; AI boxes kept only where a detected shape agrees.
- **Network failure.** Core CV, owner tasks and offline saved answers run in the browser; service worker caches previously opened pages.

## Deployment notes
The app needs a Node server with a persistent disk (SQLite) and a single instance (in-process SSE bus), e.g. a small VM, Fly.io/Render/Railway with a volume. Serverless platforms would need Postgres and a hosted pub/sub; that is on the roadmap. Phones need HTTPS for the camera.
