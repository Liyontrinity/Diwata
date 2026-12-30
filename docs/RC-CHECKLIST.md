# RC checklist (sign-off list)

Run the cloud gates first. Then run the phone register. Mark each item with its result. Do not mark PASS for anything not run.

## Cloud gates (run in this repo)

1. Production typecheck gate
   - Command: `NODE_OPTIONS=--max-old-space-size=8192 npx tsc -p apps/desktop/tsconfig.prod.json --noEmit --incremental false --pretty false`
   - Expected: exit 0, no errors.
   - Recorded: exit 0, 103.83 s, peak RSS 5937568 KB (~5.66 GB).
   - Status: PASS (this turn)

2. Shard guard
   - Command: `node apps/desktop/scripts/check-typecheck-shards.mjs`
   - Expected: exit 0, 51 projects registered, file count matches.
   - Recorded: exit 0, 1.73 s, 51 projects, 14134 files.
   - Status: PASS (this turn)

3. Focused test suites (last five commits)
   - Command: `cd apps/desktop && npx vitest run src/main/app-settings/__tests__/settingsFileStoreChildProcess.test.ts src/main/app-settings/__tests__/settingsIsolation.test.ts src/main/cindy-brain/__tests__/ghostKvBackendChildProcess.test.ts src/main/cindy-brain/__tests__/ghostKvBackendLegacyCompat.test.ts src/main/app-settings/__tests__/plugins.test.ts src/main/cindy-brain/__tests__/ghostKvBackend.test.ts`
   - Expected: all files pass.
   - Recorded: 6 files, 38 tests, exit 0, 17.55 s total.
   - Status: PASS (this turn)

4. Full repository typecheck (limitation)
   - Command: `pnpm --filter desktop typecheck`
   - Expected in this environment: OOM at 8 GB.
   - Recorded: exit 1, 201.15 s, peak RSS 6077216 KB (~5.8 GB), SIGKILL on renderer/main/main-tests shards.
   - Status: LIMITATION (not a regression; documented in docs/AEGIS-TYPECHECK-GRAPH.md)

## Phone register (from docs/MOBILE-DEVICE-VERIFICATION.md)

All items below are NOT RUN. Run them on a real Android device and record the result.

| # | Item | Expected result | Status |
|---|---|---|---|
| 1 | Android build / Gradle compile | Build succeeds for the tested commit | NOT RUN |
| 2 | APK install and launch | App launches to main screen within 10 s, no crash | NOT RUN |
| 3 | Real background-to-foreground transition | App returns to foreground without data loss | NOT RUN |
| 4 | OS process kill and relaunch | App relaunches; persisted state survives | NOT RUN |
| 5 | Reboot and startup recovery | App starts after reboot; state intact | NOT RUN |
| 6 | Runtime permission prompt and denial | Prompt shown; denial handled gracefully | NOT RUN |
| 7 | Permission revocation | Revoked permission handled without crash | NOT RUN |
| 8 | Real-device storage permission / storage-unavailable behavior | Storage failure handled; no crash | NOT RUN |
| 9 | OEM battery optimization / background restrictions | App survives Doze; or documented limitation | NOT RUN |
| 10 | Accessibility service behavior | No crash; expected behavior observed | NOT RUN |
| 11 | Real-device persistence and restart | Values persist across restart | NOT RUN |
| 12 | Cross-process storage locking on device | No deadlock; both increments retained | NOT RUN |
| 13 | Atomic write failure recovery on device | Last good value retained | NOT RUN |
| 14 | Legacy storage isolation on device | No legacy store access in production paths | NOT RUN |
| 15 | Settings read / update / reset persistence across restart | Updated value persists; reset persists | NOT RUN |
| 16 | Ghost-KV deadlock absence under rapid switching | No hang, no crash | NOT RUN |

## Verdict line

RC candidate prepared. Final RC blocked on the phone register. No Android build, install, or device run has been performed.
EOF
echo written