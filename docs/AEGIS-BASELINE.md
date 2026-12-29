# AEGIS Baseline for DIWATA

Date: 2026-12-22. Branch: `diwata/native-app-control-foundation`. HEAD: `db6d454b`.

## What DIWATA does

DIWATA (Cindy client) is a cross-platform desktop/mobile AI assistant. It connects language models, tools, and devices so a user can work in their own files and apps. The desktop main process hosts model access, MCP integrations, memory, and Android automation. The renderer and mobile apps are separate packages.

Load assumed: one desktop user per machine, with occasional concurrent device-link sessions. Not a high-traffic multi-tenant service.

## Component registry (initial)

Counts are modules/files, not runtime instances. File references are representative, not exhaustive.

Total registered entries: 139 (5 model-facing, 6 agent/orchestration, 112 tools/integrations, 3 skills areas, 3 memory, 6 infrastructure, 2 checkpoint-resume, 2 permission-registry).

### Models and inference

- Model access layer: `apps/desktop/src/main/model-access/` (27 files). Key: `providerGateway.ts` (piece 6 gateway type), `realtimeVoiceGuides.ts` (first routed adapter), `byokRuntime.ts`, `effectiveEndpoint.ts`.
- Model providers package: `packages/model-providers/`.
- Model compat package: `packages/model-compat/`.
- Utility model: `apps/desktop/src/main/utility-model/`.
- Status: primary/fallback routing exists via gateway type; pi-provider-transport and other model request paths are NOT yet unified behind the gateway (gap). Arena access unconfirmed.

Count: ~5 model-facing modules + provider/compat packages.

### Agents and orchestration

- Local agent: `apps/desktop/src/main/local-agent/`.
- Remote agent: `apps/desktop/src/main/remote-agent/`.
- Maker agents (Claude/Codex/Pi): `packages/maker-core/`, `packages/maker-pi-manager/`, `packages/maker-cc-manager/`.
- Agent input queue and recovery: `apps/desktop/src/shared/agentInputQueue.ts` (RecoveryCheckpoint, AutoResume).
- Recovery coordinator: `apps/desktop/src/main/maker-ipc/recoveryCoordinator.ts`.
- Maker IPC: `apps/desktop/src/main/maker-ipc/` (plugin tasks, recovery, network recovery).
- Status: recovery checkpoint concept exists in-memory; no durable checkpoint store with section 43 fields persisted (gap, addressed in part by this slice's incident store; checkpoint store still missing).

Count: ~6 agent/orchestration areas.

### Tools and integrations (MCP)

- MCP integrations: `apps/desktop/src/main/mcp-integrations/` (110 files). Includes browser, computer, android, ghost, discord, feishu, telegram, imessage, im outbound, scheduler, session control, shared tasks, project management.
- Native app control policy: `packages/lizi-mcps/src/native-app-control.ts`; desktop: `apps/desktop/src/main/native-app-control/`.
- Custom MCP provider/registry: `apps/desktop/src/main/mcp-integrations/custom-mcp-provider.ts`, `custom-mcp-registry.ts`.
- MCP providers list: `apps/desktop/src/main/mcp-integrations/mcp-providers.ts`.
- Tools package: `packages/lizi-mcps/`, `packages/cindy-tools/`.
- Status: universal tool health checks (section 14) are NOT systematically run; no dedicated MCP registry file read at startup (gap).

Count: ~110 integration modules + 2 tool packages.

### Skills, instructions, workflows

- Skillhub: `apps/desktop/src/main/skillhub/` (skill scan, install, reconcile, path policy).
- Bot-import skills: `apps/desktop/src/main/bot-import/skills*.ts`.
- System skills: `apps/desktop/resources/system-skills/`.
- Built-in skills check: `scripts/check-built-in-skills.mjs`.
- Status: skill auditing (section 16) relies on code guards; no prompt version control beyond git.

Count: skillhub module + system-skills resources.

### Memory and knowledge

- Durable memory store (piece 7): `apps/desktop/src/main/memory-orchestration/durableMemoryStore.ts` (provenance, correction audit, task plans, recovery).
- Ghost KV store: `apps/desktop/src/main/cindy-brain/ghostKvStore.ts` (routed through durable store via optional file path).
- Cindy brain: `apps/desktop/src/main/cindy-brain/` (312 files) — ghost slots, library DB, storage, media.
- Library DB: `apps/desktop/src/main/cindy-brain/libraryDb*.ts`.
- Status: MakerMemoryStore and other in-memory caches NOT unified (gap); no cross-process locking; no provenance-aware search.

Count: durable memory store + ghost KV + cindy-brain (312 modules).

### Infrastructure

- Desktop startup: `apps/desktop/src/main/desktopStartupLifecycle.ts`, `mainWindowStartupReveal.ts`.
- Local DB: `apps/desktop/src/main/localDb/`.
- Android runtime (piece 8): `apps/desktop/src/main/android-runtime/` (build config, low-RAM tuning, MCP recovery).
- Updater: `apps/desktop/src/main/updateService.ts`, `updateScheduledRelaunch.ts`.
- Logging: `apps/desktop/src/main/logger.ts`, `toolInputRedaction.ts`.
- Incident records (this slice): `apps/desktop/src/main/incident-management/incidentStore.ts`.
- Status: no persistent scheduler/watchdog process; no checkpoint-based recovery for long tasks (gap); no central dashboard (gap).

Count: ~6 infrastructure areas.

## Health baseline

- Native app control: policy + auto-approve owner scoping (pieces 1-5) have focused tests passing (nativeAppControlAutoApprove 7, cross-session 3, IPC 9, panel 5).
- Android runtime: 5 tests pass (arch split, low-RAM tuning, MCP recovery, saved session safety).
- Durable memory: 5 tests pass; ghostKvStore 15 tests pass.
- Provider gateway: 7 tests pass; realtime voice guides 7 tests pass.
- Typecheck: focused run-ts7-typecheck on changed files exit 0.
- `git diff --check` exit 0.
- No full repo typecheck run (8 GB VM OOM risk); `register.ts` and `preload.ts` excluded from focused typecheck.

## Security baseline

- Default deny: native app control policy requires consent; auto-approve owner-scoped.
- Session-scoped in-memory grants with expiry; per-action sensitive confirmation.
- Audit redaction: `toolInputRedaction.ts`; native app control audit redacts sensitive args (verified in test: 'top-secret-value' not in audit).
- Renderer never supplies trusted identity; main process derives identity (ownerSessions set, isCurrentLocalSessionInstance).
- Permission registry: native app control grants; Android automation settings; new permission-registry module (9 tests pass) covering default-deny, corrupt/missing-safe load, gated categories, incident on denial.
- Blocklist for revoked/expired auto-approve scopes (piece 5).
- Gaps: no supply-chain SBOM generation; no vulnerability scanning automation; no permission registry file covering all components; secrets handling relies on OS keychain (not audited here).

## Top five gaps (Part XVII priority order)

1. (Priority 2 — execution/infrastructure reliability) Durable checkpoint/resume record for long tasks — PARTLY CLOSED. Checkpoint store with section 43 fields + idempotent side-effect ledger implemented in apps/desktop/src/main/checkpoint-resume/; routed through managed-tools installer and github setup. Remaining: plugin task and android platform-tools prep paths; deadline enforcement; env-change verification in real callers.
2. (Priority 3 — monitoring/observability) No incident record store existed: failures were swallowed in android recovery, native app control, and memory reload with no persisted cause/prevention. Partially addressed by this slice (incident store + native app control routing); other paths still untracked.
3. (Priority 1 — security/data-integrity) Permission registry covering components — PARTLY CLOSED. Registry (apps/desktop/src/main/permission-registry/) with 9 categories, default-deny for unknown components, corrupt/missing-safe load, and enforcement point (PermissionDeniedError + incident on denial) routing installer, github-star, and windows input helper. Gated money/message categories return needs-approval. Remaining: enumerate all 137 components with least-privilege permissions (currently a representative baseline set); route more side-effecting callers (shell exec, network, message send) through the enforcement point.
4. (Priority 5 — tool/integration reliability) PARTLY CLOSED. Startup health check module (apps/desktop/src/main/health/startupHealth.ts) runs at app startup with per-check timeouts, aggregates a report (ok/degraded/failed), logs one structured line, writes last 20 runs to startup-health.json, raises an incident per failed/degraded check without blocking the window, and exposes a read-only IPC channel (startup-health:last-report) used by a small status row in the renderer. Remaining: probe every store/MCP/model/agent entry with real dependencies wired (currently a minimal store-dir probe at runtime); full MCP registry file read at startup still to implement.
5. (Priority 6 — memory/knowledge integrity) PARTLY CLOSED. Unified memory store (apps/desktop/src/main/memory/memoryStore.ts) provides one interface (put/get/query/forget/prune) and one on-disk format (one JSONL per kind + index) for working/episodic/semantic memory, with atomic writes, corrupt-file quarantine, named caps, and a one-time migration from the legacy durable store. Adapters in apps/desktop/src/main/memory/adapters.ts keep old callers working. Cross-process locking foundation (apps/desktop/src/main/locking/crossProcessLock.ts) now serialises memory and checkpoint stores via SQLite BEGIN IMMEDIATE with bounded timeout, ownership tokens, crash recovery and ordered multi-lock. Remaining: provenance-aware search; MakerMemoryStore and other in-memory caches still to migrate onto the new store.

All five priority gaps are now at least partly closed.

## What I did not read

- Most of `apps/desktop/src/main/cindy-brain/` (312 files), renderer, mobile, harmony, host, cindy-headless, remote-daemon.
- `packages/*` internals beyond names.
- CI workflows, build configs beyond package.json/pnpm-workspace.
- No runtime measurements taken (RAM/CPU/battery). Low-RAM values remain defaults, not profiled.

## Not checked

- Full repo typecheck (OOM risk on 8 GB VM).
- End-to-end tests, integration suites.
- Actual device measurement (Redmi A3 not available in this environment).
- Security scanning tools (none run).
