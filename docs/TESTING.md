# Test results

Run with `npm test` (Vitest), `npm run typecheck`, `npm run lint`, `npm run build`. CI runs the same steps without API keys (`.github/workflows/ci.yml`; it has not run on GitHub yet because the repository has not been pushed).

## Automated (all passing: 31/31)
**Computer vision on synthetic images** (`tests/cv.test.ts`): PT-01 photos warped by known homographies plus clutter, lighting, blur and occlusion. Pass criterion: every control centre within 2% of the photo diagonal.

| Case | Method | Inliers | Max error |
|---|---|---|---|
| straight | features | 120/171 | 0.8 px |
| rotated-25 | features | 73/94 | 0.6 px |
| small-far | marker+features | 58/92 | 1.6 px |
| perspective | features | 46/81 | 1.1 px |
| dim | features | 53/89 | 1.2 px |
| blurred | marker+features | 104/198 | 1.3 px |
| occluded | features | 138/175 | 0.4 px |
| unrelated image | rejected | | |
| wrong reference | rejected | | |

Also: geometric validation rejects mirrored/collapsed/exploded poses; marker-only registration 4.0 px; all 10 fixture controls found by contour detection; quality scoring flags dark and blurred images; the sticker's ArUco marker is detected.

Found and fixed by these tests: an ORB parameter bug; ArUco IDs read from the wrong matrix axis; **wrong homographies on small/blurred images passing validation** (fixed with the inlier-spread rule); marker-only extrapolation errors of ~75 px (fixed with marker-rectified re-matching).

**Logic** (`tests/logic.test.ts`): exact press counts from dial defaults; “until” when state is unknown; confirmed readings choose TEMP +/− with exact counts; invented controls/settings/actions rejected; setting-wiping plans rejected; restrictions enforced; Hindi/Hinglish templates keep labels; every owner task and offline answer compiles; Hinglish/Hindi/English intent matching; restriction and report detection; unsafe screen; ticket structuring; shape/OCR fusion; homography and cover mapping.

## Browser tests performed (desktop browser pane, camera blocked)
- Photo mode on `/m/pt01/scan` with a 25°-rotated synthetic photo: matched by 61 features; rings on POWER and MODE, display watch ring; dim spotlight.
- Instant scan with the rotated photo: 8 grid labels read by per-shape OCR, category *Air-conditioner remote* with evidence; “AC thanda karna hai” → **TEMP −** (Hinglish UI).
- Owner/guest in two tabs: report → ticket appeared live (Noise or vibration); Out of service → guest page interrupted, Washer 03 suggested; owner note delivered.
- Owner flow: create machine from sample photo, drag box, save; private edit token accepted, wrong token 403 (read and write); unknown machine 404; fake image 400.
- Mobile 390 px guest page: follow-zoom on controls, state-aware steps.
- Clean clone: `npm ci`, typecheck, lint, 31 tests, production build all pass.

## Not tested
- **Live camera tracking on a physical phone** (frame rate, reacquisition time, real lighting). The worker reports fps in the scanner footer for measurement.
- Real AC remotes / washing machines.
- Any live Claude API call (no key was configured; 0 API calls made).
- Speech recognition and read-aloud on real devices.
- GitHub Actions run.
