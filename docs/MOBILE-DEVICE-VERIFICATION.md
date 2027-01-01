# Mobile device verification procedure (Android, phone only)

## Quick start (one copy-paste block)

Run this whole block on the phone (Termux) or any shell with git and bash.
It fetches the branch, checks out the tip commit, runs the evidence collector,
and shows the file to send back.

```sh
cd ~
rm -rf Diwata
git clone https://github.com/Liyontrinity/Diwata.git
cd Diwata
git fetch origin diwata/native-app-control-foundation
git checkout diwata/native-app-control-foundation
git rev-parse HEAD
bash scripts/collect-device-evidence.sh
ls -la docs/evidence/
```

Send back the newest file `docs/evidence/device-run-*.txt` (and any in-app logs).
The script prints one line per register item with PASS / FAIL / SKIP /
MANUAL-NEEDED, the raw command, and the exit code. It never marks a manual item
PASS. Android-only items report SKIP with a clear reason when run on a non-Android
box.

---

This document is a procedure for Liyontrinity to run on an Android phone. No PC is required for the steps that can run on a phone. Steps that need a build machine are marked as such and are NOT RUN. Cloud test evidence is listed separately and is not device evidence. Cloud completion is not device certification.

Tested branch: `diwata/native-app-control-foundation`
Tested commit: the commit you checked out (run `git rev-parse HEAD` and record it; expected to be on branch `diwata/native-app-control-foundation`)
Cloud evidence commits: see "Cloud evidence" section.

## Prerequisites

- Android phone with Android 10 or newer recommended. Older versions may work but are not tested.
- Phone storage with at least 2 GB free.
- A network connection on the phone.
- Termux installed from F-Droid or the GitHub releases page. Do not install Termux from the Play Store (it is outdated).
- Optional: a file manager that can open APK files.
- Optional: `adb` is not available on a phone; log collection uses in-app logs and Termux.

## Supported Android version

- The app is an Expo (React Native) app. The minimum Android SDK is defined by the Expo SDK version pinned in `apps/mobile/package.json` and by the generated Gradle project. This repository does not hard-code a minimum SDK in `app.json`; the build output is the source of truth.
- Recommended test device: Android 13 or 14. Also test one device on Android 10 or 11 if available.
- All device checks below are NOT RUN until performed on real hardware.

## Termux setup (if needed)

Run these commands in Termux.

```sh
pkg update -y
pkg install -y git nodejs-lts python build-essential
node --version
git --version
```

Expected output: `node` prints a version (v20 or newer); `git` prints a version. If `node` is missing, install `nodejs` instead of `nodejs-lts`.

## Fetch this branch and the tested commit

Run in Termux (or any shell with git).

```sh
cd ~
rm -rf Diwata
git clone https://github.com/Liyontrinity/Diwata.git
cd Diwata
git fetch origin diwata/native-app-control-foundation
git checkout diwata/native-app-control-foundation
git rev-parse HEAD
```

Expected output: the last command prints `905ec8ac8bbe1cdc66dae11ababed77e54d1128e` (or the final commit hash recorded at the top of this file). If it prints a different hash, stop and report it.

Verify the working tree is clean.

```sh
git status --short
git diff --check
```

Expected output: both commands print nothing.

## Phone-compatible build / install / launch path

Building the Android app from source on the phone is NOT supported. The app needs the Android SDK, JDK, Gradle, and native modules that are not available in Termux. Do not attempt to build on the phone.

The supported alternative is to obtain a CI-built APK for the tested commit:

1. Open the Diwata repository in a browser on the phone: https://github.com/Liyontrinity/Diwata
2. Open the Actions tab and find the workflow run for commit `905ec8ac8bbe1cdc66dae11ababed77e54d1128e` (or the final commit hash).
3. Download the Android APK artifact from that run. If no artifact exists, the build has not been produced; stop and report that device verification cannot proceed.
4. Install the APK from the phone's Downloads folder. Allow "install from unknown sources" for the browser or file manager when prompted.

If no CI artifact is available, device verification cannot be performed on the phone alone. Do not invent a build path.

## Launch DIWATA and run the real-device registration flow

1. Launch the installed app from the app drawer.
2. Complete the first-run onboarding / registration flow with a test account.
3. Reach the main screen.

Expected output at each stage:
- Splash screen shows the app logo, then the main screen appears within 10 seconds.
- No crash dialog appears.
- The app is responsive to taps.

Record the time from tap to main screen: ______ seconds.

## Settings read / update / reset and persistence across restart

1. Open Settings in the app.
2. Read the current value of one setting (for example a plugin setting or appearance setting). Record it: ______
3. Change the setting to a new value.
4. Close the app completely (swipe away from recent apps).
5. Reopen the app.
6. Open Settings and read the same setting.

Expected: the value from step 3 is still present.

7. Reset the setting to its default.
8. Close and reopen the app.
9. Read the setting.

Expected: the default value from step 7 is still present.

Record: pass / fail and the observed values.

## Ghost-KV checks (no deadlock or legacy-store access where observable)

Ghost-KV runs inside the app process. On a phone it cannot be exercised directly without developer tooling. The checks below are observable proxies:

1. Install and enable one plugin that stores settings (for example a plugin with a numeric setting).
2. Change the plugin setting twice in quick succession.
3. Close and reopen the app.

Expected: the last value persists; the app does not hang; no "not responding" dialog.

4. Rapidly switch between two plugins' settings screens five times.

Expected: no hang, no crash.

Record: pass / fail.

Note: legacy-store access cannot be observed on a device. The cloud test `settingsIsolation.test.ts` proves the legacy access count is zero in the cloud. That is cloud evidence, not device evidence.

## Failure handling

- If the app crashes, note the screen and action that triggered it.
- If a setting does not persist, note the setting name and the values observed.
- If the app hangs, wait 10 seconds, then force-stop it from Android settings and note the steps.

## Log collection

1. Open Android Settings -> Apps -> DIWATA -> Storage (or "App info").
2. Note the app version and version code.
3. If the app exposes an in-app log export, use it and save the file.
4. In Termux, if the app writes to shared storage, copy the log file to `~/Diwata-logs/` and zip it.

```sh
mkdir -p ~/Diwata-logs
# copy any DIWATA log files you can find, for example:
cp -r /sdcard/Android/data/com.xd.cindycn/files/logs ~/Diwata-logs/ 2>/dev/null || true
ls -la ~/Diwata-logs
```

Expected output: the directory listing shows the files you collected. If no files exist, record "no logs available".

## How to return evidence

Send back to Liyontrinity:
- The tested commit hash (`git rev-parse HEAD`).
- The device model and Android version.
- The pass/fail result for each checklist item below.
- The observed values for settings persistence.
- Any log files collected.
- Screenshots of the settings screen before and after restart (optional but helpful).

## Checklist (every item NOT RUN until performed on a real device)

| # | Verification item | Cloud sim / static inspection | Evidence / test reference | Device status |
|---|---|---|---|---|
| 1 | Android build / Gradle compile | None on phone | N/A | NOT RUN (no Gradle environment on phone) |
| 2 | APK install and launch | None | N/A | NOT RUN |
| 3 | Real background-to-foreground transition | None | N/A | NOT RUN |
| 4 | OS process kill and relaunch | Cloud simulation only | `ghostKvBackendChildProcess.test.ts` (real child processes) | NOT RUN on device |
| 5 | Reboot and startup recovery | Cloud simulation only | restart tests in `settingsIsolation.test.ts`, `ghostKvBackend.test.ts` | NOT RUN on device |
| 6 | Runtime permission prompt and denial | None | N/A | NOT RUN |
| 7 | Permission revocation | None | N/A | NOT RUN |
| 8 | Real device storage permission / storage-unavailable behavior | Cloud simulation only | write-failure tests in `settingsIsolation.test.ts` | NOT RUN on device |
| 9 | OEM battery optimization / background restrictions | None | N/A | NOT RUN |
| 10 | Accessibility service behavior | None | N/A | NOT RUN |
| 11 | Real-device persistence and restart | Cloud simulation only | restart tests in `settingsIsolation.test.ts` | NOT RUN on device |
| 12 | Cross-process storage locking | Cloud simulation (real child processes) | `ghostKvBackendChildProcess.test.ts`, `settingsFileStoreChildProcess.test.ts` | NOT RUN on device |
| 13 | Atomic write failure recovery | Cloud simulation | atomic temp-write failure test in `settingsIsolation.test.ts` | NOT RUN on device |
| 14 | Legacy storage isolation | Cloud simulation | legacy access count test in `settingsIsolation.test.ts` | NOT RUN on device |
| 15 | Settings read / update / reset persistence across restart | Cloud simulation | `settingsIsolation.test.ts` | NOT RUN on device |
| 16 | Ghost-KV deadlock absence under rapid switching | Cloud simulation | `ghostKvBackendChildProcess.test.ts` | NOT RUN on device |

## Cloud evidence (not device evidence)

- Production gate: `NODE_OPTIONS=--max-old-space-size=8192 npx tsc -p apps/desktop/tsconfig.prod.json --noEmit --incremental false --pretty false` exits 0 (1m24s).
- Shard guard: `node apps/desktop/scripts/check-typecheck-shards.mjs` exits 0 (51 projects).
- Full typecheck (all shards): OOM / SIGKILL at 8 GB (documented limitation).
- Child-process lock tests: 12 consecutive combined runs passed after fixing the exit-listener registration order.
- `settingsIsolation.test.ts`: 10 tests pass.
- `ghostKvBackend.test.ts`: 13 tests pass.
- `ghostKvBackendLegacyCompat.test.ts`: 10 tests pass.
- `plugins.test.ts`: pass.

Cloud completion is not device certification. No Android build, install, or device run has been performed. All device items remain NOT RUN.