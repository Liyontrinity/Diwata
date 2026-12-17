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

## Workstream G — DIWATA Autonomous Trading and Personal Wealth Manager

DIWATA's primary product mission is to act as the user's autonomous digital trading and personal-finance/wealth-management agent. This workstream is the central product priority; mobile-to-PC, DIWATA OS, cloud gaming, and general-purpose assistance remain complementary workstreams.

### Financial account and service connectivity
- Build a provider-neutral financial integration layer using official APIs, supported MCP servers, plugins, OAuth, and documented partner interfaces.
- Discover and connect eligible brokerages, exchanges, banks, e-wallets, savings products, insurers, budgeting services, tax/accounting tools, and legitimate passive-income platforms.
- Maintain a capability and permissions registry per connection: read-only, research, trade, transfer, payment, policy servicing, or unsupported. Never infer permissions from a successful login.
- Prefer read-only access by default. Use least-privilege OAuth scopes and separate credentials/tokens per institution and capability.
- Never collect, store, or replay banking passwords, one-time passwords, recovery codes, card security codes, or session cookies as a substitute for official authorization.
- Respect institution, exchange, broker, insurer, app-store, regional, licensing, KYC/AML, and API terms. If no supported API exists, provide a transparent manual handoff rather than brittle or prohibited automation.

### Trading and investment operations
- Market monitoring, watchlists, price/volume alerts, portfolio aggregation, research, news/event monitoring, asset screening, strategy backtesting, paper trading, and risk analytics.
- Support equities, funds, bonds, cash products, currencies, and digital assets only where the connected provider and applicable law permit them.
- Strategy engine must expose assumptions, data timestamps, fees, spreads, slippage, liquidity, tax considerations, and uncertainty. Historical performance must never be presented as a guarantee.
- Provide position sizing, diversification, concentration checks, drawdown analysis, exposure limits, and portfolio-level risk controls before any live order.
- Live order execution is opt-in per account and strategy, with explicit instrument/market eligibility, maximum order value, daily turnover, exposure, and loss/drawdown limits.
- Enforce a hard kill switch, pause-on-stale-data behavior, duplicate-order protection, idempotency where supported, order reconciliation, and immutable action/audit records.
- Begin with read-only aggregation and paper trading. Live trading remains disabled until the user separately enables it, configures limits, and confirms the exact broker/account and strategy permissions.
- Never promise profit, guaranteed passive income, loss prevention, or reliable prediction. Do not use leverage, margin, derivatives, or high-risk instruments by default; require explicit opt-in and provider/legal eligibility checks.

### Personal finance and wealth management
- Consolidated financial dashboard for balances, cash flow, income, spending, debts, recurring bills, subscriptions, savings, investments, insurance, and financial goals.
- Budgeting, expense categorization, bill reminders, cash-flow forecasts, emergency-fund planning, savings targets, and recurring contribution planning.
- Compare savings accounts, time deposits, government securities, funds, insurance products, and other eligible services using current fees, rates, lockups, coverage, exclusions, liquidity, and provider terms.
- Insurance inventory and policy reminders: coverage summary, premiums, renewal dates, beneficiaries where supported, exclusions, and claims-document checklists. Do not autonomously purchase, cancel, surrender, or materially change coverage.
- Passive-income opportunity research must disclose capital requirements, lockups, counterparty/platform risk, liquidity, fees, taxes, and realistic downside scenarios. Screen out scams, pyramid schemes, deceptive yield claims, and unauthorized providers.
- Support local currency, localization, and institution-specific features without hard-coding the Philippines as the only supported market. Clearly label unsupported services and unavailable integrations.
- Generate explainable monthly/quarterly financial reports and maintain a user-correctable record of source transactions and derived classifications.

### Autonomy and financial safety model
- Separate capabilities into observe, analyze, recommend, prepare, and execute. Read-only observation and analysis may run automatically within granted scopes.
- Require the user's explicit, separate authorization before enabling live trading, transfers, payments, purchases, insurance changes, or other movement of funds or binding financial commitments.
- After opt-in, only narrowly pre-authorized, bounded actions may execute automatically within user-defined limits. Require renewed confirmation for new accounts, new instruments/strategies, changed risk limits, withdrawals, beneficiaries, loans, leverage, policy cancellation, or any action outside the grant.
- Provide a per-account permission matrix, action preview, configurable spending/trading limits, daily and monthly caps, cooling-off controls, emergency stop, revocation, and a complete searchable audit log.
- Detect stale, conflicting, missing, delayed, or anomalous financial data and fail closed: do not trade or move funds when balances, quotes, permissions, market status, or account state cannot be verified.
- Require reconciliation against the institution's authoritative transaction/order status. Never report a pending order, transfer, payment, or policy change as completed until confirmed by the provider.
- Keep user funds and assets at their regulated institutions. DIWATA should not custody assets, pool customer money, impersonate the user, bypass MFA, or retain withdrawal authority by default.
- Provide neutral decision support and disclose uncertainty, conflicts, fees, and jurisdictional limitations. Do not present DIWATA as a licensed financial adviser, broker, insurer, or fiduciary unless the relevant legal and licensing requirements are actually met.

## Workstream H — Lightweight Runtime and 300–500 MB RAM Target

The resident DIWATA application/runtime should target a 300–500 MB RAM envelope on supported mobile devices. This is an engineering budget to validate through profiling, not a guarantee that every workload, connected application, browser, or local model fits within it.

### Runtime design
- Keep the always-resident core small: session orchestration, permission enforcement, scheduler coordination, lightweight storage access, and event routing.
- Load provider adapters, MCP clients, browser automation, financial analytics, gaming components, and optional UI modules on demand; unload or suspend them when idle.
- Prefer remote inference through configured providers (including FreeLLMAPI) or explicitly user-selected local models. Do not bundle a large model into the base mobile runtime.
- Use bounded queues, backpressure, streaming, pagination, incremental sync, compact schemas, and explicit concurrency limits.
- Reuse the existing canonical database, session/memory model, scheduler, provider registry, and plugin/MCP protocol. Avoid duplicate caches, databases, background workers, and state stores.
- Use SQLite indexes and incremental queries; compact and rotate logs; apply retention policies to transient telemetry; never discard financial audit records required for reconciliation.
- Separate optional heavy workloads into isolated, short-lived workers or remote execution. Enforce memory budgets and cancellation; do not allow a browser or model task to destabilize the core agent.
- Avoid persistent polling where webhooks, institution notifications, push events, or adaptive scheduled sync are available and permitted.
- Provide low-memory mode, adaptive sync frequency, cache eviction, workload prioritization, and graceful degradation under Android memory pressure.

### Measurement and acceptance
- Define the 300–500 MB target as the resident DIWATA process group for a named supported device/OS profile, with measurement method and workload stated.
- Profile cold start, idle, normal multitasking, financial sync, scheduled automation, and peak supported workload on real devices.
- Publish P50/P95 resident and peak memory, CPU, battery, startup time, network use, and crash/recovery measurements.
- Treat external apps, Android system services, remote infrastructure, and separately launched user-selected local models as separately accounted workloads; disclose them rather than hiding them from total-system measurements.
- A release must demonstrate stable operation within the declared budget for its supported baseline profile, or document the measured exception and reduce scope before claiming compliance.

## Updated delivery priority

1. Establish secure financial data aggregation, provider capability registry, permission model, and audit log.
2. Deliver personal finance dashboard, budgeting, savings goals, and financial reporting.
3. Deliver investment research, portfolio analytics, alerts, backtesting, and paper trading.
4. Add bounded, opt-in live trading for supported providers after risk controls, reconciliation, and security review.
5. Expand savings, insurance, and passive-income integrations according to verified provider support and regional eligibility.
6. Continue mobile workstation, DIWATA OS, and cloud gaming workstreams without compromising the financial core or memory budget.

## Additional release gates for financial and resource features

- Financial connections use official, user-authorized scopes and secure platform-backed credential storage.
- Read-only access is the default; live execution is disabled until separately enabled by the user.
- No unattended withdrawals, new beneficiaries, borrowing, leverage, insurance cancellation, or other high-impact changes.
- Every live order or financial action is bounded, previewable, auditable, revocable, and reconciled with the provider.
- Stale or unverifiable market/account data blocks execution.
- Paper-trading and failure-recovery tests pass before live execution is enabled.
- The 300–500 MB target is measured on named real-device profiles with reproducible workload definitions; it is not asserted from estimates.

## DIWATA Visual Identity — Pre-colonial Filipino Diwata Hologram

DIWATA's primary on-screen identity is a holographic interpretation of a pre-colonial Filipina diwata. This is the product's visual/persona layer, distinct from the agent's underlying reasoning, permission, financial, and execution systems.

- Establish a culturally researched visual direction drawing from pre-colonial Philippine material culture, textiles, adornment, ornament, natural motifs, and regional artistic traditions. Do not collapse distinct Filipino ethnolinguistic cultures into one supposedly universal costume or invent historical claims.
- Present the character as a refined holographic projection: translucent light, controlled iridescence, subtle volumetric depth, readable facial expression, and adaptive scale for mobile screens, desktop workspaces, and optional AR interfaces.
- Keep the design recognizable, legible, performant, and accessible in static, low-motion, low-power, and reduced-transparency modes. The hologram is a visual treatment, not a requirement for expensive real-time 3D rendering.
- The assistant persona should communicate with clear, systematic, adaptive, multipurpose, and context-aware behavior. Operational capabilities should come from modular tools, explicit policies, tested workflows, and reliable state—not from fictional claims of genius, sentience, omniscience, or guaranteed outcomes.
- Keep the visual persona separate from authority. A persuasive or humanlike avatar must never obscure risk disclosures, disguise uncertainty, pressure the user, or imply that DIWATA has legal authority over accounts or assets.
- Allow the user to customize or disable the avatar, animation, voice, and persona presentation without affecting core functionality.


## Workstream H — DIWATA Self-Adaptive Core

DIWATA's self-monitoring, self-correcting, self-optimizing, self-adaptive, resource-aware, predictive, proactive, preemptive, and carefully self-evolving behavior is a shared core capability across all workstreams. Implement a guarded MAPE-K feedback loop with independent verification, bounded reversible heuristic experiments, runtime resource awareness, verified self-healing, and a meta-adaptation layer. Self-modification may evolve heuristics and isolated code proposals, but cannot alter permissions, security controls, user instructions, financial limits, or protected release mechanisms. See [DIWATA Self-Adaptive Core — Architecture and Research Notes](DIWATA-SELF-ADAPTIVE-CORE.md) for research, architecture, safety invariants, interfaces, evaluation, and phased delivery. This workstream is additive and does not replace or demote any existing product direction.


## Workstream I — Dual-Gateway Intelligence Architecture (Arena + FreeLLMAPI)

DIWATA remains one agent and one canonical runtime. Arena API (formerly LMArena) is the preferred primary external inference gateway when the user's account is eligible, the applicable business/professional-use terms are satisfied, credits are available, the provider is explicitly enabled, and the task's data is permitted. FreeLLMAPI remains the free-first/local inference and token/provider-pooling gateway, including the user's Termux deployment, and may serve as an explicitly authorized fallback. Other providers remain optional and user-authorized.

The model gateway is not DIWATA's identity or autonomous policy layer. DIWATA retains its own single memory/session model, permissions, task planning, tool execution, scheduler, security policy, and audit trail. Do not create a second agent, memory store, provider registry, router, or tool-execution engine.

### Arena API integration

Use only the documented official API:
- OpenAI-compatible base URL: `https://api.arena.ai/v1`.
- Anthropic-compatible base URL: `https://api.arena.ai`.
- Model discovery: `GET /v1/models`.
- Chat, Responses, and Anthropic Messages endpoints as documented by Arena.
- Streaming and Bearer-key authentication.

The `arena-auto` route is documented as coding-task oriented; it must not be treated as the universal best model for every DIWATA task. Discover direct model IDs and match model capabilities to task requirements. Arena does not automatically fall back to another model, and API requests consume workspace credits. All keys in a workspace share rate limits. Arena API is not assumed to be free merely because the consumer Arena website offers free access.

**Eligibility and terms gate:** The current Arena API Terms describe business/professional use and an organization account, not consumer use. Confirm account eligibility and user acceptance of current Terms and Acceptable Use Policy before enabling live inference. No account creation, paid credits, or billable test calls are authorized merely by adding a provider preset.

**Data gate:** Prompts are routed to third-party model providers, which have their own data practices. Never send credentials, API keys, OTPs, recovery codes, session cookies, raw bank/broker data, or unnecessary personal/medical information. Financial workflows should use deterministic local calculations and verified account data; external model requests must use only the minimum permitted, non-sensitive abstraction and an enabled provider.

Arena's current Acceptable Use Policy restricts using its Outputs to train, fine-tune, calibrate, validate, test, distill, or otherwise develop/improve AI/ML models or technology, and contains restrictions relating to competing products/services. Therefore Arena outputs must not be used as DIWATA training data, evaluation/benchmark datasets, model-calibration material, or self-improvement evidence. Keep provider reliability metrics (latency, availability, errors, quota and cost) separate from prompt/output content. Recheck current terms before changing this boundary.

Official references:
- API: https://platform.arena.ai/docs/api
- Quickstart: https://platform.arena.ai/docs/quickstart
- Errors and rate limits: https://platform.arena.ai/docs/errors
- Privacy: https://platform.arena.ai/privacy
- Terms: https://platform.arena.ai/terms
- Acceptable Use Policy: https://platform.arena.ai/acceptable-use-policy

### FreeLLMAPI integration

Use the existing provider abstraction and secure credential flow. The current documented local base URL is `http://localhost:3001/v1`, with model discovery, streaming, tool calling, usage, routing strategies, and a separately configurable MCP endpoint. The user's Termux default `http://127.0.0.1:3001/v1` applies only when FreeLLMAPI is running on the same device/host; remote execution requires an explicitly configured reachable endpoint. Never commit the unified key or expose it in logs, renderer state, analytics, or diagnostics.

Official references:
- API: https://github.com/emmgmm/FreeLLMAPI/blob/main/docs/en/api/01-rest-api.md
- Clients and MCP: https://github.com/emmgmm/FreeLLMAPI/blob/main/docs/en/clients/01-agent-clients.md
- Installation and Android/Termux: https://github.com/Pendia/FreeLLMAPI/blob/main/docs/en/install/01-install.md

### Unified selection and fallback policy

DIWATA's existing provider orchestrator selects a provider/model per task using capability, user priority, privacy classification, eligibility, quota/credits, latency, and cost ceiling. Arena is primary only when explicitly enabled and eligible. FreeLLMAPI is the preferred free-first path or an authorized fallback when configured. No silent paid-provider substitution is allowed. If no eligible provider remains, pause safely and report why.

- Arena 429: respect `Retry-After` and rate-limit headers; bounded backoff.
- Arena 402: stop; do not retry or silently substitute a paid service.
- Arena 400/401/403/422: surface the configuration, eligibility, or model issue; do not retry unchanged.
- Arena 5xx: bounded retry only when safe; reconcile before retrying ambiguous external writes.
- Preserve trace IDs and provider routing metadata while redacting sensitive content.

### Acceptance criteria

- Arena and FreeLLMAPI use the existing provider registry, session, memory, and secure credential architecture.
- Provider presets and model discovery are covered by tests; Arena Auto and paid/direct model access are disabled until explicit enablement.
- The router enforces task capability, privacy, account eligibility, quota/credit, user budget, and fallback policies.
- User can see and revoke each provider independently.
- No billable Arena endpoint tests occur without explicit per-test spend consent and a hard cap.
- No provider response is reported as success until its response is validated; no external financial action is considered complete until the authoritative institution confirms it.
- Current API terms, model restrictions, price/credit rules, rate limits, and data handling are verified before release.

## Workstream I — Unified model intelligence and Arena website handoff

DIWATA remains one agent and one canonical runtime. FreeLLMAPI is the preferred free-first inference gateway; it supplies the configured token/provider pool and model catalog. DIWATA automatically selects among models that are actually exposed and authorized through that gateway, using task capability, privacy, quota, availability, latency and user policy. It must not claim that a model is available or unlimited unless the provider confirms it.

Arena's consumer website at https://arena.ai/ is a separate manual research/model-comparison destination, not an inference API. Its published website Terms prohibit automated/programmatic access, automatic querying, scraping model listings and reverse engineering. Free access has daily usage limits; unlimited use is not offered, and some model-selection/frontier-model features are paid. Therefore:
- DIWATA may provide an explicit action to open Arena in the user's normal browser.
- DIWATA may prepare a prompt for the user to copy, but the user must manually choose a mode/model, submit the prompt and return any result.
- No automated browser interaction, DOM scripting, hidden endpoint, session-cookie reuse, scraping, account sharing, or limit circumvention.
- Warn that prompts may be disclosed to Arena and third-party AI providers. Do not send secrets, credentials, raw financial data or unnecessary sensitive information.
- Do not represent this manual handoff as automatic model selection or background agent execution.

Arena API is a distinct, optional service with separate organization/business eligibility, credentials, model terms, credits and cost controls. It is not the free consumer website. It may only be enabled after eligibility, privacy, spend and user-authorization gates pass.

Official references:
- Arena website Terms: https://help.arena.ai/articles/5629909088-terms-of-use
- Arena free usage and Pro plan: https://help.arena.ai/articles/1761803627-arena-experiments-the-pro-plan
- Arena API Terms: https://platform.arena.ai/terms

Acceptance criteria:
- FreeLLMAPI model discovery and DIWATA model selection work through the existing single provider registry and are tested.
- Provider selection and fallback disclose the actual provider/model and never silently incur paid usage.
- Arena website handoff is user-operated only and has no automated submission or scraping path.
- Arena API remains disabled until its separate eligibility and spending gates are satisfied.
