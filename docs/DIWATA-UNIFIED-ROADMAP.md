# DIWATA Unified Product Roadmap

Status: proposed architecture and phased implementation plan.

This document extends the existing DIWATA fork of Cindy. It does not create a second agent product or replace the existing Cindy architecture. DIWATA is the singular product identity; existing Cindy client, shared packages, agent orchestration, provider, mobile, scheduler, MCP, plugin, and security foundations are to be consolidated and extended.

## Product principles

- One product identity, one canonical agent runtime, one coherent session and memory model.
- Reuse and extend existing packages before creating parallel subsystems.
- Free-first provider choices, with transparent costs, quotas, regional availability, and user-owned credentials.
- Local-first where practical; remote/cloud execution where mobile platform constraints require it.
- User-directed autonomy: prepare work freely, but require explicit approval for sensitive, destructive, financial, external-account, or device-security actions.
- Security, recoverability, observability, accessibility, and low-resource operation are core requirements.
- Never represent a prototype, untested feature, provider allowance, or device capability as production-ready.

## Existing unified foundation

The current repository is a desktop/mobile client monorepo. The backend service is maintained separately. The implementation should build on the existing shared packages and app boundaries:

- Model providers: add FreeLLMAPI as a first-class OpenAI-compatible provider, including model discovery, capability metadata, streaming, health checks, errors, retries, and usage accounting.
- Agent runtime: consolidate DIWATA's useful orchestration behavior into the existing maker/core abstractions rather than running a competing agent engine.
- Memory and sessions: provide one canonical memory/session architecture, with import/migration adapters for DIWATA's earlier JSONL memory rather than a second independent source of truth.
- Scheduler: extend the existing scheduler for durable jobs, retries, pause/resume, device-aware execution, and user-visible status.
- MCP and plugins: unify discovery, permissions, approval gates, execution, audit trails, and connector lifecycle.
- Mobile: extend the existing Expo/React Native app and shared packages; native modules should be introduced only where platform APIs require them.
- Host: retain browser/computer-use capabilities in the host runtime. Do not assume the desktop-oriented Node host can be embedded directly in Android.
- Security: keep tokens and API keys in platform-backed secure storage; never commit secrets or emit them in logs.

## Workstream A — FreeLLMAPI and portable intelligence

1. Implement FreeLLMAPI as a configurable provider in the shared provider package.
2. Support local Termux endpoints, remote HTTPS endpoints, model listing, streaming, timeouts, cancellation, health status, and explicit provider errors.
3. Make endpoint and model selection portable across desktop and mobile without exposing secrets to renderers.
4. Define provider failover as an opt-in policy with transparent disclosure; never silently switch to a paid provider.
5. Validate current runtime requirements before bundling or distributing a Node runtime. Do not ship an obsolete Node runtime merely because an earlier prototype used it.

## Workstream B — DIWATA Mobile-to-PC workspace

Goal: make supported phones usable as desktop-class computing clients, without claiming that every phone can replace its firmware.

### Android
- Start with an unrooted Linux userspace/container/proot environment and a desktop session.
- Support terminal, files, package installation, keyboard/mouse, controller, external display, and remote desktop where hardware and Android APIs permit.
- Explore Termux integration and supported virtualization/container approaches.
- Treat bootloader unlock, rooting, custom recovery, and custom ROM installation as optional, device-specific advanced workflows. Require compatibility checks, a complete backup, clear data-wipe warnings, recovery instructions, and a separate confirmation immediately before each destructive operation.
- Never exploit vulnerabilities, evade device-owner controls, or bypass activation locks or enterprise management.

### iOS
- Provide a capable workstation interface through remote Linux machines, SSH, browser-based desktops, and supported app sandbox capabilities.
- Evaluate virtualization only on hardware and OS versions where Apple-supported APIs make it possible.
- Do not promise universal jailbreak, bootloader bypass, firmware replacement, or unrestricted Linux installation on locked iPhones.

### Shared experience
- One DIWATA launcher and session identity across mobile and desktop.
- Responsive desktop mode with windowing, file transfer, clipboard, input mapping, external-display layouts, and accessible touch controls.
- Clearly label local, remote, containerized, virtualized, experimental, and unsupported capabilities.

## Workstream C — DIWATA OS

DIWATA OS is a Linux-based computing environment and product layer, not a claim that a normal mobile app can replace Android or iOS firmware.

Architecture modules:
- Linux base image and supported kernel/device profile strategy.
- Desktop shell and window/session manager.
- Service manager and DIWATA agent/runtime services.
- Application and package-management layer.
- Secure identity, secrets, permissions, and device enrollment.
- Networking, storage, sync, backup, and recovery.
- Signed updates, rollback, reproducible builds, SBOM, and supply-chain verification.
- Remote/cloud VM deployment and later supported desktop or dedicated-device installation.

Deployment phases:
1. Remote Linux VM prototype accessible from DIWATA mobile and desktop clients.
2. Android-hosted userspace environment for compatible devices.
3. Reproducible installable Linux images for explicitly supported hardware.
4. Optional device-specific Android bootloader/custom-ROM integrations after a security and recovery review.

Do not imply that the Linux image is compatible with every ARMv7, ARM64, x86, or x64 device. Maintain an explicit tested hardware and ABI matrix.

## Workstream D — DIWATA Cloud Gaming Hub

Goal: one in-app catalog and session coordinator for legitimate free/ad-supported cloud gaming and user-owned or authorized remote gaming hosts.

Capabilities:
- Provider catalog with supported games, region, device/controller compatibility, account eligibility, queues, cooldowns, session length, and current terms.
- Official APIs and documented deep links where available; browser/app handoff when direct integration is unavailable.
- Network latency, bandwidth, and stability checks before launching a session.
- Unified launcher, session timer, provider-specific quota accounting, notifications, and return-to-DIWATA flow.
- Controller and touch mapping, accessibility options, and clear save-state/continuity warnings.
- Provider availability and terms are rechecked before use; stale data is marked.

Session chaining:
- DIWATA may schedule sequential sessions across providers only when the user is independently eligible for each provider and the service permits the handoff.
- For example, 10 + 15 + 30 minutes may yield up to 55 minutes of sequential access, but only if all three sessions are genuinely available, the same game or an acceptable alternative is supported, regional/account restrictions are satisfied, and each provider's rules allow use.
- This does not merge entitlements, extend a provider's own timer, remove queues, or bypass limits.
- No account farming, multi-account evasion, queue circumvention, ad fraud, credential sharing, or violation of provider terms.
- The UI must distinguish confirmed free time, estimated time, queue time, cooldown, and unavailable time. Never market the service as unlimited unless a provider explicitly supplies unlimited access under its current terms.

## Workstream E — Android background operation and autonomy

- Use platform-supported background scheduling and foreground services only where justified and permitted.
- Explain Android Doze, battery restrictions, force-stop behavior, and iOS background execution limits. Do not promise permanent background operation.
- Long-running work should be resumable, checkpointed, cancellable, and recoverable after process death or network loss.
- A user command such as GO authorizes the specific requested workflow, not unrelated future actions.
- Require a separate confirmation for destructive device changes, payments, purchases, external messages, credential changes, or other high-impact actions.

## Workstream F — earlier DIWATA alpha migration

The previous v0.3.5-alpha prototype included useful ideas: FreeLLMAPI adapter, Termux supervision, local memory, MCP client, scheduled tasks, Android secure storage, WorkManager, and approval-gated actions.

Migration rules:
- Audit each module and port only capabilities not already provided by Cindy's shared architecture.
- Preserve data through explicit, tested migrations.
- Do not create duplicate memory stores, duplicate schedulers, duplicate provider registries, or competing tool execution paths.
- Reconcile older Node runtime assumptions with the current repository's Node/pnpm requirements.
- Keep the earlier standalone Android app as a reference implementation, not a second DIWATA product unless a technical evaluation proves a separate native component is necessary.

## Phased delivery and acceptance criteria

### Phase 0 — architecture and feasibility
- Map existing package ownership and contracts.
- Document backend dependencies and mobile/native constraints.
- Create Android/iOS/Linux hardware and OS feasibility matrix.
- Define threat model, data model, permissions, and migration plan.

### Phase 1 — shared intelligence
- FreeLLMAPI provider integration and tests.
- Unified session/memory migration design.
- Scheduler and MCP/plugin permission integration.
- Provider cost/quota disclosure and secure credential handling.

### Phase 2 — mobile workstation
- Android unrooted Linux workspace prototype.
- Mobile desktop mode and external input/display support.
- iOS remote workstation experience.
- Background execution and recovery tests on real devices.

### Phase 3 — cloud gaming
- Provider catalog and region-aware availability checks.
- Session planner and transparent time accounting.
- Network/controller compatibility checks.
- Terms-compliance tests and safe browser/app handoff.

### Phase 4 — DIWATA OS
- Remote Linux VM prototype.
- Signed image, update/rollback, secure boot strategy where supported.
- Reproducible builds and hardware compatibility matrix.
- Later device-specific installation options after review.

### Phase 5 — hardening and release
- Automated tests, security review, accessibility, battery/performance profiling.
- Real-device validation across supported Android and iOS versions.
- Document verified, experimental, unavailable, and region/device-restricted features.
- Release only with reproducible build and recovery instructions.

## Release gates

- No secrets in source, commits, logs, analytics, or renderer state.
- No destructive device action without immediate explicit confirmation and a tested recovery path.
- No unsupported rooting/jailbreak or provider-limit-bypass claims.
- Provider quotas, terms, region restrictions, and session accounting are accurate and auditable.
- Every feature has automated tests where possible and a clear manual test plan for device-specific behavior.
- Existing Cindy workflows remain functional; no parallel second agent core is introduced.
