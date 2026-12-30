# Mobile device verification register

This register records verification status for mobile (Android) checks. Cloud-simulated or static-inspection evidence is listed where it exists. Checks that require a real device, emulator, or Gradle environment are marked NOT RUN. Cloud completion is not device certification.

## Cloud-provable evidence available
- Node backend tests (ghost KV, settings isolation, child-process concurrency).
- Child-process locking tests (real processes, real lock).
- Filesystem failure injection tests.
- Process kill/restart simulations.
- Storage recovery tests.
- Permission-policy unit tests where boundaries exist in code.
- Static Android manifest and source inspection.
- Production TypeScript typecheck and shard guard.

## Verification items

| # | Verification item | Cloud sim / static inspection | Evidence / test reference | Device status |
|---|---|---|---|---|
| 1 | Android build / Gradle compile | None | N/A | NOT RUN (no Gradle environment) |
| 2 | APK install and launch | None | N/A | NOT RUN (no Android device/emulator) |
| 3 | Real background-to-foreground transition | None | N/A | NOT RUN |
| 4 | OS process kill and relaunch | Cloud simulation only | child-process kill test in ghostKvBackendChildProcess.test.ts | NOT RUN on device |
| 5 | Reboot and startup recovery | Cloud simulation only | restart tests in settingsIsolation.test.ts, ghostKvBackend.test.ts | NOT RUN on device |
| 6 | Runtime permission prompt and denial | None | N/A | NOT RUN |
| 7 | Permission revocation | None | N/A | NOT RUN |
| 8 | Real device storage permission / storage-unavailable behavior | Cloud simulation only | write-failure tests in settingsIsolation.test.ts | NOT RUN on device |
| 9 | OEM battery optimization / background restrictions | None | N/A | NOT RUN |
| 10 | Accessibility service behavior | None | N/A | NOT RUN |
| 11 | Real-device persistence and restart | Cloud simulation only | restart tests in settingsIsolation.test.ts | NOT RUN on device |
| 12 | Cross-process storage locking | Cloud simulation (real child processes) | ghostKvBackendChildProcess.test.ts, settingsFileStoreChildProcess.test.ts | NOT RUN on device |
| 13 | Atomic write failure recovery | Cloud simulation | settingsIsolation.test.ts atomic temp-write failure test | NOT RUN on device |
| 14 | Legacy storage isolation | Cloud simulation | settingsIsolation.test.ts legacy access count test | NOT RUN on device |

## Notes
- No Android permissions or accessibility capabilities were added without a demonstrated feature requirement.
- Lifecycle framework was not invented; gaps are documented here.
EOF
echo done