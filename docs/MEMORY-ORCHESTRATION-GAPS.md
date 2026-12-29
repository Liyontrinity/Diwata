# Memory and Orchestration Gaps

DIWATA piece 7: durable memory and orchestration. This doc maps the memory and orchestration layer as it is today.

## 1. Where memory is stored

- `packages/maker-core/src/memory/store.ts`: MakerMemoryStore backed by SQLite + Markdown files. Data persists across sessions when the SQLite db and .md files are preserved.
- `apps/desktop/src/main/cindy-brain/ghostKvStore.ts`: Key-value store per ghost instance, backed by JSON files under ghost root dir. Persists across launches if the file survives.
- `apps/desktop/src/main/setup-migration/plan.ts`: Setup migration plan, built in memory and passed between phases; no persistent store of the full plan across restarts.
- `apps/desktop/src/main/localDb/` schema has `bot_group_plans`, `bot_group_plan_steps`, `sessions`, `messages` tables with `status` fields — these are the durable DB-backed plans, but are model-specific and not a general-purpose "memory" layer.
- In-memory Maps/caches exist in renderer and main process (workerSubmissionMemory, agentDeviceDraftMemory, workerTeamDraftMemory) but are session-scoped and cleared on restart.

## 2. How a memory is written and read

- MakerMemoryStore.write(): writes to Markdown files + updates SQLite FTS. Configurable shard limits, frontmatter validation, index budget.
- MakerMemoryStore.read(filename): reads a shard file, parses frontmatter + body.
- ghostKvStore.write(instanceKey, value): JSON-stringifies, writes to `${instanceKey}.json`. Validates plain object and size limit.
- ghostKvStore.read(instanceKey): reads JSON, parses, returns `{}` on missing/corrupt.
- Store writes are not atomic across processes; concurrent writes may conflict (version check via `expectedUpdatedAt` in MakerMemoryStore.update).
- No unified provenance tracking: existing stores record filename/timestamp but not source/origin/confidence for most writes.

## 3. How long memory lives

- MakerMemoryStore: survives restarts if the .md files and SQLite db are preserved. GC via `resetAll()` / `resetDigests()` and store eviction (maxOpenStores).
- ghostKvStore: file-based; survives restarts if the JSON file is not deleted. No explicit TTL.
- In-memory Maps: session-scoped; cleared on restart / workspace reload.
- Setup migration plan: built in-memory per launch; no persistent copy of the full plan across launches.

## 4. How tasks or plans are tracked

- `bot_group_plans` table: plan with `status` (proposed, running, done, stopped, dismissed, superseded), `currentStep`, `workDir`, `branch`, timestamps.
- `bot_group_plan_steps`: steps with `status` (pending, running, done, failed), `startedAt`, `finishedAt`.
- `sessions` table: task sessions with `status` (active, archived, deleted), `source`, model/provider options, `clearedAt`.
- Cindy Make task runtime: stores reports in `messages` + `sessions` DB tables; state survives restart via DB queries in `restoreCindyMakeTaskState`.
- No general-purpose "task plan with steps" that any component can use; plans are model-specific (bot groups, Cindy Make).
- In-memory task status exists in many places (orchestrationNodeLoadable, session-context-budget-store) but is transient.

## 5. What happens to in-flight work after a restart

- Ongoing Cindy Make tasks: DB query in `restoreCindyMakeTaskState` can restore pending state; if the session was cleared, the task is lost.
- Bot group plans: DB-backed; survive restart if DB file is preserved.
- In-flight model requests: cancelled via AbortSignal; no in-flight work survives restart.
- Ghost KV: if the JSON file survives, the data persists; otherwise lost.
- MakerMemory: if the .md and SQLite are preserved, data persists.

## 6. Gaps (what does not exist)

- **No durable memory store with provenance**: No general-purpose store where every memory records its source, timestamp, and confidence level.
- **No correction flow with audit trail**: No mechanism to replace a wrong memory while preserving the old value in an audit trail.
- **No unified task plan with steps**: No shared `TaskPlan` type with steps (id, title, status) that can be saved and reloaded after restart.
- **No recovery flow**: No automatic reload of saved memories and plans after a process restart.
- **No crash on corrupt/missing store**: Existing stores throw or return defaults on corrupt/missing data; no standardized "fail-closed" behavior.
- **No provenance-aware search**: No way to search memories by source or confidence.
- **No quota or usage tracking per memory**: No per-memory confidence tracking or usage limits.
- **No cross-session persistence for in-memory caches**: All renderer in-memory Maps are lost on restart.

## 7. Smallest slice taken in piece 7

To be implemented: one durable memory store that survives a restart, with provenance per memory, correction flow keeping audit trail, simple task plan with steps saved to disk, recovery that reloads saved data after restart, and graceful handling of corrupt/missing store.