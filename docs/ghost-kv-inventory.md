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

1. **apps/host/src/plugins/runtime.ts** (sync) — creates 3 GhostKvStore instances (kv, models, harnesses). Passes kv to ghostKvStore, models to readPublishedModels, harnesses to readAvailability. Sync caller (unconverted).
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

- `apps/desktop/src/main/cindy-brain/ghostUninstallData.desktop.ts` — now uses `AsyncGhostKvStore` (via `adaptLegacyGhostKvStore`) for kv, published-models, published-harnesses stores. `mail-records` store remains sync (not a ghost KV store).

## Sync callers still unconverted (3 known + others)
- apps/host/src/plugins/runtime.ts
- model/harnesses handlers (ghostModelsEndpoint.ts, ghostHarnessesEndpoint.ts)
