# Feature roadmap

Goal: a pro camera that matches what flagship phones and creator cameras offer, and
**one shoot does all the work**: record once, and every platform version, caption,
reframe and brand touch comes out of that single recording.

Legend: ✅ done · 🔜 planned in that phase · ➕ proposed addition (needs product owner OK) ·
📱 depends on the phone's hardware or OS; offered only when the device reports support.

## Phase 0 – Setup ✅

Expo dev build, TypeScript strict, lint/format/tests, CI, 400-line file limit,
`src/core` math with 100% coverage, video-engine module (Android: probe, encoder
capabilities, thermal state; iOS: stub), SQLite migrations, English + Hindi.

## Phase 1 – Pro capture ✅ (code done, waiting for a phone test)

| Feature                                                                 | Status / notes                                                |
| ----------------------------------------------------------------------- | ------------------------------------------------------------- |
| 8K / 4K / 1080p / 720p, 24–240 fps                                      | ✅ only what the device's formats list 📱                     |
| Lens switching ultra-wide / main / telephoto, zoom presets, pinch       | ✅ presets from the device's zoom range; smooth animated zoom |
| Tap to focus/expose, AE/AF lock, exposure compensation (1/3 EV)         | ✅ lock is a metering lock on Android (see limits)            |
| Stabilization, HDR (HLG / Dolby Vision / Log where listed), torch       | ✅ 📱                                                         |
| HEVC master when the device offers it, else H.264                       | ✅ follows the "Prefer HEVC" setting                          |
| Safe zones 9:16, 4:5, 1:1, 16:9 together; thirds grid; horizon level    | ✅                                                            |
| Timer 0 / 3 / 10 s, recording time, storage time left, low-storage warn | ✅                                                            |
| Thermal warning with "switch to 1080p"; stop on app background          | ✅                                                            |
| Teleprompter near the lens, 5 speeds, editable script                   | ✅                                                            |
| Library with the real recordings (SQLite)                               | ✅                                                            |
| Audio level meter                                                       | ✅ in Pro mode (Camera2 module); not in standard mode         |
| External / Bluetooth mic choice                                         | ❌ not built yet                                              |

## Phase 1B – Flagship extras ✅ partly

| Feature                                         | Status / notes                                                              |
| ----------------------------------------------- | --------------------------------------------------------------------------- |
| Manual ISO, shutter (with 180° rule), auto      | ✅ iOS only. VisionCamera 5.2 rejects manual exposure on Android            |
| Manual focus, white-balance lock                | ✅ Android in **Pro mode** (own Camera2 module `modules/pro-camera`)        |
| 10-bit HDR, Log, 120/240 fps                    | ✅ when the device lists them 📱                                            |
| **Dual camera (front + back in one recording)** | ✅ 📱 phones with concurrent-camera support; 1080p, no fps/HDR/stab choices |
| Focus peaking, zebra, histogram                 | ✅ standard mode, frame worklet; 8-bit SDR only                             |
| Wind noise reduction, stereo audio              | ❌ not exposed by VisionCamera 5.2                                          |

## Pro mode (Android, Camera2) ✅ code done, waiting for a phone test

Cinema-style screen: REC/STBY badge, HH:MM:SS:FF timecode, codec, and one tile each for
FORMAT, SHUTTER (angle), ISO, WB, FOCUS and EV. Tap a tile for its choices: shutter angles
45°–360° or Auto, ISO stops inside the sensor range, white-balance presets + AWB lock, focus
stops (∞ to 10 cm, only those the lens reaches) or AF, EV ±steps + AE lock, resolution / fps /
stabilization / torch. Lens chips by 35 mm-equivalent focal length, audio peak meter in dBFS,
storage time left, thermal advice, grid / safe zones / level. Shown only for back cameras that
report MANUAL_SENSOR. Limits: no HDR/10-bit in Pro mode, logical multi-cameras switch lenses
only by zoom, preview is portrait letterboxed.

### Multi-view monitor (Pro mode) ✅ code done, waiting for a phone test

The camera stream is drawn on the GPU (`PreviewRenderer.kt`) into several framings at
once, from one camera output: **Single**, **PiP** (9:16 big + 16:9 window, tap to swap),
**Split** (9:16 over 16:9) and **Angles** (wide / medium / close tiles). Framings come from
`src/core/capture/monitor.ts`, the same crop math the export uses. Pro mode now opens on
every non-LEGACY back camera; manual ISO / shutter only where the sensor allows it.

### Filming yourself alone ✅

30 s and 60 s self-timer (standard and Pro mode) and editor **auto-trim** (on by default):
the quiet walk to your spot and back to the phone is cut, from the sound of the take
(`takeBounds` in `src/core/smart/audio.ts`). Library rows show a thumbnail and duration.

## Phase 2 – Record once, export many ✅ code done, waiting for a phone test

Platform multi-select with live crop previews, draggable crop per variant, speed
0.5×/1×/2×/4×, shared or per-variant trim, export queue with progress and cancel,
foreground service on Android, gallery album + share sheet, HEVC when allowed else H.264,
bitrate from the YouTube reference table (`src/core/encoding.ts`).
Android export uses Media3 Transformer; HDR masters are tone-mapped to SDR. Editor: platforms,
crop per platform, trim, speed, multicam / silence cut / auto split toggles, "Export all".

## Phase 2B – "One shoot, all work" ✅ (face detection is Phase 3)

| Feature                                                                | Status                                              |
| ---------------------------------------------------------------------- | --------------------------------------------------- |
| **Virtual multi-cam**: wide / medium / close angles from one 4K master | ✅ `src/core/multicam/angles.ts`                    |
| Auto edit list: cuts between angles at pauses, no angle twice in a row | ✅ `src/core/multicam/edl.ts`                       |
| One-tap "Export all": every selected platform from one master          | ✅ editor + export queue                            |
| Auto split for Shorts/Reels max length                                 | ✅ `src/core/smart/autoSplit.ts`                    |
| Silence trimming                                                       | ✅ native loudness reading (MediaCodec decode)      |
| Auto thumbnail (sharp, well exposed, face)                             | ✅ native frame sampling; face detection is Phase 3 |
| Loudness normalisation                                                 | 🔜 target value to be taken from platform docs      |

## Phase 3 – Smart features 🔜

Auto-reframe with face/person tracking (native detection, smoothing in `src/core`),
on-device captions in Hindi, English and Hinglish (engine choice to be recommended
before building), caption styles, burn-in or `.srt`, brand kit (logo, intro, outro),
background music with ducking.

## Phase 4 – Publish 🔜 (plan first, needs a backend)

Instagram (Business/Creator) and LinkedIn via official APIs, OAuth on a server.
