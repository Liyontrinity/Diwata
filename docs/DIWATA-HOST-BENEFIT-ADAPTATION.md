# DIWATA Intrinsic Host-Benefit and Self-Adaptation Policy

**Status:** Additive architecture and implementation contract  
**Applies to:** The single canonical DIWATA runtime and every existing workstream  
**Relationship:** Supplements `DIWATA-SELF-ADAPTIVE-CORE.md`; it does not replace existing requirements.

## 1. Foundational requirement

DIWATA must be inherently and continuously oriented toward producing a net benefit for the user/host. Her self-optimization is not an independent objective and must never become self-serving.

Every proposed adaptation must be evaluated against the combined outcome for:
- The host: usefulness, correctness, time, money, privacy, security, autonomy, accessibility, and device impact.
- DIWATA: reliability, task performance, availability, maintainability, and resource efficiency.
- The surrounding environment: provider limits, platform rules, network conditions, and authorized operating context.

An improvement to DIWATA's internal metrics is not a successful improvement if it creates a greater cost, burden, risk, or loss of control for the host.

## 2. Continuous self-management

The core design follows a feedback-control architecture (MAPE-K): Monitor, Analyze, Plan, Execute, and shared Knowledge. DIWATA extends this with prediction, independent guarding, outcome verification, learning, and meta-evaluation of the adaptation rules themselves.

The adaptation capability must remain shared infrastructure of the existing runtime. It must not become a competing agent, memory store, scheduler, provider registry, or permission system.

### Required self-* properties

- **Self-aware:** maintain a bounded, timestamped picture of internal health and operating context.
- **Self-monitoring:** observe task outcomes, errors, latency, resource use, provider health, queue pressure, and feedback.
- **Self-diagnosing:** identify probable causes and distinguish evidence from hypotheses.
- **Self-correcting:** choose bounded recovery steps and verify whether they worked.
- **Self-optimizing:** improve quality, reliability, latency, resource use, and cost without violating host-benefit constraints.
- **Self-sustaining:** preserve essential service under constrained resources through graceful degradation, checkpoints, and recovery; do not imply unlimited operation or immunity to OS suspension.
- **Self-adaptive:** adjust eligible strategies to changing task and runtime conditions.
- **Self-evolving:** refine operational heuristics and prepare code changes through controlled, inspectable development workflows.
- **Proactive and predictive:** forecast likely problems with calibrated confidence, a stated horizon, and a safe fallback.
- **Reactive:** respond to verified current events and user feedback.
- **Preemptive:** protect higher-priority work by deferring only eligible, cancellable, lower-priority work under explicit policy.

## 3. Host-benefit evaluation

For a proposed internal adaptation, calculate a conservative score:

`netHostBenefit = expectedBenefit - expectedHostBurden - expectedResourceCost`

The scores are normalized estimates, not objective truth. Each score must carry its evidence, context, provenance, confidence, and evaluation window in the eventual experiment record.

A candidate can enter a limited canary only when all conditions hold:
1. It is a low-risk, reversible internal adaptation.
2. The expected net host benefit is positive and above the configured minimum.
3. Evidence confidence meets the configured threshold.
4. An independent verifier supports the expected outcome.
5. It does not touch protected boundaries or high-impact user actions.
6. It fits the experiment's compute, time, sample, and concurrency budgets.
7. It has a known-good fallback and a measurable rollback condition.

Candidates that lack sufficient evidence remain in offline replay or shadow mode. A negative or neutral net-benefit result is rejected. The first implementation exposes a pure deterministic evaluator; it does not execute the candidate.

## 4. Protected boundaries

The adaptation system cannot rewrite, weaken, bypass, or grant itself control over:
- User instructions, preferences, consent, identity, or account ownership.
- Authentication, credentials, security controls, audit history, approval gates, or permission policy.
- Financial execution permissions, account scope, trading limits, kill switches, or provider reconciliation.
- Destructive device-operation confirmations, backup requirements, or recovery protections.
- Platform safety restrictions and provider terms.

High-impact actions—including real-money transactions, withdrawals, purchases, messages, credential changes, destructive device operations, and external account writes—must never be used as heuristic experiments or reward signals. A separate user-authorized deterministic workflow may handle permitted actions, but the self-adaptation loop cannot experiment on them.

## 5. Self-mutation and evolution

Self-mutation means bounded refinement of non-privileged operational artifacts, such as heuristic parameters, task templates, retrieval/cache policies, and retry/backoff strategies.

It does not mean unrestricted live self-rewriting. Code changes must be proposed in an isolated branch or workspace, tested, security-reviewed, built with provenance, retained alongside a known-good version, and deployed only through existing release authorization. Canary and rollback controls are required for runtime changes.

## 6. Resource and platform constraints

Use existing host telemetry and lifecycle APIs. The mobile resident-runtime target remains 300–500 MB and must be measured on named device profiles. Account for child processes and remote workloads separately rather than hiding their resource use.

On Android, use platform-supported background execution and scheduling. The application must respect Doze, force-stop, process lifecycle, battery, and thermal constraints. DIWATA must not promise continuous execution when the operating system does not permit it.

Unknown, stale, contradictory, or unavailable telemetry must produce a safe no-change or shadow-only result. Never infer a healthy state from missing data.

## 7. Implementation status and staged delivery

- **Present in this change:** deterministic runtime adaptation recommendations with explicit insufficient-data handling; confidence-gated forecasts; a privacy-bounded, concurrent telemetry collector with reader deadlines and cooperative cancellation; a collector-to-planner orchestration function; a host bridge that reuses the existing canonical machine-status reader for whole-device memory and CPU telemetry; a pure host-benefit evaluator that consumes the same structured independent-verification evidence as the experiment controller (not a caller-supplied verification boolean); independent-evidence verification using the host clock; a bounded offline-replay/shadow/canary experiment planner; a bounded metadata-only adaptation journal contract; and focused unit tests.
- **Not yet implemented by this change:** Android/iOS sensor and lifecycle adapters; process-tree RSS accounting for the DIWATA resident-process group; persistent experiment records; automated canary execution; runtime actuators; calibrated predictive models; rollback execution; and self-generated code deployment. The new host bridge measures whole-device RAM/CPU from the existing machine-status contract; it does not claim to measure DIWATA's 300–500 MB resident-process-group target. Existing mobile debug health metrics are diagnostic-only and are not wired into this production adaptation path. The experiment planner only returns decisions; it does not execute, mutate live heuristics, or deploy/promote changes.
- **Next stages:** inventory and connect existing signals and policy gates; add passive snapshots; implement deterministic self-healing; persist experiment records through canonical storage; integrate guarded low-risk canaries with existing runtime controls; then calibrate predictive/preemptive behavior; finally add the controlled code-evolution pipeline.

No capability is considered implemented merely because it appears in this document. Each stage requires code, tests, integration evidence, and device/resource validation.

## 8. Research references

- IBM autonomic computing and MAPE-K architecture: https://www-03.ibm.com/autonomic/pdfs/AC%20Blueprint%20White%20Paper%20V7.pdf
- Self-adaptive software and dependability research: https://doi.org/10.1145/1516533.1516538
- Huang et al., *Large Language Models Cannot Self-Correct Reasoning Yet* (ICLR 2024): https://proceedings.iclr.cc/paper_files/paper/2024/hash/8b4add8b0aa8749d80a34ca5d941c355-Abstract-Conference.html
- Wachi, Shen & Sui, *A Survey of Constraint Formulations in Safe Reinforcement Learning* (IJCAI 2024): https://doi.org/10.24963/ijcai.2024/913
- Google SRE, canarying releases and rollback: https://sre.google/workbook/canarying-releases/
- NIST AI Risk Management Framework: Generative AI Profile: https://doi.org/10.6028/NIST.AI.600-1
- OWASP AI agent security and least-privilege tool controls: https://genai.owasp.org/agentic-applications-2026/asi02-tool-misuse-and-exploitation/
- Android Developers, background work and process lifecycle: https://developer.android.com/develop/background-work

## 9. Runtime telemetry and experiment journal

The platform-neutral telemetry collector accepts only allowlisted numeric and enum measurements for memory, CPU, battery, thermal state, network state, scheduler pressure, context utilization, and optional forecasts. Each native reader is independently bounded by a timeout. Failed or invalid readings are marked unavailable; they are never converted into healthy defaults. Partial snapshots may be used only with the planner's existing freshness and validity checks.

The collector does not accept conversation content, prompts, file paths, account identifiers, device identifiers, credentials, or arbitrary diagnostic payloads. It does not upload telemetry. Reader calls are bounded by a per-reader deadline; adapters that honor the supplied AbortSignal can stop their work when the deadline expires. Platform-specific readers and the runtime scheduling integration must still be supplied by the host application. `collectAndPlanRuntimeAdaptation` connects the collector to the deterministic planner and returns recommendations without executing them.

The bounded adaptation journal stores only experiment identifiers, timestamps, phase transitions, decisions, reason codes, normalized benefit/confidence scores, sample counts, elapsed time, and verification status. It strips unknown fields, deduplicates event IDs, serializes concurrent writes, validates persisted data, and fails closed rather than overwriting corrupt records.

The journal is a storage contract, not a completed storage backend. The host must provide an atomic, private local storage adapter, apply its encryption and backup policy, and keep the journal outside cloud sync unless the user explicitly enables an appropriate sync policy. No conversation or personal content belongs in the journal.

The collector is also exposed through `collectAndPlanRuntimeAdaptation`, which passes an accepted complete or partial snapshot into the deterministic runtime planner and returns both the telemetry result and a declarative plan. If no usable metrics exist, the cycle returns no plan. It never executes recommendations.


## 10. Single-source evidence contract

A candidate carries one structured `AdaptationVerificationEvidence` record. The host-benefit evaluator validates that record before returning canary eligibility, and the experiment controller uses that same record for sample-count transitions. Freshness is checked against the host runtime clock passed to the verifier; a timestamp supplied inside the evidence cannot certify its own freshness. The evidence age and minimum sample threshold come from verifier policy, not candidate-controlled fields. A separate caller-supplied `independentlyVerified` boolean is not accepted as proof. The `verifier` classification and measured values must be produced by a host-owned measurement/test adapter; model-generated claims must never be passed as trusted evidence. Production callers use the host clock default rather than a model-selected timestamp. Invalid, stale, insufficient, or model-self-critique-only evidence remains shadow-only; independently verified regression or guardrail breach rejects the candidate or recommends rollback according to its current phase.


## 11. Existing host machine-status bridge

`apps/host/src/platform/diwata-runtime-adaptation.ts` adapts the canonical `MachineStatus` reader into the maker-core telemetry contract. It shares one status read across memory and CPU readers, converts bytes to MiB, preserves unavailable readings as unavailable, and returns declarative recommendations only. The memory metric is whole-device memory pressure; it is not the DIWATA process group's resident RSS. The 300–500 MB acceptance target still requires process-tree accounting and named real-device benchmarks. This bridge is an integration seam and is not yet wired into the host's scheduler or application lifecycle.


## 12. Bounded resource trend estimator

`packages/maker-core/src/resource-trend-forecast.ts` provides a pure in-memory linear-trend estimator for numeric memory and CPU observations. Its default window is 12 samples, minimum history is five samples, maximum observation age is five minutes, maximum adjacent sample gap is 90 seconds, and forecast horizon is one minute. It emits a metric only when its linear-fit score meets the configured threshold; CPU estimates are clamped to 0–100 and memory estimates cannot be negative. The reported fit score is derived from R-squared and is a goodness-of-fit measure, **not a calibrated probability of correctness**. The host adapter accepts an optional retained estimator and feeds it the canonical machine-status samples, so the trend can produce a forecast after sufficient history has accumulated. The adapter does not retain the estimator between calls or schedule itself: a host-owned lifecycle must keep the estimator instance alive and invoke the adapter periodically. The estimator does not persist samples or execute the resulting recommendations.


## 13. Bounded host monitoring lifecycle

`apps/host/src/platform/diwata-runtime-adaptation-service.ts` adds an explicitly startable/stoppable, single-flight monitor. Its default cadence is 60 seconds (bounded between 30 seconds and one hour), it retains one in-memory trend estimator across cycles, does not overlap collection cycles, and stops scheduling after `stop()`. Observer callbacks receive declarative plans; the service itself performs no adaptation actions. The host entrypoint now starts the service after scheduler startup and stops it during owner retirement and process shutdown. It runs only while the host runtime is active; Android/iOS lifecycle integration remains separate.
