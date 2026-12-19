# AI and computer-vision pipeline

Principle: **AI for meaning, computer vision for geometry, code for truth.** AI never supplies a coordinate that is drawn without a geometric check, and no AI plan reaches a guest without passing the deterministic engine.

## 1. How machine recognition works
- **Registered machine (Mode B).** Identity comes from the QR code (`/m/<id>`). The camera frame is then *matched* against that machine's stored reference photo; a successful, validated homography is the evidence that the camera is looking at that machine. If matching fails, the UI says *Scanning* / *Tracking lost*; it never assumes.
- **Instant scan (Mode A).** The category is recognised from printed words read by OCR (`lib/detect-local.ts → recogniseCategory`): e.g. two or more of TEMP, MODE, FAN, SWING… → *Air-conditioner remote*. The evidence words are shown. Status is `category_only` or `unknown`; a make/model is never claimed.

## 2. How control detection works
`public/cv/ptcv.js → detectButtons`:
1. Gaussian blur → Canny edges → morphological close → contours.
2. For each contour: rotated minimum-area rectangle, size and aspect limits, convex-hull solidity against that rectangle (≈0.79 round, ≈1 rectangular), closedness, and rejection of solid blobs (print texture, shadows).
3. Non-maximum suppression removes inner/outer duplicates.

Labels: each shape's interior is de-rotated, trimmed, upscaled to 64 px, Otsu-binarised and read by Tesseract in single-line mode (`labelCrops`, `ocrCrops`). Text is attached **to the shape it sits in**, so an OCR text box is never mistaken for the button. Short or low-confidence readings are discarded. With live AI on, Claude's labelled boxes are accepted only where they overlap a detected shape (IoU > 0.3).

Owners correct everything in the editor (drag, resize, rename, add, delete, mark reviewed). Only reviewed configurations are presented as verified.

## 3. How visual tracking works
Worker: `public/cv/worker.js`, shared core: `public/cv/ptcv.js → register`.
1. Reference photo → grayscale at ≤800 px → ORB (1,200 features, Harris score).
2. Each camera frame (≤640 px) → ORB → kNN matching with Lowe's ratio test **and** a mutual best-match check → RANSAC homography (5 px).
3. **Validation**: finite and convex projected panel, not mirrored, plausible size (1.5%–2,500% of frame), opposite-side ratio < 3.5, ≥ 20 inliers, inlier ratio ≥ 0.35, and inliers spread over ≥ 12% of the panel. (The spread test was added after the synthetic suite showed clustered wrong matches passing.)
4. **Marker fallback**: if features fail and the machine has a calibrated ArUco marker (4×4_50), the marker pose is used to rectify the frame back to reference scale, features are matched again and the homographies are composed (`marker+features`). Marker-only poses are used only if refinement fails.
5. Between full registrations, inlier points are tracked with pyramidal Lucas-Kanade optical flow; the homography is re-estimated with RANSAC and re-validated. Full re-registration at least every 12 frames, or as soon as flow fails.
6. Small motions are smoothed; jumps snap immediately. If no valid pose arrives for 600 ms the state becomes **Tracking lost** and every highlight is removed.

## 4. How coordinate projection works
Controls are stored as boxes normalised to the reference photo (0–1). The worker returns `Hn = S_frame⁻¹ · H · S_ref`, a homography from normalised reference to normalised frame coordinates, so image sizes never leak between stages. The main thread projects each box corner through `Hn`, then maps frame coordinates to screen pixels with the exact `object-fit: cover` (live video) or `contain` (still photo) transform (`lib/geometry.ts → fitMapper`). The ring is the projected quadrilateral, so it follows rotation and perspective.

## 5. How AI and computer vision interact
| Task | Who |
|---|---|
| Find the panel, track it, locate controls | Computer vision (on the phone) |
| Read printed labels | OCR (on the phone) |
| Understand “Mujhe jaldi kapde dhone hain” | On-device matcher; Claude structured output when configured |
| Decide which steps are valid, count presses, enforce rules | Deterministic engine (`lib/engine.ts`) |
| Write the instruction text | Templates in 4 languages (`lib/i18n.ts`), labels never translated |
| Summarise a complaint | Rules; Claude when configured (safety flags from rules always kept) |

No video frame is sent to an AI API. Claude calls use `messages.parse` with Zod schemas (`output_config.format`), adaptive thinking and configurable effort; the model ID comes from `ANTHROPIC_MODEL`.

## 6. How unreliable detections are handled
- Homographies failing any validation rule are discarded; the UI shows *Scanning* or *Tracking lost* instead of a guess.
- Still-photo registration that fails switches to manual 4-tap alignment, clearly labelled.
- Detected shapes without a readable label are named “Button n” and flagged unverified.
- Quality checks (sharpness, brightness, glare, contrast) produce concrete hints (“Hold your phone steady”, “Move closer…”).

## 7. How equipment-specific instructions are validated
`compilePlan` simulates the machine: dial positions, programme-dependent options and defaults, shared state between paired buttons (TEMP + / TEMP −), linear vs cyclic settings. It rejects unknown controls, unsupported actions or settings, and plans where a later dial turn would wipe an earlier setting, and it enforces owner restrictions on the final state. Press counts are computed only when the starting state is known (a dial default or a reading the guest confirmed); otherwise steps say “until the display shows …”. Out-of-service machines are refused by the API and the guest UI interrupts guidance live.
