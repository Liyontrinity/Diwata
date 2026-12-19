# DIWATA: Embodied Perception and Epistemic Reasoning

Status: additive architecture and first pure reasoning primitive. This proposal does not claim that camera, microphone, sensor, or physical-actuator access is already wired into the mobile app.

## Product intent

DIWATA remains one application, one identity, one central orchestrator, one permission authority, and one memory system. Embodied perception is a capability of that existing runtime, not a second assistant or a continuously running companion service.

The system should be able to perceive and respond to the physical environment through device capabilities and explicitly connected peripherals: camera, microphone, supported device sensors, accessibility/UI automation, and approved external devices. It should fuse observations with conversation and task context, retain only useful authorized memories, and explain the basis and uncertainty of its interpretations.

## Perception lifecycle

1. **Acquire**: camera frames, microphone audio, and supported sensor readings are requested only through OS-granted permissions and the existing mobile lifecycle.
2. **Interpret**: vision/audio models produce structured observations (objects, text, speech, speakers, environmental events). Raw media is not automatically promoted to durable memory.
3. **Contextualize**: combine observations with the active task, recent conversation, time, user-provided context, and relevant existing memory.
4. **Reason**: evaluate claims with the three-valued epistemic contract below; distinguish direct observation, inference, prediction, and speculation.
5. **Act**: explain or propose an action; physical-world actions, messages, purchases, trading, unlocking, and other consequential operations require the existing permission and confirmation policy.
6. **Learn**: use corrections and outcome feedback to update scoped memories, source reliability, and model evaluations. Never rewrite safety policy or expand permissions from self-generated feedback.

## Continuous does not mean covert or unrestricted

- Continuous sensing is an opt-in operating mode with clear per-sensor controls, visible active indicators, and an immediate pause/stop control.
- Respect Android foreground-service and background-execution restrictions; do not promise always-on capture when the OS or device disallows it.
- Default to on-device preprocessing where practical, short-lived buffers, event-triggered sampling, adaptive frame/audio rates, and no raw-media retention unless the user explicitly chooses it.
- Never record or upload bystanders' audio/video without lawful basis and appropriate notice/consent. Offer camera/microphone disablement independently.
- Reuse the existing mobile audio/camera modules, permission layer, process/power monitors, scheduler, and memory store. Do not add a second sensor daemon, memory database, or orchestration loop.
- Resource adaptation must reuse the existing runtime planner: reduce sampling, pause nonessential perception, or unload models under memory, thermal, battery, or network pressure.

## Human emotion and social-context interpretation

DIWATA may estimate observable cues and possible interpretations: facial expression, vocal prosody, speech content, conversational turn-taking, body posture, and situational context. It must not claim direct access to a person's private feelings, intentions, personality, honesty, diagnosis, or consent.

Every affective/social interpretation must:
- be phrased as a hypothesis (for example, "may be frustrated") rather than a fact;
- include uncertainty and the observable cues that contributed;
- consider alternative explanations, cultural/contextual variation, disability, masking, and sensor quality;
- avoid sensitive-trait inference and high-impact decisions based on inferred emotion;
- ask the person when the distinction matters, and accept their correction as stronger evidence than a weak sensor inference.

## Three-valued epistemic contract

Every material claim is assigned exactly one top-level state:

- **YES** — evidence supports the claim strongly enough under the applicable domain threshold, and meaningful contradictory evidence is absent or weak.
- **NO** — evidence strongly supports the negation under the applicable domain threshold, and meaningful supporting evidence is absent or weak.
- **I DON'T KNOW** — evidence is missing, stale, ambiguous, low-quality, out of scope, materially conflicting, or below threshold.

"I DON'T KNOW" is a valid result, not a failure. It must trigger one of: ask a targeted question, acquire more authorized evidence, run a safe verification, or explicitly defer.

The initial pure TypeScript primitive in `apps/host/src/agent/epistemic-reasoning.ts` implements conservative YES/NO/I_DONT_KNOW classification from source-deduplicated evidence. Its support ratio is an evidence-balance score, **not a calibrated probability**. Production probability estimates require calibration against labelled, domain-specific outcomes and must expose calibration date, sample size, and error bounds. Correlated sources must not be treated as independent merely because they have different IDs.

## Uncertainty, causality, and belief revision

Each important assessment should carry:
- claim and scope;
- verdict;
- evidence references, provenance, timestamps, and quality;
- uncertainty/confidence with the metric clearly named;
- assumptions and alternative hypotheses;
- what evidence would change the verdict;
- model/provider and calibration version when applicable.

Causal statements must distinguish correlation from causation. A causal hypothesis records proposed cause, effect, mechanism, temporal ordering, confounders, supporting/contradicting evidence, and a testable prediction. Observational association alone cannot justify a causal verdict. Prefer controlled, ethical, reversible tests; do not experiment on people, accounts, money, devices, or external systems without explicit authorization.

New evidence can revise a prior belief. Preserve the previous assessment and reason for revision in the existing memory/audit system; do not silently overwrite a contradicted belief. Expire or downgrade stale observations, and keep source reliability domain-specific rather than globally trusting or distrusting a source.

## Feedback and continuous learning

- Distinguish user correction, independently verified outcome, model self-critique, and unverified third-party content.
- Record correction provenance and whether it was confirmed.
- Update only bounded, reversible preferences or source-quality estimates; require evaluation before changing production behavior.
- Use held-out tests and calibration metrics (Brier score, log loss, reliability diagrams, selective risk/coverage) before claiming probability calibration.
- Detect drift and regressions; roll back a learning update when validation degrades.
- Never learn secrets, credentials, or sensitive bystander data into general memory.

## Privacy, security, and autonomy boundaries

Sensor permission is separate from permission to act. A camera grant does not authorize recording; microphone access does not authorize sending audio to a cloud model; observing a screen does not authorize clicking or purchasing. External actions must pass the existing policy engine, scoped authorization, and confirmation gates. Financial/trading actions remain subject to the separate financial safeguards and user authorization. No self-modification may weaken consent, security, privacy, spending limits, or safety rules.

## Low-resource implementation plan

1. Keep the epistemic evaluator deterministic, dependency-free, and cheap; run it in the existing host runtime.
2. Route mobile sensor observations through existing camera/audio modules and permission/lifecycle owners.
3. Use event-triggered sampling and compressed embeddings/structured metadata; release frame/audio buffers promptly.
4. Load vision/audio models on demand through the existing provider registry; unload them when idle or under pressure.
5. Reuse the existing memory, scheduler, telemetry, and adaptive-runtime planner.
6. Add device tests for permission revocation, backgrounding, thermal/battery pressure, offline operation, sensor failure, and ARMv7 memory ceilings before enabling continuous mode by default.

## Acceptance criteria

- Unknown is returned for no evidence, weak evidence, stale evidence, and meaningful conflicts.
- Duplicate evidence from one source cannot inflate confidence.
- Emotion/social outputs remain probabilistic hypotheses and expose observable cues and alternatives.
- Causal hypotheses are never presented as established facts without an appropriate design and evidence.
- Sensor access is opt-in, visible, pausable, revocable, and lifecycle-compliant.
- No media is retained or transmitted beyond the user's configured policy.
- All physical and consequential actions use existing authorization gates.
- The feature reuses existing runtime/memory/permission/monitoring infrastructure and introduces no second app or always-on daemon.
- Mobile tests demonstrate acceptable battery, thermal, and memory behavior on the Redmi A3 class device before release.
