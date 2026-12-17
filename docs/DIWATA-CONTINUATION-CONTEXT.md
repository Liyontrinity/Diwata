# DIWATA — Authoritative Compact Continuation Context

**Last consolidated:** 2026-12-17  
**Repository:** https://github.com/Liyontrinity/Diwata  
**Current product direction:** One unified DIWATA product built by extending the existing Cindy client architecture.  
**Purpose:** This is the first document to load when resuming DIWATA. It compresses known decisions so a new session does not need to render or reread enormous chat transcripts. It is a project index and operational handoff, not a claim that every feature is complete.

## 1. Coverage and source-of-truth order

This consolidation used the recoverable prior DIWATA conversation summaries, current repository instructions, main-branch roadmap and self-adaptive-core document, repository tree, active/merged PR descriptions and diffs, and current provider documentation. The original full raw transcript of every past chat was not available in this session; therefore this is the fullest verified consolidation from available sources, not a claim that every original message was reread verbatim.

When sources disagree, use this order:
1. Current user instruction or correction.
2. Current source code, tests, CI and provider-authoritative state.
3. Merged repository specifications and current roadmap.
4. Current draft PR descriptions and branch changes.
5. Prior conversation summaries and assistant-generated claims.

Never treat an old assistant progress report, roadmap proposal, passing prototype test, or open PR as proof of current production behavior.

## 2. Product identity and mission

- DIWATA is one singular app/agent, formed by fully fusing the existing Cindy foundation into the DIWATA product identity. Do not create a second competing agent engine.
- Primary mission: autonomous digital trading and personal finance/wealth-management assistance.
- Complementary goals: general-purpose agent, broad supported MCP/plugin/connector integrations, Android/iOS mobile-to-PC/Linux workstation, DIWATA OS, compliant free/ad-supported cloud-gaming coordination, and holographic diwata visual identity.
- User wants free-first operation, low manual Termux intervention, efficient token use, persistent verified memory, and continued incremental development without requiring a prompt for every small change.
- The user has granted broad authority to continue project design and implementation. This does not waive provider terms, credential security, DCO, destructive-action approvals, financial execution safeguards, or billable-service consent.
- The user prefers progress reporting only when a substantial task is complete; do not send repetitive status chatter. ChatGPT cannot continue executing work in the background after a session ends.

## 3. Canonical AI brain and provider architecture

**One DIWATA agent; two principal inference gateways:**

- **FreeLLMAPI:** preferred free-first inference/token-pooling gateway, including the user's Termux deployment. DIWATA automatically selects among models actually exposed by its configured model pool, using capability, privacy, quota, availability and user-policy checks.
- **Arena consumer website (`https://arena.ai/`):** manual handoff only. The user explicitly clarified this is the desired free Arena variant. However, the published website Terms prohibit automated/programmatic access, auto-querying, scraping and reverse engineering. Free usage has daily limits and is not unlimited; some model-selection/frontier features are paid. DIWATA may open Arena and prepare a copyable prompt, but the user must manually choose, submit and retrieve results. No browser automation, hidden endpoints, cookie reuse, or limit circumvention.
- **Arena API:** separate optional integration, not the free website. Current API terms require organization/business-professional eligibility and paid/promotional balance. Do not activate without eligibility, user enablement, secure credentials, data permission and spend approval.
- Other providers may be used only through existing provider infrastructure and explicit user allowlists. No silent paid-provider substitution.

DIWATA owns the agent identity, policy, session/memory, task planner, tools, scheduler, provider selection, permissions, safety, and audit trail. Arena and FreeLLMAPI provide inference/gateway services; neither becomes a second DIWATA.

### Arena consumer website facts checked 2026-12-17

- Official website: https://arena.ai/ . It offers free daily usage, not unlimited access. The current Pro-plan information says unlimited Pro usage is not offered; direct model selection in Agent Mode and access to frontier models are paid features.
- Website Terms prohibit automated/programmatic access, automatic querying, scraping model names/identifiers, reverse engineering and account/password sharing. Inputs may be disclosed to third-party model providers and may not be confidential.
- DIWATA therefore supports only a manual user handoff to the consumer website. It cannot autonomously select a website model or send prompts in the background. The automatic selection requirement applies to FreeLLMAPI's model catalog and other authorized APIs.
- Official sources: https://help.arena.ai/articles/5629909088-terms-of-use ; https://help.arena.ai/articles/1761803627-arena-experiments-the-pro-plan

### Arena API facts checked 2026-12-17

- Official API: OpenAI-compatible `https://api.arena.ai/v1`; Anthropic-compatible `https://api.arena.ai`.
- Routes documented: `/v1/chat/completions`, `/v1/responses`, `/v1/messages`, `/v1/models`; streaming supported.
- `arena-auto` is documented as coding-task oriented, not a universal model for every task.
- Direct model IDs are discoverable; direct model access requires paid or promotional all-model funds.
- Requests are charged against workspace balance; workspace API keys share rate limits.
- Arena does not automatically fail over to another model.
- Current Terms describe business/professional use and organization-account eligibility, not consumer use. Confirm eligibility and user acceptance before live use.
- Prompts are routed to third-party model providers with their own data handling.
- Current AUP restricts use of Arena Outputs to train, fine-tune, calibrate, validate, test, distill, or otherwise develop/improve AI/ML models or technology, and includes restrictions about competing products/services. Do not use Arena outputs as DIWATA training/evaluation/benchmark/self-improvement data. Keep content out of telemetry used for provider-health adaptation.
- Never send secrets, banking credentials, API keys, OTPs, recovery codes, cookies, raw financial account records, or unnecessary sensitive personal data to external models.
- Official docs: https://platform.arena.ai/docs/api ; https://platform.arena.ai/docs/quickstart ; https://platform.arena.ai/docs/errors ; https://platform.arena.ai/privacy ; https://platform.arena.ai/terms ; https://platform.arena.ai/acceptable-use-policy

### FreeLLMAPI facts and user's prior setup

- Documented OpenAI-compatible API: `http://localhost:3001/v1`; user-specific Termux loopback default: `http://127.0.0.1:3001/v1`.
- Model listing `GET /v1/models`; chat completions, streaming, tool calling, usage, routing profiles/strategies, and separate optional MCP endpoint are documented.
- Loopback only works when FreeLLMAPI is running on that same device/host. Remote host use requires an explicitly reachable endpoint and appropriate network security.
- Keep the unified key in secure storage; never put it in source, logs, renderer state, diagnostics, or chat.
- User previously connected FreeLLMAPI to OpenPhoneUse. An HTTP 401 occurred because the key had not been added to its API-key configuration; user fixed it and confirmed HTTP 200. Do not repeat that resolved diagnosis unless a new error appears.
- User installed/used Termux and `termux-mcp 0.15.0`; do not conflate the separate local MCP service port with FreeLLMAPI's documented 3001 HTTP API.
- Docs: https://github.com/emmgmm/FreeLLMAPI/blob/main/docs/en/api/01-rest-api.md ; https://github.com/emmgmm/FreeLLMAPI/blob/main/docs/en/clients/01-agent-clients.md ; https://github.com/Pendia/FreeLLMAPI/blob/main/docs/en/install/01-install.md

### Provider selection and failure handling

- One existing provider orchestrator selects by task capability, user priority, privacy, eligibility, cost/credits, quota, region, latency and model capability.
- Arena is primary only when enabled and eligible. FreeLLMAPI is free-first or authorized fallback when configured. No silent paid substitution.
- Arena 429: obey `Retry-After`; bounded backoff.
- Arena 402: stop; do not retry or silently select a paid provider.
- Arena 400/401/403/422: surface the issue; do not retry unchanged.
- Arena 5xx: bounded retry only when safe; reconcile before retrying ambiguous external writes.
- Preserve trace/routed-via metadata, redact prompts and credentials.
- No undocumented Arena endpoint, consumer-site scraping, reverse engineering, automated browser interaction, automatic querying, or limit circumvention. Open Arena only as a manual external handoff.

## 4. Core behavior and self-adaptation

User's requested intrinsic DIWATA behavior: inherently/net beneficial to the user/host; self-monitoring, self-optimizing, self-correcting, self-efficient, self-sustaining, self-adaptive, controlled self-mutating through small heuristic experiments, self-evolving, proactive, predictive, reactive, and preemptive across reasoning, memory, runtime physiology, and equivalent subsystems.

Engineering interpretation:
- Use the existing canonical agent/runtime, not a second loop.
- Follow the MAPE-K and meta-adaptation architecture in `docs/DIWATA-SELF-ADAPTIVE-CORE.md`.
- Treat physiology as runtime/resource state: memory, CPU, battery, thermal, network, storage, provider health, queues, context and lifecycle.
- Model self-critique is a hypothesis, not independent proof. Verify with deterministic tests, trusted provider acknowledgements, independent measurements, explicit user feedback, or other permitted external evidence.
- Use small reversible experiments, budgets, shadow mode, evidence gates, rollback, audit and expiration.
- Never self-grant permissions, rewrite user instructions, weaken security/approval/financial boundaries, alter identity, or deploy arbitrary self-generated code.
- Arena outputs must not be used for DIWATA AI/ML training, benchmarking, testing, validation, calibration, or self-improvement under current Arena AUP. Operational non-content provider metrics may guide reliability/resource scheduling.
- Preserve the user's requirement for natural benefit while measuring net benefit against host burden, resource cost, privacy, security, correctness, time, money and autonomy.

## 5. Financial core and safeguards

- Begin with read-only financial aggregation, budgeting, cash flow, savings goals, research, portfolio analytics, alerts, backtesting and paper trading.
- Live trading is disabled until separately enabled for a specific provider/account/strategy with explicit limits.
- Use official APIs, least-privilege scopes, secure credentials, decimal-safe money representation, account-scoped permissions, authoritative reconciliation, idempotency, duplicate-order protection, kill switch, loss/exposure limits and immutable audit.
- Never custody funds or collect passwords, OTPs, recovery codes, or session cookies.
- No unattended withdrawals, new beneficiaries, borrowing, leverage, policy cancellation, or other high-impact actions.
- Fail closed on stale/unverified quotes, balances, permissions, market state or provider status.
- Do not promise profit or guaranteed passive income.

## 6. Platform and product workstreams

- Android/iOS mobile-to-PC: build on existing mobile/host foundations; Android unrooted Linux userspace/remote desktop first; iOS remote workstation within platform constraints.
- DIWATA OS: Linux-based product/environment, not a claim that a mobile app can replace every device's firmware. Start with remote VM, then supported Android userspace and explicitly supported hardware images.
- Architecture targets ARMv7, ARM64, x86 and x64 only as build/test targets; never claim universal compatibility without a device/ABI matrix and physical validation.
- Cloud Gaming Hub: official/authorized free or ad-supported services and user-owned hosts; respect regions, quotas, queues, cooldowns, session rules and provider terms. No account farming, ad fraud or limit circumvention.
- Resident runtime target: 300–500 MB on a named, tested device profile. Measure process-tree RSS and peak usage; whole-device RAM is not equivalent.
- Visual identity: culturally researched holographic interpretation of a pre-colonial Filipina diwata; preserve regional cultural distinctions, low-power modes and user control. Avatar is presentation only and must not imply sentience or financial authority.

## 7. Repository instructions and safe workflow

- Repository is a Cindy-based desktop/mobile client monorepo; backend service is separate. Read root `AGENTS.md` and path-specific instructions before code changes.
- Protect user changes; inspect status/source/tests first. PR-first, DCO sign-off on every commit, no secrets in source/logs.
- DCO identity used in existing signed project commits: `Liyontrinity <frediricsasaki@gmail.com>`. Do not invent another identity.
- Do not merge a draft PR, publish a release, execute destructive device changes, or run billable tests without the relevant approval and release gates.
- Main branch observed at `c0570fce2805cd47e71c7beffd9498bd0f1c5ec2` on 2026-12-17 during this audit.
- Repository source and PR metadata can change; re-check live state before every new implementation/merge.

## 8. Current PR and branch ledger (checked 2026-12-17)

| PR | State | Scope | Status/notes |
|---|---|---|---|
| #1 | Closed, merged | Unified product roadmap, finance core, 300–500 MB target, mobile/OS/cloud gaming | Documentation merged. |
| #2 | Closed, not merged | Earlier FreeLLMAPI preset attempt | Superseded by #6. |
| #3 | Closed, merged | Holographic diwata visual identity | Documentation merged; avatar not implemented by this PR. |
| #4 | Closed, merged | Financial agent architecture | Documentation merged; no financial connector or execution implemented. |
| #5 | Open, draft | Shared financial domain contracts | Five commits ahead and two behind main; rebase/update before merge. Package test/typecheck still required. |
| #6 | Closed, not merged | Earlier FreeLLMAPI/Arena provider attempt | Superseded by PR #10 because its branch had diverged from main; no changes merged from #6. |
| #7 | Closed, merged | Guarded self-adaptive core architecture | Documentation merged. |
| #8 | Open, draft | Guarded runtime adaptation planner | 23 commits ahead of main, none behind at latest comparison; GitHub currently reports `mergeable=false`, so inspect conflicts before merge. Planner/host bridge remain declarative; no live actuators, durable journal adapter, Android/iOS sensors, process RSS measurement, or automatic rollback execution. Full workspace validation remains outstanding. |
| #9 | Open, draft | Compact project context and Arena brain architecture | Documentation-only; based directly on main. Original raw transcript of every chat was unavailable, as disclosed in the context file. |
| #10 | Open, draft | FreeLLMAPI and Arena gateway presets | Two provider source/test files; based directly on main. No tests, typecheck, CI, or live API requests verified yet. |

Feature branches observed:
- `diwata/financial-domain-contracts` — PR #5
- `diwata/freellmapi-provider-refresh` — closed/superseded PR #6
- `diwata/ai-provider-gateways` — PR #10
- `diwata/adaptive-runtime-planner` — PR #8
- `diwata/financial-agent-architecture` — merged PR #4
- `diwata/diwata-hologram-identity` — merged PR #3
- `diwata/self-adaptive-core` — merged PR #7
- `diwata/roadmap-mobile-os-cloud-gaming` — merged PR #1
- `diwata/freellmapi-provider` — superseded/closed PR #2

This continuation branch is `diwata/lmarena-primary-brain` (PR #9). Its purpose is to update the authoritative roadmap and compact context and to submit those changes for review. It is not main. An earlier compact-context copy was created on `diwata/roadmap-mobile-os-cloud-gaming`; this newer PR #9 copy supersedes it.

## 9. Prototype history — not current release evidence

Prior assistant reports described:
- `v0.3.1-alpha`: 16/16 tests passing, with token ledger, encrypted Android storage, MCP registry/approval and Termux supervision.
- `v0.3.5-alpha`: 29/29 Node tests plus several reported service/Kotlin/connector-policy/memory-conflict/secure-storage checks.
- Reported unfinished items included embedded/first-class FreeLLMAPI brain, native APK, runtime rebase, physical ARMv7/ARM64 testing, advanced connectors/memory, and live provider tests.

These are historical claims from previous work. They are not independently re-run or validated in this consolidation and must not be reported as current release readiness. The Cindy monorepo and its current shared architecture are the canonical product base; the old standalone alpha is a migration/reference source, not a second product.

## 10. Chat crash and context-management policy

- The exact cause of the user's Android ChatGPT force-close has not been diagnosed; no Android crash log or device trace was inspected. Large conversation rendering/context may contribute, but it is not confirmed as the root cause.
- Do not load every long DIWATA conversation into each resume session. Load this file, the unified roadmap, the specific relevant design doc, and the exact code/PR evidence for the task.
- Retrieve only the original conversation segment needed to resolve an ambiguity or confirm a user decision. Keep a dated decision/change log and source pointers instead of copying full transcripts.
- Keep the resume packet concise; avoid giant inline diffs, enormous generated responses, and repeated project-history dumps.
- This reduces unnecessary conversation payload but cannot guarantee that the ChatGPT Android app will never crash.

## 11. Mandatory resume checklist

1. Read this file first, then `docs/DIWATA-UNIFIED-ROADMAP.md`, `docs/DIWATA-AI-BRAIN-ARCHITECTURE.md`, and only the relevant focused spec.
2. Recheck current main SHA, branches, PRs, source tree, root/path instructions, and CI status.
3. Classify each feature as implemented-and-tested, implemented-but-untested, planned, blocked, or unknown.
4. Map existing provider registry, memory/session, scheduler, host, MCP/plugin, permissions and secure-storage contracts before coding.
5. Make small changes on the relevant feature branch; add focused tests; run package tests/build/typecheck, lint, engineering guards, DCO and CI as required.
6. Keep PRs draft until repository-level checks and review pass. Do not merge overlapping/stale branches without comparing against current main.
7. For Arena, confirm eligibility/terms, secure key configuration, spend caps, privacy boundaries and model availability before any billable request.
8. For FreeLLMAPI, verify the user's current Termux service, port, key, model list, chat, streaming, tool calls and MCP state separately.
9. For mobile claims, build and test on real named devices/ABIs. For RAM claims, measure DIWATA process-tree RSS and peak.
10. Record each change, evidence, tests, limitations, and next action here. Never claim work was completed unless a tool or test verified it.

## 12. Next implementation order

1. Complete review of PR #5, #6 and #8 against current main; run CI/package checks or keep them draft if unavailable.
2. Finish FreeLLMAPI provider preset integration and tests in PR #10; validate endpoint protocol routes and model discovery. Treat Arena API as a separate gated optional API, not as free web access.
3. Implement one provider-selection policy centered on FreeLLMAPI's model pool and other authorized APIs, with task capabilities, privacy classification, cost/quota checks, explicit fallback, and auditable provider status. Add only a manual Open Arena handoff; no website automation.
4. Integrate bounded self-adaptation with trusted telemetry, canonical persistence, scheduler and rollback; do not use Arena output for AI improvement/evaluation.
5. Continue finance read-only and paper-trading capability foundations before any live trading.
6. Build Android/desktop workstation and DIWATA OS prototypes only after source architecture mapping and mobile feasibility checks.
7. Validate resource targets and release builds on real devices; publish only verified capabilities.
