# Release candidate (RC candidate)

Status: RC candidate prepared. Final RC blocked on the phone register.
Branch: `diwata/native-app-control-foundation`
Base: `main` at `c0570fce2805cd47e71c7beffd9498bd0f1c5ec2`
Head: `752d0edfcc58fcbb0a6c60046be93c6a16a110e1`
Draft PR: #22 (not merged)

This candidate is a preparation artifact. It is not a final RC and not a release.

## 1. What this candidate contains

Milestones closed since `main` (`c0570fce`), 42 commits ahead. Grouped:

Aegis reliability and memory:
- `fa0f8e81` feat(aegis): charter, baseline audit, incident record store slice
- `05f5494c` feat(checkpoint): durable checkpoint/resume store; installer routed through it
- `e4d72c62` feat(aegis): permission registry with enforcement and routed callers
- `231b380e` feat(aegis): startup health checks
- `08d02721` feat(aegis): unify memory stores
- `54214274` feat(aegis): cross-process locking foundation
- `87c20c60` feat(aegis): provenance schema and migration for memory store
- `a9e82956` feat(aegis): provenance-aware memory search
- `ce58cff1` feat(aegis): legacy-store migration and caller switch
- `8fc009a0` feat(aegis): retire legacy stores (read-only, deprecated)
- `d8b90472` feat(aegis): recovery integration flow
- `de346215` feat(aegis): security pass, redact secrets in incident store
- `f5037a7f` feat(aegis): split settings store interface; isolated atomic settings file store
- `f5037a7f` closes the bounded PR 22 scope

Native app control:
- `b854f2b1` feat(desktop): native app control consent panel and auto-approve
- `dd185e57` fix(app-control): recheck grant after awaiting confirmation
- `992ec7c6` fix(native-app-control): block auto-approve from resurrecting revoked or expired grants

Provider gateway and memory orchestration:
- `50f60c7d` feat(provider-gateway): gateway type with timeout, cancel, capability, quota
- `08650a33` feat(memory-orchestration): durable memory store with provenance, correction audit, task plans, recovery

Android runtime:
- `db6d454b` feat(android-runtime): ARMv7/ARM64 build split, low-RAM tuning, Termux MCP recovery

Ghost-KV async migration:
- `603841c3` feat(ghost-kv): async contract, inventory, conformance tests; remove dead CI job
- `ef584695` feat(ghost-kv): migrate model/harnesses handlers to async contract
- `d4669938` feat(ghost-kv): migrate ghostUninstallData to async contract
- `4127eda8` feat(ghost-kv): migrate runtime.ts and GhostKvProtocolStore to async
- `59f075a2` feat(ghost-kv): migrate remaining legacy callers
- `aa076eae` feat(ghost-kv): make setup assessment async and migrate last 3 sync consumers
- `90dc9321` feat(ghost-kv): real async ghost-KV backend behind existing interface (Piece 7)
- `7b87f823` test(ghost-kv): prove backend legacy-format compatibility (Piece 8)

Plugin settings and async durability:
- `79b1fcbe` feat(desktop): make plugin settings framework async with durable persistence
- `2044963a` test(desktop): verify settings async failure-safety and legacy isolation

Mobile hardening and device verification:
- `905ec8ac` feat(test): mobile hardening cross-process locking and device verification register
- `752d0edf` test(desktop): stabilize child-process concurrency tests and rewrite device verification register

Typecheck honesty:
- `a3f3d673` feat(ci): honest 8GB typecheck policy, prod gate required, renderer gated
- `19683a48` feat(typecheck): coverage guard, package CI, typecheck graph doc
- `0f4083f7` fix(typecheck): desktop prod source fits in 8GB
- `38862173` fix(typecheck): desktop prod source 0 errors at 4.68GB
- `7f635a3d` fix(remote-file-service): remove mime dependency

Other:
- `ae96f27b` docs(typecheck): renderer type-environment audit
- `4204d040` docs(typecheck): renderer compiler memory hotspot profile

## 2. What is proven and how

All evidence below is cloud evidence. None of it is device evidence.

Production typecheck gate:
- Command: `NODE_OPTIONS=--max-old-space-size=8192 npx tsc -p apps/desktop/tsconfig.prod.json --noEmit --incremental false --pretty false`
- Result: exit 0, wall 103.83 s, peak RSS 5937568 KB (~5.66 GB), 0 errors.
- Proves: the production source program typechecks at 8 GB.

Shard guard:
- Command: `node apps/desktop/scripts/check-typecheck-shards.mjs`
- Result: exit 0, wall 1.73 s, peak RSS 221016 KB, 51 projects, 14134 files covered.

Focused test suites (run this turn):
- `settingsFileStoreChildProcess.test.ts`, `settingsIsolation.test.ts`, `ghostKvBackendChildProcess.test.ts`, `ghostKvBackendLegacyCompat.test.ts`, `plugins.test.ts`, `ghostKvBackend.test.ts`
- Result: 6 files, 38 tests, exit 0, wall 17.55 s total, peak ~414 MB.
- Proves: cross-process settings lock, legacy-store isolation (0 legacy accesses in production paths), async failure-safety, plugin settings durability, ghost-KV backend and child-process concurrency including lock recovery after a killed writer.

Child-process concurrency stability:
- 12 consecutive combined runs of the two child-process test files passed after fixing the exit-listener registration order.
- Root cause was a test-harness race, not a product defect: exit listeners were attached after the start barrier.

Audit (static):
- No sync fs calls in `settingsFileStore.ts` or `ghostKvBackend.ts`.
- The one `void durableStore.writeMemory` is in the legacy store, which production code does not import.
- `index.ts`, `runtime.ts`, `ghostUninstallData.desktop.ts` await backend and settings writes.

## 3. What is NOT proven

Real-device items (all NOT RUN; see `docs/MOBILE-DEVICE-VERIFICATION.md`):
- Android build and Gradle compile.
- APK install and launch.
- Background-to-foreground transition.
- OS process kill and relaunch.
- Reboot and startup recovery.
- Runtime permission prompt and denial.
- Permission revocation.
- Real-device storage permission and storage-unavailable behavior.
- OEM battery optimization and background restrictions.
- Accessibility service behavior.
- Real-device persistence and restart.
- Cross-process storage locking on a device.
- Atomic write failure recovery on a device.
- Legacy storage isolation on a device.
- Settings read, update, reset persistence across restart on a device.
- Ghost-KV deadlock absence under rapid switching on a device.

Full repository typecheck:
- `pnpm --filter desktop typecheck` (all shards) OOMs at 8 GB: exit 1, wall 201.15 s, peak RSS 6077216 KB (~5.8 GB), SIGKILL on renderer/main/main-tests shards. This is a documented limitation, not a regression. The renderer shard alone is expected to OOM at 8 GB per `docs/AEGIS-TYPECHECK-GRAPH.md`.

Platforms not tested:
- iOS (no build or run in this turn).
- HarmonyOS (no build or run in this turn).
- Desktop packaging (no package or install in this turn).

Cloud completion is not device certification.

## 4. Supported vs experimental limits

Supported (proven in cloud):
- Production source typechecks at 8 GB.
- Cross-process locking via SQLite `BEGIN IMMEDIATE` in `crossProcessLock.ts`.
- Async ghost-KV backend behind the existing interface.
- Async plugin settings with durable persistence and legacy isolation.
- Atomic settings file store with failure-safety.

Experimental / not proven:
- ARMv7 and ARM64 build split: the module `apps/desktop/src/main/android-runtime/androidRuntime.ts` exists and has tests, but no real Android build or device run has validated it.
- Low-RAM tuning (heap limit, image-cache bound, background-work limit): defined in code; not validated on a 4 GB device.
- Termux MCP recovery: controller exists in code; no Termux restart has been exercised.
- Background execution limits (Doze, force-stop): documented, not implemented.
- Android-runtime module location: desktop-side only; no Android-native module beyond `cindy-agent-net`.

## 5. Install and recovery (Android / Termux), from repo evidence only

Android:
- App package: `com.xd.cindycn` (from `apps/mobile/app.json`).
- Expo (React Native) app. Minimum Android SDK is set by the Expo SDK version pinned in `apps/mobile/package.json` and the generated Gradle project; no minimum SDK is hard-coded in `app.json`.
- Build profiles are defined in `apps/mobile/eas.json` (store-cn-base, store-global-base, adhoc, and their global variants). No ABI split or low-RAM target is set in those profiles.
- ABI filters exist only in `apps/mobile/modules/cindy-agent-net/android/build.gradle` (`armeabi-v7a, arm64-v8a, x86, x86_64`).

Termux:
- Termux MCP path (historical record): `/data/data/com.termux/files/usr/bin/termux-native-mcp`, endpoint `http://127.0.0.1:8081/mcp`, protocol `2025-06-18` (from `docs/DIWATA-Project-Conversation-Archive.md` section 6.3).
- `cloudflared` was not found in the recorded Termux environment.
- No code in the repository starts or supervises Termux. There is no termux module, service, or script in `apps/mobile` or `apps/desktop`.
- No recovery path exists for a Termux MCP server restart. Desktop MCP recovery exists only for remote Codex hosts.

Recovery:
- Desktop MCP recovery exists only for remote Codex hosts (`remote-codex-mcp-recovery.ts`).
- Android device state snapshots are kept in memory only (`latestStateSnapshots` Map) and are lost on process restart.
- Safe loading of a saved session that never crashes on missing or corrupt data is implemented in `androidRuntime.ts`.

## 6. Verdict

RC candidate prepared. Final RC blocked on the phone register in `docs/MOBILE-DEVICE-VERIFICATION.md`. No Android build, install, or device run has been performed.
EOF
echo written