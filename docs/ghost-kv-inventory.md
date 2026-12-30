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

## Migrated (Piece 6)

- `apps/desktop/src/main/cindy-brain/ghostSetupStatus.ts` — `GhostSetupProbes.kvValue` is now `Promise<unknown>`; `verdictOf`, `toAssessmentItem`, `evaluateGhostSetupAssessment`, `evaluateGhostSetup`, `handleGhostSetupStatusRequest` are async. Failed reads reject and surface as reported errors.
- `apps/desktop/src/main/cindy-brain/pluginSetupService.ts` — uses `AsyncGhostKvStore` (`kv: Pick<AsyncGhostKvStore, 'get'> | null`); `assessPluginSetup` is async.
- `apps/desktop/src/main/cindy-brain/index.ts` — `getGhostSetupAssessment` and `getGhostSetupProbes` are async; `ghosts:setup-status` IPC handler async end to end; probes use async `kvValue`.
- `apps/host/src/plugins/authorization.ts` — passes `kv: AsyncGhostKvStore | null`.
- `apps/desktop/src/main/maker-ipc/botAuthorizationHost.ts`, `apps/desktop/src/main/input-handoff/askpass/githubRecovery.ts` + host, `apps/desktop/src/main/setup-migration/register.ts` + `apply.ts`, `apps/desktop/src/main/mcp-integrations/ghost.ts`, `apps/desktop/src/main/mcp-apps/pluginAttachment.ts`, `apps/desktop/src/main/cindy-brain/mobilePluginConfiguration.ts`, `apps/desktop/src/main/cindy-brain/pluginResourceProjection.ts` — all assessment calls awaited.
- `marketGhostSessionBoundary.test.ts` updated to assert the async contract (`export async function getGhostSetupAssessment`).

## Legacy ghost KV consumers

No legacy ghost KV consumer remains. The sync `GhostKvStore` interface in `ghostKvStore.ts` is retained solely as the storage backend implementation; every production business-logic caller goes through `AsyncGhostKvStore` (via `adaptLegacyGhostKvStore` / `adaptLegacyEndpointStore`). No sync facade, no fire-and-forget, no swallowed rejection on any path.

## Piece 7 backend

- Backend module: `apps/desktop/src/main/cindy-brain/ghostKvBackend.ts` exports `createGhostKvBackend` implementing `AsyncGhostKvStore` (get/set/delete) plus endpoint read/write.
- Storage layout is unchanged (`{rootDir}/{instanceKey}.json`); compatibility is proven by `apps/desktop/src/main/cindy-brain/__tests__/ghostKvBackendLegacyCompat.test.ts` (10 tests: both directions, missing/deleted key, malformed record, namespace isolation, real child-process writes). No data-copy migration is required.
- Writes are atomic (tmp file + rename) and protected by the cross-process lock in `apps/desktop/src/main/locking/crossProcessLock.ts`; a set/delete promise resolves only after the write is on disk.
- No production code imports or calls the legacy synchronous `GhostKvStore` or the adapters; the legacy module remains only as the historical implementation.
