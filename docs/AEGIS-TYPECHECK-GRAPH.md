# AEGIS Typecheck Graph

This document records the six packages that were pulled into the desktop typecheck program, their classification, importer evidence, and which project typechecks each package's own source.

## Classification table

| Package | Label | Importer evidence (desktop production, non-test) | Own typecheck project |
|---|---|---|---|
| maker-core | Production dependency of the desktop app | `apps/desktop/src/shared/customMcp.ts`, `apps/desktop/src/shared/modelContextLimit.ts`, `apps/desktop/src/shared/ghost.ts`, `apps/desktop/src/shared/pluginToolLifecycle.ts`, `apps/desktop/src/shared/piPackages.ts` (and many more via `@cindy/maker-core`) | `packages/maker-core/tsconfig.json` |
| lizi-im | Optional integration (single narrow import) | `apps/desktop/src/main/remote-ssh/sshLocalFileCore.ts` (imports `attestOpenFileWithinDirectory` from `packages/lizi-im/src/feishu/outbound.js`) | `packages/lizi-im/tsconfig.json` |
| maker-remote-ssh | Production dependency of the desktop app | `apps/desktop/src/main/ssh-access/sshAccessController.ts`, `apps/desktop/src/main/ssh-access/dedicatedKey.ts`, `apps/desktop/src/main/device-link/selfHostedRelayDeploy.ts` (via `@cindy/maker-remote-ssh`) | `packages/maker-remote-ssh/tsconfig.json` |
| agent-net | Production dependency of the desktop app | `apps/desktop/src/shared/directLink.ts`, `apps/desktop/src/shared/deviceLinkIpc.ts`, `apps/desktop/src/shared/selfHostedRelay.ts`, `apps/desktop/src/preload/preload.ts` (via `@cindy/agent-net`) | `packages/agent-net/tsconfig.json` |
| remote-file-service | Production dependency of the desktop app | `apps/desktop/src/main/file-browser/remote.ts`, `apps/desktop/src/main/file-browser/device-op.ts`, `apps/desktop/src/main/file-browser/remote-deps.ts` (via `@cindy/remote-file-service`) | `packages/remote-file-service/tsconfig.json` |
| opencli-vendor | Outside desktop production | No non-test desktop importers. Used only by `packages/lizi-mcps` (test file `packages/lizi-mcps/src/browser/opencli-recipes.test.ts`). | `packages/opencli-vendor/tsconfig.json` |

## Notes

- maker-core's tsconfig excludes `src/**/*.test.ts` so the package typecheck covers production source only.
- opencli-vendor had no tsconfig before this milestone; one was added at `packages/opencli-vendor/tsconfig.json` with strict settings.
- All six packages now typecheck cleanly in their own project (`tsc --noEmit` exits 0).

## Test programs (before)

All three existing test typecheck programs were killed (SIGKILL / OOM) at the 8 GB node limit before this milestone. Peak memory could not be measured at 8 GB because the process was killed before printing diagnostics. System has 8 GB RAM, no swap.

| Project | Config | Exit code | Wall time | Peak memory | Notes |
|---|---|---|---|---|---|
| main-tests | apps/desktop/tsconfig.main-tests.json | 1 (SIGKILL) | ~121 s | >8 GB (OOM) | src/main/__tests__ + src/main/maker-ipc/__tests__ |
| main-tests-b | apps/desktop/tsconfig.main-tests-b.json | 1 (SIGKILL) | ~117 s | >8 GB (OOM) | src/main/maker-host/__tests__ + src/main/cindy-brain/__tests__ |
| renderer | apps/desktop/tsconfig.renderer.json | 1 (SIGKILL) | ~83 s | >8 GB (OOM) | src/renderer + src/capture-renderer + src/shared |

Even the production-only subset of renderer (excluding all test files) OOMs at 8 GB, so splitting test files alone is not enough. The production code (renderer + shared) itself exceeds 8 GB in a single compilation. Full split requires making renderer and shared composite referenced projects, which changes the production gate and is left for a follow-up turn.
