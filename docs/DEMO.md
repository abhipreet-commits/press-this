# Demo guide

## 60-second walkthrough
1. **Landing (5 s).** “Point. Ask. Press.” The hero panel is the real engine playing owner-verified tasks in four languages.
2. **Point (15 s).** Open `/m/pt01/scan` on a phone and aim at the printed PT-01 test panel. The status pill goes *Scanning → Machine matched*; dashed outlines appear on the verified controls and follow the sheet as you move it.
3. **Ask (10 s).** Tap “Make the room cooler”, or type “AC thanda karna hai”.
4. **Press (20 s).** The yellow ring locks onto **POWER**, then **MODE** (display ring dashed: “until the display shows Cool”), then **TEMP −**. Pick “Display shows now: 27°C” and the step becomes “Press TEMP − 3 times”. Cover the sheet with your hand: *Tracking lost*, the ring disappears; uncover it and it re-locks.
5. **Maintain (10 s).** Report “It's making a weird noise”. On a laptop at `/owner` (key `demo-owner`) the ticket appears live; click **Out of service** on Washer 01 and the guest page for `/m/demo` switches to “temporarily unavailable, try Washer 03”.

## Reproduce the main experience
```bash
npm install && npm run dev
```
- Print `/fixture` at 100% (or show `public/fixture/pt-01.png` full-screen on a second device).
- Phone: open the app over HTTPS (below), go to `/m/pt01/scan`, allow the camera.
- No camera? On the scan page use **Upload photo** with any image from `tests/fixtures/` (e.g. `rotated-25.png`).

## Five example requests
| Where | Request | Expected |
|---|---|---|
| `/m/demo` | Mujhe jaldi kapde dhone hain | 3 steps in Hinglish: Power → Program dial to **Quick Wash** → Start/Pause |
| `/m/demo` | मुझे कपड़े 40 डिग्री पर धोने हैं | Cotton; “check the display shows 40°C” (already the default) |
| `/m/demo` | Wash my bedsheets at 90 degrees | Blocked: the owner has switched off 90°C, with the owner's reason |
| `/m/pt01/scan` | make the room cooler | POWER → MODE until **Cool** → TEMP − until **24°C** |
| `/m/pt01/scan` | set it to 16 degrees | Blocked: “keep the AC at 18°C or warmer” |

## Multilingual
Type in Hindi (Devanagari), Hinglish or Spanish, or set the language picker on `/m/demo`. Physical labels (e.g. **Quick Wash**, **TEMP −**) are never translated.

## Owner restrictions
`/edit/demo?k=demo` (demo machine) or Owner centre → *Edit controls* → **House rules**. Rules are checked by the engine on the plan's final state, whatever the request says.

## Offline
- With no API key everything above works (on-device matching).
- `/m/demo` has an **Offline demo mode** switch with saved answers, clearly labelled.
- After one online visit, the service worker (production build) serves previously opened pages if the network drops. A first-ever scan needs a network to load the page.

## Testing on your phone
Phone camera APIs need HTTPS.
- **Option A:** `npm run dev:https` (self-signed certificate; accept the warning on the phone) and open `https://<laptop-LAN-IP>:3000`.
- **Option B:** any HTTPS tunnel to port 3000. Set `PUBLIC_BASE_URL` to the tunnel URL so QR stickers point there.
Plain `http://<LAN-IP>:3000` works for text and photo upload but not the live camera.

## Register your own remote
1. Put a printed QR sticker (it carries an ArUco marker) flat next to the remote's buttons.
2. `/new` → take a straight, well-lit photo filling the frame with the buttons and sticker.
3. Check the boxes (on-device detection, plus AI if configured): rename, resize, add missing ones, set **Role** (Power/Start), **settings** (e.g. Cool, Dry, Fan), **hold time**; tick “I've checked this control”.
4. Add house rules; save; print the sticker; scan it.

## Troubleshooting
- *Scanning* never turns into *Matched*: fill more of the frame with the panel, add light, avoid glare, or keep the sticker marker in view.
- Labels show as “Button n”: retake straighter and closer; or rename in review.
- QR opens `localhost`: set `PUBLIC_BASE_URL` or open the sticker page via the LAN address.
- Reset demo data: Owner centre → *Reset demo data*.
