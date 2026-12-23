# ShootOnce

Record once, export for every platform. One high-resolution master video becomes
correctly framed exports for Instagram Reels, Instagram feed, LinkedIn, YouTube and
YouTube Shorts in one tap. Everything runs on the phone.

The app name lives in one place: [src/config/app.json](src/config/app.json).

## Stack

| Part            | Choice                                                                                                                                         |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| App             | Expo SDK 58 (React Native 0.88), TypeScript strict, expo-router, **development build** (not Expo Go)                                           |
| Camera          | react-native-vision-camera 5 (Nitro Modules)                                                                                                   |
| Pro camera      | Local Expo module [modules/pro-camera](modules/pro-camera): Kotlin + Camera2 + MediaRecorder (Android only): manual ISO / shutter / focus / WB |
| Frame analysis  | react-native-vision-camera-worklets + react-native-worklets (zebra, focus peaking, histogram)                                                  |
| Sharing         | expo-sharing (React Native's Share cannot share a video file on Android)                                                                       |
| Video engine    | Local Expo module [modules/video-engine](modules/video-engine): Kotlin + AndroidX Media3 1.11.2; Swift + AVFoundation (stub for now)           |
| State / storage | Zustand, expo-sqlite, expo-file-system                                                                                                         |
| i18n            | i18next + expo-localization (English, Hindi)                                                                                                   |

`ffmpeg-kit` is not used: its npm package is marked "no longer supported".

## Folder layout

```
src/app/          expo-router routes (thin: they only mount feature screens)
src/core/         pure TypeScript shared by Android and iOS: presets, crop math,
                  trim/speed, encoding choices, export job model. 100% unit-tested.
src/features/     capture, library, editor, export, settings (screens + hooks)
src/db/           SQLite migrations and repositories
src/i18n/         English and Hindi strings
src/services/     safe access to native modules
src/store/        Zustand stores
src/ui/           shared UI pieces
modules/video-engine/   native bridge: probe, exportVariant, cancel, frames, audio loudness,
                        export foreground service, thermal state
modules/pro-camera/     Camera2 Pro mode: camera list, preview view, manual controls, recording
docs/FEATURES.md  feature roadmap per phase
```

Rules: `src/core` may not import React Native, Expo or app code (ESLint enforces it).
Native code takes fully resolved jobs from `src/core` and decides nothing.
No source file may exceed 400 lines (`npm run check:length`).

## Build an APK on Expo (EAS), no Android Studio needed

The cloud builds the app; you only need Node.js and an Expo account (free tier works).

```powershell
npm install                 # first time only
npm install -g eas-cli      # Expo's build tool
eas login                   # your expo.dev account
eas init                    # creates the project on expo.dev and prints its ID
```

`eas init` may try to write the ID into an app config it cannot edit (ours is
`app.config.ts`). Copy the printed project ID into `easProjectId` in
[src/config/app.json](src/config/app.json).

```powershell
npm run build:apk:dev       # development APK: loads JS from your PC's Metro (npm start)
npm run build:apk           # preview APK: JS bundled inside, works without a PC
```

When the build finishes, EAS shows a link and a QR code. Open it on the phone, download
the APK and install it (allow "install unknown apps" for the browser once).

- With the **development** APK: run `npm start` on the PC; phone and PC must be on the
  same Wi-Fi. Open ShootOnce and pick the server shown in the terminal.
- Rebuild the APK only when native code changes (new native library, `app.config.ts`,
  `modules/video-engine`). JS changes reach the dev APK through Metro.

## One-time setup on Windows (only for local builds)

1. **Node.js 22.13 or newer** (`node -v`).
2. **Android Studio** (current stable) from https://developer.android.com/studio.
   In the installer keep _Android SDK_, _Android SDK Platform_ and _Android Virtual Device_.
3. In Android Studio → _Settings → Languages & Frameworks → Android SDK_:
   - _SDK Platforms_: install **Android API 36** (Expo SDK 58 targets 36, compiles with 37; install 37 if offered).
   - _SDK Tools_: **Android SDK Build-Tools**, **Android SDK Platform-Tools**, **Android Emulator**, **NDK (Side by side)**, **CMake**.
4. Set environment variables (PowerShell, then open a **new** terminal):

   ```powershell
   [Environment]::SetEnvironmentVariable('ANDROID_HOME', "$env:LOCALAPPDATA\Android\Sdk", 'User')
   [Environment]::SetEnvironmentVariable('JAVA_HOME', 'C:\Program Files\Android\Android Studio\jbr', 'User')
   $p = [Environment]::GetEnvironmentVariable('Path', 'User')
   [Environment]::SetEnvironmentVariable('Path', "$p;$env:LOCALAPPDATA\Android\Sdk\platform-tools", 'User')
   ```

   Check: `adb version` and `& "$env:JAVA_HOME\bin\java" -version`.

5. **Phone**: _Settings → About phone →_ tap _Build number_ 7 times → _Developer options →_
   turn on **USB debugging**. Connect by USB, accept the prompt, then `adb devices` must list it.

## Run (PowerShell, in this folder)

```powershell
npm install                 # first time only
npm run android:device      # builds the dev build and installs it on the USB phone
```

The first build takes several minutes. After that, for JS-only changes:

```powershell
npm start                   # Metro bundler; open the installed ShootOnce app
```

Rebuild native code (after adding a native library or changing app.config.ts):

```powershell
npm run prebuild            # regenerates ./android (it is generated, not committed)
npm run android:device
```

Emulator instead of a phone: start one from Android Studio's _Device Manager_, then `npm run android`.
The camera features need a real phone.

## Checks

```powershell
npm run typecheck      # TypeScript strict
npm run lint           # ESLint + Prettier rules
npm test               # all Jest tests
npm run test:core      # src/core with 100% coverage gate
npm run check:length   # no file over 400 lines
npm run ci             # everything above; same as GitHub Actions
```

## iOS (later)

Needs a Mac with Xcode 26.4+. `npx expo run:ios`. The Swift module compiles and every call
rejects with `ERR_NOT_IMPLEMENTED` until its AVFoundation body is written.
