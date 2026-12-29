# AEGIS threat model (DIWATA)

Ranked by severity. File:line references are for the baseline branch before this milestone's fix where noted.

## Critical / High

1. Secrets persisted in incident records. `apps/desktop/src/main/incident-management/incidentStore.ts:160-175` (createIncident) stored evidence/rootCause/mitigation verbatim, so a denied permission attempt or startup failure carrying a token could land in the incident file. FIXED: redact applied to all text fields in createIncident and updateIncident (see incidentRedaction.test.ts).

2. IPC inputs between renderer/main/MCP not uniformly validated. Multiple IPC handlers accept untyped payloads; see `apps/desktop/src/main/ipcChannelUsage.ts` and handlers under `apps/desktop/src/main/maker-host/*Ipc.ts`. OPEN: validation is per-handler; no central schema gate. Deferred (broad refactor).

3. Tool results and file content treated as trusted memory. `apps/desktop/src/main/memory/memoryStore.ts` put() accepts arbitrary content with no provenance check; callers can store tool output as fact. PARTIALLY MITIGATED: provenance schema marks sourceType and confidence; inferred stays separate. OPEN: no automatic redaction of secret-shaped values in memory content.

## Medium

4. Permission checks before sensitive actions inconsistent. `apps/desktop/src/main/permission-registry/permissionEnforcement.ts` exists but not all callers use `enforcePermission`. OPEN: audit each caller.

5. Recovery/resume bypass risk. `apps/desktop/src/main/checkpoint-resume/checkpointResume.ts` resumeCheckpoint checks retry limit but permission re-check is caller's job. MITIGATED: recoveryFlow.runRecovery enforces registry + expiry + requiredPermissions and records incident.

6. Secrets in checkpoints. CheckpointRecord.lastVerifiedResult can hold arbitrary data. OPEN: redact at checkpoint save (not yet).

7. Secrets in logs. `apps/desktop/src/main/log-upload/redact.ts` exists and is used by log upload, but not all log paths. OPEN.

## Low

8. Argument validation and execution limits on tool calls. Some tools validate; not uniform. OPEN.

9. Redaction of secret-shaped values in memory content. OPEN (same as #3).

## Fixed in this milestone

- #1 secrets in incident records (redaction applied). Test: `incidentRedaction.test.ts` (1 test, passes).
EOF
echo done