#!/usr/bin/env bash
# collect-device-evidence.sh
# Collects machine-checkable evidence for the DIWATA phone register.
# Termux-compatible: bash, no root, no adb-only steps, no Docker.
# Writes a full run to docs/evidence/device-run-YYYY-MM-DD-HHMM.txt.
# Exit codes are never swallowed; each item line shows its raw command and exit code.

set -u

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$REPO_ROOT"

STAMP="$(date +%Y-%m-%d-%H%M)"
EVIDENCE_DIR="$REPO_ROOT/docs/evidence"
mkdir -p "$EVIDENCE_DIR"
if [ ! -f "$EVIDENCE_DIR/.gitkeep" ]; then
  : > "$EVIDENCE_DIR/.gitkeep"
fi
OUT="$EVIDENCE_DIR/device-run-$STAMP.txt"
: > "$OUT"

log() { printf '%s\n' "$*" | tee -a "$OUT"; }

is_android() {
  [ -f /system/build.prop ] && return 0
  command -v getprop >/dev/null 2>&1 && return 0
  return 1
}
is_termux() {
  [ -n "${TERMUX_VERSION:-}" ] && return 0
  [ -d /data/data/com.termux ] && return 0
  return 1
}
has_cmd() { command -v "$1" >/dev/null 2>&1; }
desktop_test_available() {
  [ -f "$REPO_ROOT/apps/desktop/package.json" ] && has_cmd node && has_cmd npx \
    && [ -f "$REPO_ROOT/node_modules/.bin/vitest" ]
}

run_item() {
  num="$1"; name="$2"; mode="$3"; cmd="$4"; reason="$5"
  case "$mode" in
    SKIP)
      log "ITEM $num: $name | SKIP | cmd: $cmd | exit: n/a | reason: $reason"
      ;;
    MANUAL)
      log "ITEM $num: $name | MANUAL-NEEDED | cmd: $cmd | exit: n/a | action: $reason"
      ;;
    AUTO)
      if [ -z "$cmd" ]; then
        log "ITEM $num: $name | SKIP | cmd: (none) | exit: n/a | reason: no automated command available"
        return
      fi
      ( cd "$REPO_ROOT" && eval "$cmd" ) > /tmp/ce_item.out 2>&1
      rc=$?
      if [ "$rc" -eq 0 ]; then
        log "ITEM $num: $name | PASS | cmd: $cmd | exit: $rc | reason: $reason"
      else
        log "ITEM $num: $name | FAIL | cmd: $cmd | exit: $rc | reason: $reason"
      fi
      ;;
  esac
}

log "=== DIWATA device evidence run ==="
log "Timestamp: $(date -Iseconds 2>/dev/null || date)"
log "Commit SHA: $(git rev-parse HEAD 2>/dev/null || echo unknown)"
log "Branch: $(git branch --show-current 2>/dev/null || echo unknown)"
log "Git status: $(git status --short 2>/dev/null | tr '\n' ';' || echo clean)"
log "Device model: $( (is_android && getprop ro.product.model) || uname -m )"
log "Android version: $( (is_android && getprop ro.build.version.release) || echo not-android )"
log "Termux: $( is_termux && echo "yes (${TERMUX_VERSION:-unknown})" || echo "no" )"
log "Node: $(node --version 2>/dev/null || echo not-found)"
log "Termux prefix: ${PREFIX:-not-set}"
log "App version (mobile): $(grep -o '\"version\"[^,]*' "$REPO_ROOT/apps/mobile/app.json" 2>/dev/null | head -1 || echo unknown)"
log "Android versionCode: $(grep -o '\"versionCode\"[^,]*' "$REPO_ROOT/apps/mobile/android-version.json" 2>/dev/null | head -1 || echo unknown)"
log ""

run_item 1 "Android build / Gradle compile" SKIP "" "Android SDK/Gradle not available in this environment"
run_item 2 "APK install and launch" MANUAL "" "Install the APK from Downloads, launch from app drawer; observe splash then main screen within 10s; no crash dialog."
run_item 3 "Real background-to-foreground transition" MANUAL "" "Background the app with the home button, reopen it; confirm no data loss and the screen restores."
run_item 4 "OS process kill and relaunch" MANUAL "" "Force-stop the app from Android Settings, relaunch; confirm persisted state survives."
run_item 5 "Reboot and startup recovery" MANUAL "" "Reboot the phone, reopen the app; confirm state is intact."
run_item 6 "Runtime permission prompt and denial" MANUAL "" "Trigger a permission prompt, deny it; confirm graceful handling and no crash."
run_item 7 "Permission revocation" MANUAL "" "Revoke a permission in Android Settings, return to the app; confirm no crash."
run_item 8 "Real-device storage permission / storage-unavailable behavior" MANUAL "" "Make storage unavailable, use the app; confirm the failure is handled and no crash."
run_item 9 "OEM battery optimization / background restrictions" MANUAL "" "Enable battery optimization, background the app; confirm survival or document the limitation."
run_item 10 "Accessibility service behavior" MANUAL "" "Enable the accessibility service, use the app; confirm no crash and the expected behavior."

if desktop_test_available; then
  run_item 11 "Real-device persistence and restart (cloud proxy)" AUTO "cd apps/desktop && npx vitest run src/main/app-settings/__tests__/settingsIsolation.test.ts" "cloud simulation of persistence and restart"
else
  run_item 11 "Real-device persistence and restart (cloud proxy)" SKIP "" "desktop test harness not available in this environment"
fi

if desktop_test_available; then
  run_item 12 "Cross-process storage locking on device (cloud proxy)" AUTO "cd apps/desktop && npx vitest run src/main/app-settings/__tests__/settingsFileStoreChildProcess.test.ts src/main/cindy-brain/__tests__/ghostKvBackendChildProcess.test.ts" "cloud simulation of cross-process locking"
else
  run_item 12 "Cross-process storage locking on device (cloud proxy)" SKIP "" "desktop test harness not available in this environment"
fi

if desktop_test_available; then
  run_item 13 "Atomic write failure recovery on device (cloud proxy)" AUTO "cd apps/desktop && npx vitest run src/main/app-settings/__tests__/settingsIsolation.test.ts" "cloud simulation of atomic write failure recovery"
else
  run_item 13 "Atomic write failure recovery on device (cloud proxy)" SKIP "" "desktop test harness not available in this environment"
fi

if desktop_test_available; then
  run_item 14 "Legacy storage isolation on device (cloud proxy)" AUTO "cd apps/desktop && npx vitest run src/main/app-settings/__tests__/settingsIsolation.test.ts" "cloud simulation of legacy isolation"
else
  run_item 14 "Legacy storage isolation on device (cloud proxy)" SKIP "" "desktop test harness not available in this environment"
fi

if desktop_test_available; then
  run_item 15 "Settings read / update / reset persistence across restart (cloud proxy)" AUTO "cd apps/desktop && npx vitest run src/main/app-settings/__tests__/settingsIsolation.test.ts src/main/app-settings/__tests__/settingsFileStoreChildProcess.test.ts" "cloud simulation of settings read, update and reset"
else
  run_item 15 "Settings read / update / reset persistence across restart (cloud proxy)" SKIP "" "desktop test harness not available in this environment"
fi

if desktop_test_available; then
  run_item 16 "Ghost-KV deadlock absence under rapid switching (cloud proxy)" AUTO "cd apps/desktop && npx vitest run src/main/cindy-brain/__tests__/ghostKvBackendChildProcess.test.ts" "cloud simulation of ghost-KV deadlock check"
else
  run_item 16 "Ghost-KV deadlock absence under rapid switching (cloud proxy)" SKIP "" "desktop test harness not available in this environment"
fi

log ""
PASS_COUNT=$(grep -c ' | PASS | ' "$OUT")
FAIL_COUNT=$(grep -c ' | FAIL | ' "$OUT")
SKIP_COUNT=$(grep -c ' | SKIP | ' "$OUT")
MANUAL_COUNT=$(grep -c 'MANUAL-NEEDED' "$OUT")
log "=== SUMMARY ==="
log "PASS: $PASS_COUNT  FAIL: $FAIL_COUNT  SKIP: $SKIP_COUNT  MANUAL-NEEDED: $MANUAL_COUNT"
log "Evidence file: $OUT"
log "=== END ==="