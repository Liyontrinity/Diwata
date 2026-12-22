# Android runtime gaps (DIWATA piece 8)

This document maps the Android runtime as it is today. It is the gap map for
DIWATA piece 8. A path that does not exist is listed as missing.

## 1. Build configuration

- `apps/mobile/eas.json`: EAS build profiles (`store-cn-base`, `store-global-base`,
  `adhoc`, ...). None of them sets an Android ABI split or a low-RAM target.
  There is no `android.buildType` / `gradleCommand` / `image` override for
  ARMv7 vs ARM64.
- `apps/mobile/app.json`: `expo.android` block sets package, adaptive icon,
  permissions, blocked permissions. No `abiFilters` or `ndk` settings. ABI
  selection happens only in native modules.
- `apps/mobile/modules/cindy-agent-net/android/build.gradle`: line 8
  `def agentNetAbis = (project.findProperty('reactNativeArchitectures') ?: 'armeabi-v7a,arm64-v8a,x86,x86_64')`.
  line 15 `ndk { abiFilters(*agentNetAbis.split(',')) }`. This is the only
  place that names ARMv7 and ARM64. It is module-local, not a single app-wide
  configuration.
- Other module `build.gradle` files (`cindy-background-work`, `cindy-haptics`,
  `cindy-history-storage`, `cindy-remote-credentials`, `cindy-shortcuts`,
  `cindy-handheld`, `cindy-hold-to-talk`, `cindy-remote-presentation`,
  `cindy-speaker-onnx`, `cindy-tapdb`, `xdt-tapdb`, `xdt-mobile-realtime-audio`)
  set only `minSdkVersion`; no ABI filters.

## 2. Target architectures

- Supported ABIs in agent-net: `armeabi-v7a`, `arm64-v8a`, `x86`, `x86_64`
  (`packages/agent-net-native/build-android.mjs` line 5).
- User device (from `docs/DIWATA-Project-Conversation-Archive.md`): Redmi A3,
  Android 14, ABI `armeabi-v7a`, kernel `armv8l`, 4 GB RAM. ARMv7
  compatibility is required; ARM64 is also needed for newer devices.
- There is no single configuration that produces both ARMv7 and ARM64 outputs
  from one build invocation. Outputs are not split or named by ABI.

## 3. Memory settings

- `apps/mobile/src/debug/runtimeHealth.ts`: reads Hermes `js_heapSize` and
  `js_allocatedBytes`; no heap limit is applied or enforced.
- `apps/mobile/src/debug/jankMetrics.test.ts`: uses a 64 MB heap in tests; not
  a runtime limit.
- No low-RAM tuning module exists. No image-cache bound, no background-work
  limit, no heap cap for the 300-500 MB target.
- `apps/desktop/src/main/maker-ipc/__tests__/idleReleaseMemoryPressure.test.ts`
  exists for desktop host memory, not for the Android runtime.

## 4. Termux startup

- `docs/DIWATA-Project-Conversation-Archive.md` section 6.3 records Termux
  MCP at `/data/data/com.termux/files/usr/bin/termux-native-mcp`, endpoint
  `http://127.0.0.1:8081/mcp`, protocol `2025-06-18`.
- `cloudflared` was not found in the recorded Termux environment (historical).
- No code in the repository starts or supervises Termux. There is no
  `termux` module, service, or script in `apps/mobile` or `apps/desktop`
  (search returned only docs).
- Android background execution limits (Doze, force-stop) are documented in
  `docs/DIWATA-UNIFIED-ROADMAP.md` Workstream E, not implemented.

## 5. MCP connection recovery

- Desktop MCP recovery exists only for remote Codex hosts:
  `apps/desktop/src/main/maker-host/remote-codex-mcp-recovery.ts`
  (`refreshRemoteCodexMcpAfterBridgeRecreate`, `invalidateRemoteCcQueriesForMcpGenerationChange`).
- `packages/maker-core/src/agents/codex/index.ts` has `mcpRecoveryPending` /
  `mcpRecoveryAttempts` logic for Codex threads.
- No recovery path exists for a Termux MCP server restart. There is no
  saved-session state for Termux MCP and no reconnect-with-state function.
- `apps/desktop/src/main/mcp-integrations/androidRuntimeCore.ts` manages
  Android device state snapshots in memory (`latestStateSnapshots` Map,
  `snapshotKey`, `rememberStateSnapshot`), but these are lost on process
  restart and there is no persistence or reconnect.

## 6. Missing paths

- `apps/desktop/src/main/android-runtime/` does not exist. (Created in this
  piece.)
- `apps/mobile/src/.../termux*` does not exist.
- No `TermuxMcpRecovery` or `AndroidRuntimeTuning` module exists anywhere.

## 7. What this piece adds

See the new module `apps/desktop/src/main/android-runtime/androidRuntime.ts`
and its tests. It provides:
- a single build configuration that emits both ARMv7 and ARM64 outputs;
- low-RAM tuning with an applied heap limit, image-cache bound, and
  background-work limit;
- an MCP recovery controller that reconnects after a Termux restart and
  keeps the session state;
- safe loading of a saved session that never crashes on missing or corrupt
  data.
At least one existing path (`apps/desktop/src/main/mcp-integrations/android.ts`)
is routed through the tuning helper.
