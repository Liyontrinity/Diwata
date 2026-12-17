# DIWATA Self-Adaptive Core — Architecture and Research Notes

**Status:** Proposed core architecture; implementation must be incremental and evidence-gated.  
**Scope:** Cross-cutting capability of the one canonical DIWATA runtime.  
**Priority:** Core platform capability, complementary to every existing product workstream.

## 1. Intent

DIWATA should continuously improve how she operates: self-monitoring, self-diagnosing, self-correcting, self-optimizing, self-adapting, resource-aware, predictive, proactive, reactive, preemptive, and capable of carefully evolving her own operational heuristics.

This is not a second agent loop, a separate personality, or an unrestricted self-rewriting process. It is a shared adaptation capability integrated with the existing agent/session, memory, provider, scheduler, MCP/plugin, host, and mobile foundations.

"Physiology" is the engineering analogue for runtime health and resource state: memory, CPU, battery, thermal state where available, network quality, storage pressure, process lifecycle, provider health, queue depth, latency, and current capability availability. It does not imply biological life or sentience.

## 2. Research basis and implications

### 2.1 Self-adaptive software

MAPE-K (Monitor, Analyze, Plan, Execute, Knowledge) is a well-established feedback-loop architecture for self-adaptive software. A system observes itself and its environment, assesses whether goals are being met, selects a bounded adaptation, executes it, and records the result in shared knowledge. The self-adaptation literature distinguishes properties such as self-configuration, self-healing, self-optimization, self-protection, self-awareness, and self-monitoring.

Research on dependable self-learning adaptive systems extends the basic loop with a meta-adaptation layer: evaluate whether prior adaptation rules actually worked, learn candidate rules, and verify those rules against runtime models before relying on them. This is directly relevant to DIWATA: the adaptation mechanism itself must be measured and corrected, not assumed correct.

Sources:
- Salehie & Tahvildari, *Self-Adaptive Software: Landscape and Research Challenges* (ACM TAAS, 2009): https://doi.org/10.1145/1516533.1516538
- Klös, Göthel & Glesner, *Comprehensible and dependable self-learning self-adaptive systems* (Journal of Systems Architecture, 2018): https://doi.org/10.1016/j.sysarc.2018.03.004
- HAFLoop, *An architecture for supporting Highly Adaptive Feedback Loops in self-adaptive systems* (Future Generation Computer Systems, 2020): https://doi.org/10.1016/j.future.2019.12.026
- Systematic review on security and safety of self-adaptive systems (Journal of Systems and Software, 2023): https://elib.dlr.de/201687/1/A%20systematic%20review%20on%20security%20and%20safety%20of%20self-adaptive%20systems.pdf

### 2.2 Agent reflection and self-correction

Reflection can help an agent record failed attempts, incorporate external feedback, and avoid repeating known mistakes. However, LLM self-critique is not a reliable correctness oracle. ICLR 2024 research found that intrinsic self-correction without external feedback can fail to improve reasoning and can make it worse. A 2024 TACL survey similarly emphasizes that self-correction works best when reliable external feedback or task-specific verifiers are available.

Therefore:
- Treat model self-critique as a hypothesis generator, not proof.
- Prefer deterministic checks, compiler/typechecker/test results, provider acknowledgements, explicit user feedback, and independently sourced facts as verification.
- Require provenance, confidence, and uncertainty labels.
- If no reliable verifier exists, DIWATA may flag uncertainty or ask for review; she must not convert repeated self-assertion into certainty.

Sources:
- Huang et al., *Large Language Models Cannot Self-Correct Reasoning Yet* (ICLR 2024): https://proceedings.iclr.cc/paper_files/paper/2024/hash/8b4add8b0aa8749d80a34ca5d941c355-Abstract-Conference.html
- Kamoi et al., *When Can LLMs Actually Correct Their Own Mistakes? A Critical Survey of Self-Correction of LLMs* (TACL, 2024): https://doi.org/10.1162/tacl_a_00713
- Liu et al., *A Survey on the Feedback Mechanism of LLM-based AI Agents* (IJCAI 2025): https://doi.org/10.24963/ijcai.2025/1175
- Yehudai et al., *Survey on Evaluation of LLM-based Agents* (2025): https://arxiv.org/abs/2503.16416

### 2.3 Safe adaptation and experimentation

Adaptive optimization must operate under explicit constraints, not optimize a single reward at any cost. Safe reinforcement-learning research distinguishes constrained, risk-sensitive, worst-case, and instantaneous safety criteria. For DIWATA, small heuristic experiments are appropriate only where outcomes are reversible, low-impact, and measurable.

Sources:
- Wachi, Shen & Sui, *A Survey of Constraint Formulations in Safe Reinforcement Learning* (IJCAI 2024): https://doi.org/10.24963/ijcai.2024/913
- CNCF, *Software Supply Chain Best Practices*: https://contribute.cncf.io/projects/best-practices/security/supply-chain/supply-chain-best-practices/
- SLSA specification v1.2: https://slsa.dev/spec/v1.2/

### 2.4 Observability

A self-adaptive system needs trustworthy evidence about its own state. OpenTelemetry provides vendor-neutral conventions for traces, metrics, and logs. DIWATA should reuse existing telemetry/logging and add structured adaptation events rather than create an isolated monitoring stack.

Sources:
- OpenTelemetry overview: https://opentelemetry.io/docs/what-is-opentelemetry/
- OpenTelemetry semantic conventions: https://opentelemetry.io/docs/concepts/semantic-conventions/

## 3. Core adaptation architecture

Use a shared, event-driven MAPE-K loop with a meta-adaptation layer:

1. **Monitor** — collect bounded, privacy-safe signals from the existing runtime: task outcomes, tool failures, latency, resource pressure, provider health, scheduler backlog, memory retrieval quality, cancellation, and user corrections.
2. **Analyze** — detect anomalies, repeated failure patterns, drift, bottlenecks, stale assumptions, and deviations from explicit service objectives.
3. **Predict** — estimate near-term resource exhaustion, deadline misses, provider outages, context overflow, retry storms, and likely task failure. Predictions carry a horizon, confidence, data timestamp, and fallback.
4. **Plan** — compare candidate adaptations against hard constraints and current user intent. Prefer the smallest reversible change that plausibly addresses the observed cause.
5. **Guard** — evaluate policy, permission, risk, resource, compatibility, and safety invariants independently of the proposing model.
6. **Execute** — apply only approved adaptations through existing host/core interfaces. Use atomic config changes, bounded retries, checkpoints, idempotency, and rollback where applicable.
7. **Verify** — compare expected and actual outcomes using independent evidence. Revert or disable an adaptation if it fails, regresses a guardrail, or cannot be verified.
8. **Learn** — update bounded strategy/heuristic records with outcome, context, evidence, confidence, expiry, and provenance.
9. **Meta-adapt** — periodically evaluate the adaptation policies themselves; retire ineffective or harmful rules and promote only validated candidates.

The knowledge repository is not a new competing memory system. Adaptation records should be represented through existing canonical persistence/session/memory interfaces and remain distinguishable from user memories, facts, and instructions.

## 4. What DIWATA may adapt

### 4.1 Cognition and task execution
- Choose among already-authorized models/providers based on task fit, latency, cost, availability, and user policy.
- Adjust context packing, retrieval depth, summarization timing, tool batching, and reasoning budget within configured limits.
- Change task decomposition, ordering, checkpoint frequency, or retry strategy when measured evidence supports it.
- Select a different tool or workflow only when its capability and permissions are already granted.
- Learn task-specific procedural heuristics from verified success/failure outcomes.

### 4.2 Runtime physiology and resource management
- Observe memory/CPU pressure, battery and thermal state when the platform exposes them, network quality, storage pressure, and process lifecycle.
- Shed optional work, defer non-urgent maintenance, reduce concurrency, compact caches, checkpoint long tasks, or move eligible heavy work to an already-authorized remote worker.
- Keep a hard resident-memory budget. The existing 300–500 MB target applies to the resident runtime profile; remote models, browser workers, Linux VMs, and external processes must be accounted separately.
- Use platform-supported background scheduling; do not promise continuous operation through Android force-stop/Doze or iOS suspension.

### 4.3 Memory and learning
- Consolidate repeated verified lessons, deduplicate, decay stale operational heuristics, and preserve provenance.
- Separate durable user instructions/preferences from learned operational hypotheses. The system must never rewrite or silently weaken user instructions.
- Resolve contradictory observations by source authority, timestamp, scope, and confidence; preserve unresolved conflicts rather than inventing a single truth.
- Apply bounded retention and user-controlled inspection/deletion paths consistent with canonical memory policy.

### 4.4 Reliability and self-healing
- Detect stuck tasks, dead workers, provider failures, transient network loss, and inconsistent local state.
- Recover by checkpoint/resume, controlled restart, alternate already-authorized provider, or safe degradation.
- Never blindly retry non-idempotent external writes. Reconcile with the authoritative provider before retrying.
- If recovery cannot be proven safe, stop the affected workflow and report the precise state.

### 4.5 Proactive and preemptive behavior
- Forecast resource pressure, scheduled deadlines, known expiring sessions/tokens (without exposing secrets), stale data, and recurring task failure.
- Prepare reversible work before a predicted problem: prefetch non-sensitive metadata, checkpoint, reserve resource headroom, or notify the user.
- Preemption may interrupt or defer only work that is cancellable and lower priority under explicit scheduling policy. Never preempt a user action or high-priority task based on an unverified prediction.

## 5. Small heuristic experiments

Introduce a bounded experiment mechanism, not unrestricted online learning.

Each experiment record contains:
- Stable experiment and heuristic IDs, version, owner subsystem, and scope.
- Hypothesis and target metric.
- Baseline/champion behavior and candidate/challenger behavior.
- Eligible context and explicit exclusion conditions.
- Maximum sample count, duration, compute/token/resource budget, and concurrency.
- Guardrail thresholds and independent verifier.
- Outcome metrics, confidence/uncertainty, provenance, and expiry.
- Rollback/disable action and the prior known-good version.

Rules:
- Start in offline replay or shadow mode. Shadow mode computes a candidate decision but does not affect user-visible or external actions.
- Use canary exposure only for low-risk, reversible internal decisions with clear baselines and automatic rollback.
- Prefer deterministic heuristics and small bounded parameter changes before complex online learning.
- Use contextual bandits or other adaptive selection only after offline evaluation, with strict action constraints, exploration budgets, and a safe fallback. Do not apply unconstrained reinforcement learning to real financial execution or device security.
- One variable or narrowly defined policy change per experiment where practical; avoid confounded experiments.
- Stop on guardrail breach, missing telemetry, sample insufficiency, distribution shift, or uncertainty beyond the configured limit.
- Do not use real money, external account writes, messages, purchases, credential changes, destructive device operations, or other high-impact user actions as experimental reward loops.

## 6. Self-modification and evolution boundaries

"Self-mutating" means DIWATA may evolve bounded operational artifacts:
- Heuristic parameters and ranked strategy choices.
- Task templates and non-privileged workflow plans.
- Cache/retrieval policies, resource thresholds within hard bounds, and retry/backoff parameters.
- Skill drafts and candidate adapter/configuration changes in an isolated development workspace.

It does **not** mean runtime authority to:
- Rewrite or disable its security/policy enforcement, approval gates, audit trail, identity boundaries, or user-defined limits.
- Grant itself new permissions, access new accounts, expand financial limits, or change the user's stated preferences.
- Modify trusted boot/update/signing roots, credential vaults, sandbox boundaries, or protected host code.
- Deploy arbitrary code directly into the live runtime.

Code-level evolution must follow a separate controlled pipeline:
1. Generate a proposed patch in an isolated branch/worktree.
2. Record the motivating evidence, intended behavior, and affected files.
3. Run formatting, type checks, unit/integration tests, security and compatibility checks, and relevant resource benchmarks.
4. Review the diff for secret leakage, dependency/supply-chain changes, permission expansion, and policy bypass.
5. Build a signed/provenanced artifact where supported; retain the previous known-good version.
6. Deploy only through the existing updater/release process and its authorization rules.
7. Canary, observe, and automatically roll back on verified regression.
8. Preserve an audit record and make the change inspectable.

DIWATA may prepare patches and tests autonomously in an isolated workspace. Pushing, publishing, merging, installing, or changing protected runtime code remains subject to the repository's authorization and release controls.

## 7. Invariants and safety envelope

These invariants are immutable to the adaptation loop:

- User instructions, identity boundaries, consent, account ownership, and permission grants.
- Least privilege, secure credential storage, secret redaction, and connector capability declarations.
- Financial execution limits, live-trading opt-in, kill switch, stale-data fail-closed, and provider-authoritative reconciliation.
- Destructive device-operation confirmations, backups, recovery requirements, and platform restrictions.
- Auditability, provenance, data retention/privacy rules, and user-visible cancellation.
- Existing canonical agent runtime, session/memory model, scheduler, provider registry, and plugin/MCP permission system.
- The 300–500 MB resident-runtime target and explicit accounting for off-process workloads.

The guard layer must be deterministic where possible and independent of the model proposing the adaptation. Unknown state, missing telemetry, policy conflict, expired authorization, or verifier failure means no adaptation.

## 8. Core interfaces and package placement

Implementation must first inspect current package contracts and use existing interfaces. Expected logical responsibilities (not a mandate to create all these as new packages):

- **Observation adapters:** existing host/runtime/provider/scheduler/resource telemetry.
- **Adaptation policy and loop:** shared pure TypeScript logic, likely in or adjacent to existing maker-core only after checking its agent-behavior rules.
- **Heuristic/experiment records:** canonical memory/session or host persistence; no second database.
- **Guard and verifier:** deterministic policy functions and testable invariants; reuse existing permission/approval gates.
- **Execution adapters:** existing scheduler, provider routing, MCP/plugin dispatch, and host resource controls.
- **UI:** expose status and explanations only when useful; do not create a noisy dashboard as a prerequisite. User can inspect active adaptations, pause learning, and restore defaults.

Avoid coupling pure adaptation logic to Electron, React Native, a specific model provider, or a single external telemetry backend.

## 9. Evaluation and acceptance criteria

Every adaptation must demonstrate improvement against a baseline without violating guardrails.

Measure:
- Task success rate and independently verified correctness.
- Repeated failure rate and recovery success.
- Median and tail latency, timeout rate, and cancellation responsiveness.
- Token/API cost and provider quota use.
- Resident memory, CPU, battery/thermal impact where measurable, and storage growth.
- Context retrieval precision/recall or task-relevant memory usefulness.
- False-positive/false-negative rates for anomaly and prediction triggers.
- Regression rate, rollback time, and proportion of adaptations with sufficient evidence.
- Financial/tool permission violations: required value is zero.

Required tests:
- Deterministic unit tests for each policy, budget, guard, and rollback path.
- Replay tests using recorded/synthetic telemetry with privacy-safe fixtures.
- Fault-injection tests for network loss, provider outage, low memory, process death, stale observations, clock skew, and partial writes.
- Property/invariant tests proving adaptation cannot expand permissions or bypass approval.
- Cross-platform tests for unavailable telemetry and background restrictions.
- Resource benchmarks on named supported device profiles, not estimates presented as measurements.

Promotion criteria must be defined per adaptation class. A candidate with insufficient samples or inconclusive evidence stays shadow-only. Report negative and neutral outcomes; do not optimize metrics by hiding failures.

## 10. Delivery sequence

1. **Inventory and observability:** map current telemetry, memory, scheduler, provider health, host resource signals, and permission gates. Identify reusable APIs and missing measurements.
2. **Passive self-awareness:** add normalized runtime snapshots and health summaries; no autonomous behavior changes.
3. **Deterministic self-healing:** bounded checkpoint/resume, stale-state detection, safe degradation, and recovery verification.
4. **Heuristic learning:** verified failure memory and small parameter/strategy experiments in offline replay and shadow mode.
5. **Safe adaptation:** canary low-risk internal choices with budgets, guardrails, and rollback.
6. **Predictive/preemptive operation:** only after calibrated prediction quality and false-alarm measurement.
7. **Controlled code evolution:** isolated patch generation, CI, security review, provenance, canary, and rollback.

Do not skip phases or claim later capabilities are implemented when only the architecture is documented.

## 11. Relationship to other DIWATA workstreams

This is an additional shared core capability, not a replacement or reprioritization of the existing roadmap. It should improve:
- Financial agent reliability without ever experimenting on live transactions or weakening financial safeguards.
- General-purpose agent planning, memory, and tool selection.
- FreeLLMAPI/provider selection and graceful failure handling.
- Mobile-to-PC and DIWATA OS resource scheduling and recovery.
- Cloud-gaming availability checks and session continuity without bypassing provider terms.
- Scheduler reliability, long-running task recovery, and cross-device continuity.

## 12. Research maintenance

Research is a design input, not an implementation guarantee. Before each major implementation stage, recheck primary literature, official platform/API documentation, security advisories, and the actual repository contracts. Record which claims are supported by experiments in this repository and which remain hypotheses.

## 13. Intrinsic host benefit

The host-benefit objective is a hard condition for adaptation, not an optional optimization metric. DIWATA must not improve her own performance by transferring disproportionate cost, risk, privacy loss, resource consumption, or loss of control to the user.

See [DIWATA-HOST-BENEFIT-ADAPTATION.md](./DIWATA-HOST-BENEFIT-ADAPTATION.md) for the formal net-benefit rule, canary eligibility, protected boundaries, and the deterministic evaluator introduced alongside the runtime planner.

## 14. Runtime implementation modules

The shared `maker-core` implementation now contains the deterministic runtime planner, confidence-gated forecasts, allowlisted telemetry collector, telemetry-to-planner orchestration, host-benefit evaluator, independent outcome verifier with host-clock freshness checks, bounded heuristic experiment controller, and bounded adaptation journal contract. `apps/host` now has an adapter that reuses the canonical machine-status contract for whole-device CPU and memory readings. These modules provide policy and orchestration seams only; Android/iOS sensor readers, process-tree RSS accounting, retaining and scheduling the trend estimator through a host lifecycle, durable journal storage, Android/iOS lifecycle integration, process-tree RSS accounting, durable journal storage, runtime actuators, and release automation remain integration work. The trend estimator's R-squared fit score is not a calibrated probability and its output remains advisory.

See [DIWATA-HOST-BENEFIT-ADAPTATION.md](./DIWATA-HOST-BENEFIT-ADAPTATION.md) for implementation boundaries, privacy constraints, and the staged delivery plan.
