# AEGIS caller switch inventory (legacy stores -> unified memory store)

## Legacy stores

- `apps/desktop/src/main/memory-orchestration/durableMemoryStore.ts` (JSON snapshot: memories, audit, plans)
- `apps/desktop/src/main/cindy-brain/ghostKvStore.ts` (per-instance JSON KV files, optional durable mirror)

## Callers

### ghostKvStore

- `apps/desktop/src/main/cindy-brain/index.ts`
  - `mailLegacyKvStore()` (fallback reader/writer) - synchronous readStrict/write.
  - `publishedModelsStore()` - synchronous read.
  - `publishedHarnessesStore()` - synchronous read.
  - main `ghostKv` (settings KV) - synchronous read/write/remove; drives plugin settings UI.
- `apps/desktop/src/main/cindy-brain/ghostUninstallData.desktop.ts` - synchronous read/write.
- `apps/host/src/plugins/runtime.ts` - `kv`, `models`, `harnesses` stores; synchronous read/write inside request handlers.

### durableMemoryStore

- Only used internally by `ghostKvStore` when `durableMemoryFilePath` is passed. No production caller passes it.
- Tests in `apps/desktop/src/main/memory/__tests__/memoryStore.test.ts`.

## Why the switch was blocked

`GhostKvStore` exposes a synchronous API (`read`, `readStrict`, `write`, `remove`). The unified memory store (`memoryStore.ts`) is asynchronous and lock-backed. Converting every caller to async requires changing all read/write call sites, including synchronous UI handlers and host request handlers. That is a large, high-risk change and was deferred.

## Enforcement now available

- Both legacy stores accept a `readOnly` option; writes throw `... is read-only` when enabled.
- `ghostKvStore` accepts a `memoryStore` option to mirror writes to the unified store (caller-switch path).
- Migration functions move existing data: `migrateLegacyMemory`, `migrateGhostKv` (see `memoryStore.ts`).

## Empty-write proof

- `apps/desktop/src/main/memory/__tests__/legacyRetirement.test.ts` asserts that a legacy store created with `readOnly: true` allows reads and rejects writes.
- After migration, callers should instantiate legacy stores with `readOnly: true` (or remove them) so no write path reaches them.
EOF
echo done
## Legacy ghost-KV status (frozen for this milestone)

Legacy ghost KV is a temporary, protocol-only path. It is NOT retired and NOT fully migrated.

Components that still depend on legacy ghost KV (production callers):
- apps/host/src/plugins/runtime.ts (kv, models, harnesses stores)
- apps/host/src/plugins/authorization.ts
- apps/desktop/src/main/cindy-brain/index.ts (ghostKv, ghostSetupKvStore)
- apps/desktop/src/main/cindy-brain/ghostUninstallData.desktop.ts
- apps/desktop/src/main/cindy-brain/ghostUninstallDataCore.ts
- apps/desktop/src/main/cindy-brain/mailCards.ts
- apps/desktop/src/main/cindy-brain/pluginSetupService.ts
- apps/desktop/src/main/cindy-brain/storageProviders.ts
- apps/desktop/src/main/cindy-brain/runtime/electronSandboxAdapter.ts
- apps/desktop/src/main/cindy-brain/runtime/ghostKvEndpoint.ts
- apps/desktop/src/main/cindy-brain/runtime/ghostPageHandler.ts
- apps/desktop/src/main/cindy-brain/runtime/ghostOauthEndpoint.ts
- apps/desktop/src/main/cindy-brain/runtime/ghostSecretsEndpoint.ts
- apps/desktop/src/main/cindy-brain/runtime/ghostConnectionsEndpoint.ts

Rules:
- This path is temporary and protocol-only. It must not gain new features.
- Settings code must never regain its write interface (PluginSettingsStore stays read-only).
- It will be replaced by an async key-value contract with compatibility tests in a separate milestone.
- Do not describe it as retired.

## Piece 7 (ghost KV backend)

- Backend: `apps/desktop/src/main/cindy-brain/ghostKvBackend.ts` (`createGhostKvBackend`), implementing `AsyncGhostKvStore`.
- No production caller uses the legacy synchronous store or the adapters; the legacy module remains historical implementation only.
- Migration: storage layout unchanged, so existing files are read directly; no data migration step required.

## Settings async (plugin settings)

- `apps/desktop/src/main/app-settings/settingsFileStore.ts`: `read`/`write` are async; writes use tmp file + rename and an in-process lock.
- `apps/desktop/src/main/app-settings/plugins.ts`: `PluginSettingsReadStore.read`, `PluginSettingsPersistence.read/write`, and section `read`/`update`/`reset` are async; `update`/`reset` serialize per section via a mutex; persistence is awaited before resolving.
- Production callers in `cindy-brain/index.ts` await `settingsFileStore.write`.
- Isolated from legacy GhostKvStore; no legacy adapter in the settings path.
