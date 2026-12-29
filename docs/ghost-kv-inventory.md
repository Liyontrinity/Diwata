# Ghost-KV Consumer Inventory

Found by: `grep -rln "GhostKvStore\|createGhostKvStore" --include="*.ts" --include="*.tsx" .` excluding node_modules and .cindy-worktrees.

## Stores

| Store | Backing | Sync/Async | Consumers |
|-------|---------|------------|-----------|
| GhostKvStore (legacy) | file per ghost id | sync | see below |
| GhostModelsEndpointStore | wraps GhostKvStore | sync | ghostModelsEndpoint.ts handler |
| GhostHarnessesEndpointStore | wraps GhostKvStore | sync | ghostHarnessesEndpoint.ts handler |
| GhostKvProtocolStore | wraps GhostKvStore + captureTarget | sync | ghostKvEndpoint.ts, ghostPageHandler.ts |

## Consumers (production)

1. **apps/host/src/plugins/runtime.ts** (MIGRATED Piece 4) — kv store now async. models/harnesses migrated in Piece 2.
2. **apps/desktop/src/main/cindy-brain/pluginSetupService.ts** (sync) — reads kv via readStrict for plugin setup.
3. **apps/desktop/src/main/cindy-brain/ghostUninstallData.desktop.ts** (MIGRATED Piece 3) — now uses AsyncGhostKvStore.
4. **apps/desktop/src/main/cindy-brain/ghostUninstallDataCore.ts** (sync) — core uninstall data logic.
5. **apps/desktop/src/main/cindy-brain/mailCards.ts** (sync) — reads legacyKv via readStrict for mail card data.
6. **apps/desktop/src/main/cindy-brain/index.ts** (sync) — creates ghostSetupKvStore, passes to runtime. Sync caller (unconverted).
7. **apps/desktop/src/main/cindy-brain/storageProviders.ts** (sync) — ports.kv.readStrict for storage provider.
8. **apps/desktop/src/main/cindy-brain/runtime/electronSandboxAdapter.ts** (sync) — GhostKvProtocolStore for sandbox.
9. **apps/desktop/src/main/cindy-brain/runtime/ghostKvEndpoint.ts** (sync) — GhostKvEndpointStore (read/write).
10. **apps/desktop/src/main/cindy-brain/runtime/ghostModelsEndpoint.ts** (sync) — GhostModelsEndpointStore (read/write).
11. **apps/desktop/src/main/cindy-brain/runtime/ghostHarnessesEndpoint.ts** (sync) — GhostHarnessesEndpointStore (read/write).

## Migrated (Piece 3)

## Migrated (Piece 4)

- `apps/host/src/plugins/runtime.ts` — kv store (GhostKvProtocolStore) now uses AsyncGhostKvStore (via adaptLegacyEndpointStore). models/harnesses already migrated in Piece 2.
- `GhostKvProtocolStore` interface (ghostPageHandler.ts, electronSandboxAdapter.ts) — read/write now async.
- `handleGhostKvRequest` (ghostKvEndpoint.ts) — store read/write now async.


- `apps/desktop/src/main/cindy-brain/ghostUninstallData.desktop.ts` — now uses `AsyncGhostKvStore` (via `adaptLegacyGhostKvStore`) for kv, published-models, published-harnesses stores. `mail-records` store remains sync (not a ghost KV store).

## Migrated (Piece 5)

- `apps/desktop/src/main/cindy-brain/mailCards.ts` — legacyKv now uses AsyncGhostKvStore (get/set). tryCleanLegacyKv is now async.
- `apps/desktop/src/main/cindy-brain/storageProviders.ts` — kv port now uses AsyncGhostKvStore (get/set).
- `apps/desktop/src/main/cindy-brain/index.ts` — mailLegacyKvStore now returns AsyncGhostKvStore (via adaptLegacyGhostKvStore). storage service kv port uses get/set.
- `apps/desktop/src/main/cindy-brain/runtime/electronSandboxAdapter.ts` — store passed via setGhostKvStore is adaptLegacyEndpointStore (async), no sync store behind interface.

## Sync callers still unconverted

- `apps/desktop/src/main/cindy-brain/pluginSetupService.ts` — cannot move: `getGhostSetupAssessment` is sync (`export function` asserted by `marketGhostSessionBoundary.test.ts`), and `GhostSetupProbes.kvValue` is sync. The kv read (`readStrict`) happens inside a sync probe. Moving requires making assessment/probes async, cascading to many sync callers (mcp-integrations, setup-migration, askpass). Reason: sync caller chain + test boundary assertion.
- `apps/desktop/src/main/cindy-brain/index.ts` (line ~11384) — `ghostKv.readStrict(ghostId)` inside sync `probesFor` callback for `ghosts:setup-status` IPC handler. Same reason as above: `handleGhostSetupStatusRequest` is sync.
- `apps/host/src/plugins/authorization.ts` — passes `kv: GhostKvStore` (sync) to `PluginSetupStores`. Blocked by pluginSetupService sync constraint above.

No other legacy ghost KV caller remains.
