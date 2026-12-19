# DIWATA Embodied Perception, Social Understanding, and Tri-State Reasoning

**Status:** Proposed core architecture; staged implementation required.  
**Scope:** One DIWATA runtime, one policy/permission layer, one canonical session and memory model.  
**Hardware priority:** Android 14, Redmi A3, 32-bit ARM userspace, 4 GB RAM; preserve ARM64 and desktop targets.  
**Relationship:** Additive to the unified roadmap and existing self-adaptive core.

## 1. Intent

DIWATA should perceive and interact with the user's physical environment when explicitly enabled; interpret multimodal evidence; understand social context and likely emotional cues without pretending to read minds; and reason honestly about what is known, contradicted, or unknown.

This is an integrated layer across the existing mobile app, shared runtime, provider registry, memory, scheduler, MCP/tool execution, and host interfaces. It is not a second agent, a separate personality, a parallel memory system, or a claim of sentience.

## 2. Repository research and integration decisions

Prefer small reusable interfaces and adapters over importing complete competing applications. The following projects are research references and optional adapter candidates. Their current licenses, versions, dependencies, security posture, model sizes, and mobile ABI support must be checked before vendoring or adding dependencies.

### Coding-agent and execution harnesses

- **OpenCode** — https://github.com/anomalyco/opencode  
  Reference for provider-agnostic coding-agent workflows, repository exploration, terminal tools, and permission boundaries. Reuse concepts and protocols; do not assume its native binary supports Android ARMv7.
- **Goose / oi-kit** — https://github.com/aaif-goose/goose  
  Strong reusable-runtime candidate. oi-kit exposes a composable agent state machine, tools, providers, context management, saved state, and Rust/Python/Kotlin integration paths. Evaluate its Kotlin/Rust pieces for a small Android-side adapter, not a second runtime.
- **OpenHands** — https://github.com/OpenHands/OpenHands and https://github.com/OpenHands/software-agent-sdk  
  Reference for remote/ephemeral coding workspaces, software-agent SDKs, task management, and ACP-compatible agent backends. Prefer remote or existing host execution for resource-heavy jobs.
- **Cline** — https://github.com/cline/cline  
  Reference/optional adapter for a reusable TypeScript agent SDK, checkpoints, MCP, subagents, and plan/act execution. Its current CLI binary matrix lists ARM64 and x64, not ARMv7; do not promise native installation on the Redmi A3.
- **Aider** — https://github.com/Aider-AI/aider  
  Reference for Git-aware editing, repository maps, diff review, and checkpointed changes. Evaluate current maintenance and Python dependency footprint before adoption.

**Integration rule:** packages/maker-core remains the canonical agent runtime. packages/model-providers remains the provider catalog/router. Existing ACP adapters and session handoff remain the interoperability boundary. Do not add multiple independent orchestration loops, duplicate memory stores, duplicate provider registries, or agent-owned permission systems. Every harness must pass through DIWATA's existing policy, approval, audit, cancellation, and workspace-isolation controls.

### Physical-world perception

- **LiveKit Agents** — https://github.com/livekit/agents and Android SDK https://github.com/livekit/client-sdk-android  
  Evaluate for real-time audio/video transport and voice-agent interfaces. It is infrastructure, not an automatic free model provider; cloud deployment and inference may cost money.
- **MediaPipe** — https://github.com/google-ai-edge/mediapipe  
  Evaluate Android-capable on-device face/hand/body landmarks and gesture tasks. Treat landmarks and gesture labels as observations, not definitive emotion or intent labels.
- **WhisperLiveKit** — https://github.com/QuentinFuxa/WhisperLiveKit  
  Evaluate for streaming speech-to-text, diarization, and translation. Its full server/Python/PyTorch stack is not suitable for always-on execution on a 4 GB ARMv7 phone; prefer optional remote processing or a separately tested small on-device model.
- **LiveKit vision demo** — https://github.com/livekit-examples/vision-demo  
  Useful reference for sampling camera frames rather than continuously uploading full-rate video. Its example depends on hosted multimodal inference; it is not a no-key/offline drop-in.

### Probabilistic and causal reasoning

- **pgmpy** — https://github.com/pgmpy/pgmpy  
  Reference for Bayesian networks, probabilistic inference, causal graphical models, and uncertainty-aware analysis.
- **DoWhy** — https://github.com/py-why/dowhy  
  Reference for causal assumptions, effect estimation, interventions, counterfactuals, and refutation tests.

These Python scientific stacks should not be bundled into the Android foreground core. Define provider-neutral TypeScript contracts in the shared core; run optional heavier calculations in a separate worker/service or remote workspace only when justified.

## 3. One multimodal perception pipeline

Implement a modular pipeline with explicit sensor lifecycle and user-visible state:

1. **Permission and intent:** camera, microphone, screen, location, nearby-device, and actuator permissions are separate, purpose-limited grants. Ask at point of use. Provide visible active indicators, immediate pause/stop, and a record of enabled sources.
2. **Capture:** use Android CameraX/native camera APIs and supported audio capture. Prefer event-triggered or low-rate sampling, voice activity detection, and bounded buffers. Do not continuously retain raw video/audio by default.
3. **Preprocess locally:** resize/crop frames, sample keyframes, apply VAD, remove silence, normalize audio, and run lightweight landmark/gesture detectors where practical.
4. **Interpret:** combine transcripts, scene/object descriptions, gesture/pose cues, temporal changes, and explicit user context. Every observation carries source, timestamp, modality, quality, and expiry.
5. **Reason:** pass structured observations to the one DIWATA reasoning engine. Preserve source provenance and distinguish direct observations from model interpretations and hypotheses.
6. **Respond or act:** use voice, text, visual overlays, and authorized device actions. Consequential actions retain existing confirmation gates.
7. **Expire and delete:** discard transient raw sensor data promptly unless the user explicitly saves a specific recording or artifact. Memory stores concise, user-approved useful facts, not a permanent raw sensor stream.

"Continuous" means an opt-in foreground session with ongoing perception while Android permits it. It does not mean hidden capture, microphone/camera operation after force-stop, bypassing Android privacy indicators, or guaranteed execution through Doze/reboots. Background work must follow Android foreground-service and privacy rules. On the Redmi A3, always-on high-resolution vision and large speech models are not realistic within the 300–500 MB idle target. Default behavior is sensor-off, event-driven, low-duty-cycle, and resource-aware. Heavier perception is an explicitly started mode or authorized remote processing.

## 4. Social context and emotional-cue understanding

DIWATA may infer *possible observable cues* from speech prosody, word choice, conversational timing, facial action/landmark patterns, posture, gestures, and immediate context. It must not claim direct access to a person's private emotional state, intent, honesty, personality, mental health, or consent.

- Separate **observation** ("voice volume increased") from **interpretation** ("could indicate frustration") and **actionable conclusion** ("ask whether they want to pause").
- Consider plausible alternatives: stress, fatigue, disability, culture, language, environment, acting, sarcasm, poor lighting, camera angle, or model error.
- Do not infer sensitive traits or diagnose. Do not identify or profile bystanders. Do not use emotion estimates for consequential eligibility, employment, credit, policing, medical, or financial decisions.
- When the signal matters, ask gently: "I may be misreading this—are you frustrated, or is something else going on?"
- Allow corrections. Store them only when useful and authorized; one correction is not a universal rule.
- Calibrate by context and language; do not present universal facial-expression-to-emotion mappings as scientific certainty.

The goal is better social responsiveness and context awareness, not a claim that emotion recognition can reliably determine what another person feels.

## 5. Three-valued epistemic logic: YES / NO / I DON'T KNOW

Every material factual claim, prediction, tool precondition, and decision-relevant inference should support three explicit outcomes:

- **YES:** evidence meets the defined acceptance threshold and no unresolved contradiction defeats the claim.
- **NO:** reliable evidence contradicts the claim or a required condition is demonstrably false.
- **I DON'T KNOW:** evidence is absent, insufficient, stale, ambiguous, low-quality, or materially conflicting.

Unknown is not false. Lack of evidence is not evidence of absence. Conflicting evidence normally yields UNKNOWN until resolved or explicitly scoped.

Represent a judgement as a structured record:
- proposition and scope;
- state: YES | NO | UNKNOWN;
- evidence references and source reliability;
- observation time and freshness/expiry;
- supporting and contradicting evidence;
- calibrated probability or interval, if meaningful;
- assumptions and dependencies;
- reason for the decision and what evidence would change it;
- reviewer/verification status.

Use three-valued logic for truth status and probability for graded uncertainty. They are complementary, not interchangeable. A probability such as 0.62 does not automatically mean YES; thresholds must be task-specific, calibrated, and explicit. If evidence is too weak to estimate a defensible probability, report UNKNOWN rather than inventing a number.

### Decision procedure

1. Identify the exact proposition and what would count as evidence.
2. Retrieve current, relevant, independent evidence with provenance.
3. Check contradictions, source dependence, freshness, measurement error, and missing context.
4. Estimate confidence only with a method validated for the task; distinguish model confidence from empirical calibration.
5. Return YES, NO, or UNKNOWN using explicit thresholds and safety margins.
6. Explain why, state what remains unknown, and identify the next useful observation or test.
7. Reopen the judgement when new evidence arrives, assumptions change, or evidence expires.

For safety-critical or high-impact decisions, thresholds and verification requirements must be stricter; uncertainty causes a pause or human review, not an optimistic guess.

## 6. Probability, calibration, and uncertainty

- Track calibration with Brier score, log loss, reliability diagrams, and task-specific coverage/error rates where sufficient labeled data exists.
- Separate aleatoric uncertainty (irreducible ambiguity/noise) from epistemic uncertainty (missing knowledge/model limitations) when the method supports it.
- Use confidence intervals or credible intervals only when assumptions are appropriate.
- Record sample size, class imbalance, domain shift, missingness, and source quality.
- Do not display fabricated precision. Prefer qualitative confidence bands when numeric estimates are unsupported.
- Evaluate perception models on representative, consented datasets and report subgroup/context limitations; do not self-train from covert recordings.

## 7. Cause-and-effect reasoning

For causal claims, DIWATA must distinguish correlation, temporal order, mechanism, and causation.

- Represent causal assumptions explicitly as a directed graph or structural model.
- Identify confounders, selection bias, reverse causality, measurement errors, and missing variables.
- Separate observational estimates from intervention effects and counterfactual claims.
- State when identification assumptions are unsupported; return UNKNOWN rather than inventing a cause.
- Use falsification/refutation checks and sensitivity analysis when available.
- Never use causal speculation as proof for a financial, medical, legal, or safety action.

pgmpy/DoWhy are optional research/calculation adapters; the core contract remains language/runtime neutral and small.

## 8. Memory, feedback, and continuous learning

Use the existing canonical DIWATA memory/session architecture. Do not create a parallel vector store or separate emotional-profile database.

Keep memory classes distinct:
- user-authored instructions and preferences;
- verified facts with source and timestamp;
- transient observations with short expiry;
- hypotheses and interpretations, explicitly marked uncertain;
- decisions and their evidence;
- feedback/corrections;
- learned operational heuristics with test evidence and rollback metadata.

Learning loop:
1. Capture an explicit correction, verified task outcome, deterministic test, or other permitted feedback.
2. Attribute feedback to the exact claim/task/model/version and context.
3. Check whether feedback is independent and reliable.
4. Update confidence or propose a bounded heuristic; never silently rewrite identity, policy, user intent, or permission grants.
5. Evaluate changes on held-out or independently verified cases.
6. Promote only if measurable outcomes improve without breaching safety, privacy, latency, or resource guardrails.
7. Keep provenance, versioning, expiry, and rollback.

Model self-critique is not independent evidence. Arena consumer-web outputs must never be automated. Arena outputs must not be used to train, calibrate, benchmark, validate, or otherwise improve DIWATA's AI technology under the existing Arena usage-policy gate documented in the provider architecture. Use permitted independent feedback sources instead.

## 9. Safety, privacy, and physical interaction

- Camera/microphone/screen capture is off by default and opt-in per session and purpose.
- Provide clear recording/streaming indicators and a one-action kill switch.
- No covert recording, bystander identification, emotion-based manipulation, or hidden background monitoring.
- Local processing is preferred; remote processing requires an explicit data-routing notice and provider authorization.
- Encrypt stored artifacts; minimize retention; support deletion and export; never store credentials, OTPs, private keys, or raw biometric templates in conversational memory.
- Physical actuation (locks, vehicles, appliances, robotics, payments, messages, account changes) is separate from perception. Require device-specific authorization, safe-state checks, confirmation for consequential actions, rate limits, and an emergency stop.
- Fail closed on missing permissions, unknown device state, stale sensor data, uncertain identity, or conflicting commands.
- A model-generated plan cannot bypass host-level permission checks.

## 10. Low-resource and compatibility strategy

- Idle core has no active camera/microphone capture, resident large model, or polling loop.
- Prefer event-driven Android components, native hardware acceleration where supported, quantized models, bounded ring buffers, and explicit lifecycle cleanup.
- Keep large models and Python stacks optional and out of the base APK/runtime.
- Use remote inference only through configured providers and transparent cost/privacy gates.
- Maintain a tested matrix for armeabi-v7a, arm64-v8a, x86_64, Android API levels, desktop OSes, and optional accelerators. Open-source code does not imply its prebuilt binary or ML model supports ARMv7.
- Measure idle/foreground/background RAM, CPU, battery, thermal behavior, startup time, camera latency, speech latency, and storage before claiming the 300–500 MB target.

## 11. Implementation phases and acceptance criteria

**Phase A — contracts and documentation**
- Add typed observation, provenance, uncertainty, tri-state judgement, causal-claim, feedback, and permission contracts to existing shared/core architecture.
- Add unit tests for YES/NO/UNKNOWN, contradictions, stale evidence, source independence, and confidence-threshold boundaries.
- No new heavy dependency.

**Phase B — text-only epistemic reasoning**
- Add an evidence ledger and explicit unknown handling to the canonical agent loop.
- Expose concise "why I believe this / what could change my mind" explanations.
- Test that unsupported conclusions remain UNKNOWN and model self-critique alone cannot upgrade a claim.

**Phase C — perception proof of concept**
- Add opt-in foreground camera/microphone session in the existing Android app using platform-native capture.
- Start with sampled frames, VAD, and small landmark/gesture tasks; no always-on recording.
- Add user-visible indicators, pause/stop, expiry, local-first processing, and permission tests.

**Phase D — social context**
- Add multimodal cue aggregation and clarification prompts.
- Evaluate on consented, representative examples; report uncertainty and limitations.
- Prohibit sensitive trait inference and consequential emotion-based decisions.

**Phase E — causal/probabilistic tools**
- Add optional pgmpy/DoWhy service adapters only if benchmarked resource and deployment tests justify them.
- Verify causal assumptions and calibration with external/held-out evidence.

**Phase F — coding harness interoperability**
- Extend existing ACP path for compatible agents; assess oi-kit as a reusable runtime component and OpenCode/Cline/OpenHands/Aider as optional harnesses.
- Keep all execution in the existing isolated workspace and permission/audit path.
- Verify mobile ARMv7 feasibility before adding any native binary or dependency.

**Release gates**
- Unit, integration, type, lint, Android build, dependency/license checks pass.
- No secrets or raw sensor data in logs, crash reports, or memory exports.
- No background capture without visible, platform-compliant user consent.
- Tri-state and uncertainty tests pass, including contradictory/stale evidence.
- Idle and active resource measurements meet device-specific budgets or the feature remains disabled on unsupported hardware.
- No unreviewed agent can merge, deploy, spend, trade, or operate a physical actuator.

## 12. Sources and verification references

- OpenCode: https://github.com/anomalyco/opencode
- Goose / oi-kit: https://github.com/aaif-goose/goose
- OpenHands: https://github.com/OpenHands/OpenHands
- OpenHands SDK: https://github.com/OpenHands/software-agent-sdk
- Cline: https://github.com/cline/cline
- Aider: https://github.com/Aider-AI/aider
- LiveKit Agents: https://github.com/livekit/agents
- LiveKit Android SDK: https://github.com/livekit/client-sdk-android
- MediaPipe: https://github.com/google-ai-edge/mediapipe
- WhisperLiveKit: https://github.com/QuentinFuxa/WhisperLiveKit
- pgmpy: https://github.com/pgmpy/pgmpy
- DoWhy: https://github.com/py-why/dowhy

Repository references are candidates, not a claim that they have been vendored, installed, tested on the Redmi A3, or integrated into production. Each must pass license, dependency, security, platform, and resource review before adoption.
