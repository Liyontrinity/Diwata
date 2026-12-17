# DIWATA — Compact Continuation Context

Last consolidated: 2026-12-17
Purpose: Load this file first when resuming DIWATA so the project can continue without reopening large chat histories. This is a navigation/operational summary; the unified roadmap remains the fuller product specification.

## 1. Product identity and non-negotiable direction

- DIWATA is one unified product and one canonical agent runtime, extending the existing Cindy architecture. Do not create a competing second agent, duplicate provider registry, scheduler, memory store, or tool-execution path.
- Primary mission: autonomous digital trading and personal finance/wealth-management agent, with autonomy bounded by explicit permissions, risk controls, reconciliation, and user authorization.
- Complementary workstreams: mobile-to-PC/Linux workstation, DIWATA OS, cloud-gaming coordination, and general-purpose assistance.
- User wants the assistant to continue routine improvements proactively and avoid requiring repeated prompts for every small change. Report honestly; do not claim background work or completion unless actually performed.
- Avoid costly mistakes. Preserve working infrastructure and data; use branches, tests, backups, staged changes, and reversible operations.

## 2. DIWATA core behavior requirements

DIWATA must be inherently beneficial to its host/user, with benefit expressed through reliable, measurable operation rather than unsupported claims. Her core architecture should continuously and safely support:
- self-monitoring, self-optimization, self-correction, self-efficiency, self-sustainability, self-adaptation, and controlled self-evolution;
- small, bounded heuristic experiments with evaluation, rollback, and no uncontrolled self-modification;
- proactive, predictive, reactive, and preemptive behavior;
- equivalent improvement across her reasoning/agent core, memory, workflows, runtime, and relevant host-facing integrations.
Changes must preserve user intent, privacy, security, stability, resource budgets, and explicit permission boundaries. DIWATA must not silently expand authority or alter her own safeguards.

## 3. Unified architecture rules

- Extend existing shared packages and Cindy foundations before adding new subsystems.
- One canonical session/memory model; migrate earlier JSONL memory explicitly and test migrations.
- One scheduler, provider registry, MCP/plugin lifecycle, permission model, audit trail, and execution path.
- FreeLLMAPI is a first-class provider target. Earlier compatibility findings: OpenAI-compatible `/v1/chat/completions`, `/v1/models`, streaming/tool calls, Bearer auth, plus separate `/mcp` endpoint. Prior intended Termux base URL: `http://127.0.0.1:3001/v1`. Revalidate against the user's actual running service before claiming live connectivity.
- Use secure platform storage for credentials; never commit keys, passwords, OTPs, recovery codes, or session cookies.
- Support MCP/connectors through explicit discovery, least privilege, user approvals for sensitive actions, revocation, and audit logs.
- Design for ARMv7 and ARM64 only as target architectures until each device/ABI combination is built and physically tested. Do not claim universal compatibility.
- Target 300–500 MB resident runtime on a named supported mobile profile; this is a measured engineering target, not a guarantee for every workload. Lazy-load heavy features, bound queues/concurrency, stream and paginate, use backpressure, and isolate optional heavy jobs.

## 4. Financial autonomy and safety

- Start read-only: account aggregation, budgeting, cash-flow, savings goals, research, portfolio analytics, alerts, backtesting, and paper trading.
- Live trading stays disabled until separately enabled for a specific provider/account/strategy with explicit risk limits.
- Require explicit authorization for transfers, payments, purchases, insurance changes, withdrawals, beneficiaries, leverage, new instruments/strategies, and other high-impact actions.
- Use fail-closed behavior for stale/conflicting/unverified quotes, balances, permissions, market state, or provider status.
- Enforce position/exposure/order/loss limits, kill switch, duplicate-order protection, idempotency where available, immutable audit records, and provider-side reconciliation.
- Never promise profit or guaranteed passive income. Do not custody user assets or bypass provider security/terms.

## 5. Other product workstreams

- Mobile workstation: Android unrooted Linux userspace/remote desktop first; iOS remote workstation within platform constraints. No promises of universal firmware replacement, jailbreak, or bootloader bypass.
- DIWATA OS: Linux-based environment/product layer; begin with remote VM, then supported Android userspace and explicitly supported hardware images.
- Cloud gaming: legitimate providers and user-authorized hosts only; respect regional eligibility, queues, quotas, session rules, and terms. No account farming, ad fraud, queue circumvention, or limit bypass.
- Visual identity: holographic interpretation of a pre-colonial Filipina diwata, culturally researched and respectful of regional differences; avatar must not imply sentience, authority, certainty, or obscure financial disclosures. User can disable visual/voice effects.

## 6. Known project records (historical; re-verify before relying)

- Repository: https://github.com/Liyontrinity/Diwata
- Branch: `diwata/roadmap-mobile-os-cloud-gaming`
- Commit recorded in prior conversation: `efe0902`
- Draft PR recorded in prior conversation: #1
- Roadmap file: `docs/DIWATA-UNIFIED-ROADMAP.md`
- Earlier standalone prototype reported as `v0.3.5-alpha`; prior assistant reported 29/29 Node tests passing and some safety/security checks. These results are historical reports, not independently re-run in this consolidation.
- Earlier blockers reported: embedded/first-class FreeLLMAPI integration not complete, native APK not complete, runtime rebasing not complete, and real-device ARMv7/ARM64 testing not complete.
- A previous GitHub branch operation reportedly encountered HTTP 403; later work did create the roadmap branch/commit/PR. Check current GitHub state before any write or merge.
- The roadmap commit was described as documentation-only; do not confuse roadmap content with implemented functionality. Main branch was reported untouched at that time.

## 7. Current verified action in this consolidation

- Retrieved and read `docs/DIWATA-UNIFIED-ROADMAP.md` from branch `diwata/roadmap-mobile-os-cloud-gaming` during this session.
- The roadmap includes the unified Cindy/DIWATA architecture, FreeLLMAPI, mobile workstation, DIWATA OS, cloud gaming, background operation, earlier-alpha migration, financial trading/personal wealth management, 300–500 MB runtime target, and visual identity.
- This session has not independently inspected or tested the full source tree, re-run test suites, built an APK, or verified live FreeLLMAPI connectivity.

## 8. Mandatory resume procedure

1. Read this compact context and the unified roadmap first.
2. Retrieve the latest user-approved requirements from project conversations only when a decision or detail is missing; do not reload every long transcript by default.
3. Inspect current GitHub branch, PR, commits, and source tree before changing anything. Confirm working tree/branch and protect main.
4. Classify every item as: implemented + tested; implemented but untested; planned; blocked; or unknown. Never promote a plan or prior claim into verified status.
5. Make small, isolated changes on a feature branch. Reuse existing abstractions. Add tests and run the narrowest relevant checks, then broader checks.
6. Record each change, evidence, test output, known limitation, and next action in project documentation.
7. For mobile/runtime claims, require reproducible builds and physical-device tests. For provider claims, verify actual endpoint/model/auth/stream/tool behavior.
8. Keep this file concise and update it whenever a major decision, implementation, test, blocker, or release status changes.

## 9. Immediate next technical sequence

1. Inspect repository tree and actual source architecture; map packages, apps, backend, provider abstraction, memory/session, scheduler, MCP/plugins, Android native layer, CI, and tests.
2. Compare actual code with the roadmap and this context; produce a gap matrix without modifying code.
3. Confirm the latest branch/PR state and resolve any stale historical assumptions.
4. Implement or finish FreeLLMAPI as an extension of the existing provider abstraction; test model listing, auth, streaming, cancellation, tool calls, errors, retries, and local Termux connectivity.
5. Audit and consolidate memory/session and scheduler behavior; implement bounded self-monitoring/optimization loops with evaluations, approvals, rollback, and auditability.
6. Continue financial read-only and paper-trading foundations before any live execution.
7. Profile runtime and test Android builds/ABIs on actual devices before making compatibility or RAM claims.
