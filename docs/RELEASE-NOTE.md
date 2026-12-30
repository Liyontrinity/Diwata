# Release note — RC candidate (diwata/native-app-control-foundation)

Date: 2026-12-30

## Summary
This release candidate prepares the mobile-hardening and async ghost-KV work for review.
It includes the cross-process locking foundation, async ghost-KV backend, async plugin
settings with durable persistence, Android runtime build split and low-RAM tuning,
and the honest 8 GB typecheck policy.

## Verdict
RC candidate prepared. Final RC blocked on the phone register in
`docs/MOBILE-DEVICE-VERIFICATION.md`. No Android build, install, or device run has
been performed. Cloud completion is not device certification.

## Evidence
- Production typecheck gate: exit 0, 103.83 s, peak RSS 5937568 KB.
- Shard guard: exit 0, 51 projects, 14134 files.
- Focused tests: 6 files, 38 tests, exit 0.
- Full repository typecheck: exit 1, OOM at 8 GB (limitation).

## Known limitations
- All real-device checks remain NOT RUN.
- iOS, HarmonyOS, and desktop packaging were not tested.
- Full repository typecheck does not pass at 8 GB.
EOF
echo written