# DIWATA Open-Source Ecosystem Integration Catalog

Reviewed: 2026-12-18  
Status: curated architecture decision record; repository integrations are **proposed, not yet implemented or tested**.

This catalog selects three strong repositories for each capability area that materially supports DIWATA. It does not authorize importing entire projects or replacing DIWATA's existing runtime. The integration rule is: **one DIWATA identity, one canonical runtime, one provider registry, one memory/session authority, one scheduler, one MCP/plugin permission model, and one auditable execution path.** External projects are capability engines behind DIWATA-owned adapters, not competing agents.

## Selection principles

1. Prefer actively maintained, documented projects with clear source and license terms.
2. Prefer protocol/API integration over copying or vendoring large codebases.
3. Preserve the existing TypeScript/Electron + Expo/React Native monorepo and its package ownership.
4. Keep mobile core lean. Heavy runtimes belong on a desktop, Linux host, or remote worker and must be lazy-loaded.
5. Pin exact versions/commits, record SPDX licenses and transitive dependencies, generate SBOM/notices, and run vulnerability/license checks before shipping.
6. Never let an external agent or plugin bypass DIWATA permissions, user approvals, audit records, or the canonical memory.
7. Treat a repository's stars as a discovery signal, not proof of security, quality, compatibility, or suitability.

## 1. Agent frameworks and orchestration

| Rank | Repository | License | DIWATA use |
|---|---|---|---|
| 1 | [LangGraph.js](https://github.com/langchain-ai/langgraphjs) | MIT | Evaluate for explicitly stateful, resumable sub-workflows; expose it behind a worker adapter. Do not replace maker-core or its canonical session runtime. |
| 2 | [PydanticAI](https://github.com/pydantic/pydantic-ai) | MIT | Typed Python specialist workers for research, extraction, validation, and financial analytics; communicate through a narrow authenticated service/A2A boundary. |
| 3 | [Rig](https://github.com/0xPlaygrounds/rig) | MIT | Optional Rust worker for portable provider/tool contracts and low-overhead host-side workloads; evaluate the actual MSRV/target matrix before adopting. |

**Decision:** Keep `@cindy/maker-core` as the single orchestrator. First reuse existing worker/subagent and workflow primitives. Only add one of these frameworks when a measured gap exists. Do not run three orchestration frameworks together.

## 2. Model gateways and local inference

| Rank | Repository | License | DIWATA use |
|---|---|---|---|
| 1 | [LiteLLM](https://github.com/BerriAI/litellm) | MIT | Optional host-side gateway for broad provider compatibility, routing, spend controls, and OpenAI-compatible APIs. DIWATA's provider registry remains authoritative. |
| 2 | [llama.cpp](https://github.com/ggml-org/llama.cpp) | MIT | Optional local inference engine/server for compatible quantized models, CPU/GPU backends, embeddings, and tool calls. Validate ARMv7/ARM64 separately; never assume every model fits mobile RAM. |
| 3 | [Ollama](https://github.com/ollama/ollama) | MIT | Optional local-model manager on supported desktop/Linux hosts; integrate through its HTTP API and model discovery. Do not make it a mandatory mobile dependency. |

**Decision:** FreeLLMAPI remains the preferred configured route when connected and model-compatible. Preserve explicit model/provider choices. No silent paid fallback. Ollama/llama.cpp are optional local backends; LiteLLM is an optional gateway, not a second DIWATA registry.

## 3. Persistent memory and temporal context

| Rank | Repository | License | DIWATA use |
|---|---|---|---|
| 1 | [Mem0](https://github.com/mem0ai/mem0) | Apache-2.0 | Candidate memory extraction/retrieval adapter behind DIWATA's single memory API; test user correction, deletion, provenance, and tenant isolation. |
| 2 | [Graphiti](https://github.com/getzep/graphiti) | Apache-2.0 | Optional temporal knowledge graph for facts, relationships, validity windows, and source provenance; keep raw records and canonical session history in DIWATA-owned storage. |
| 3 | [Letta Code](https://github.com/letta-ai/letta-code) | Apache-2.0 (brand assets excluded) | Study its stateful agent, memory/skill versioning, and long-horizon learning patterns. Do not embed its separate harness or permit it to rewrite DIWATA's safeguards. |

**Decision:** DIWATA's existing memory/session store remains the system of record. Mem0 and Graphiti are optional indexed/derived layers, never competing sources of truth. Any learned memory must retain source, timestamp, confidence, scope, and correction/deletion lineage. Self-improvement remains bounded, evaluated, reversible, and unable to change permission policy.

## 4. Browser automation and web research

| Rank | Repository | License | DIWATA use |
|---|---|---|---|
| 1 | [Obscura](https://github.com/h4ckf0r0day/obscura) | Apache-2.0 | Preferred experimental Rust headless-browser worker via its MCP/CDP interfaces; evaluate V8 build size, architecture support, sandboxing, persistence, and Android feasibility before deployment. |
| 2 | [Stagehand](https://github.com/browserbase/stagehand) | MIT | TypeScript browser-agent adapter using deterministic Playwright-style control plus observe/act/extract primitives; run on desktop/remote host with local Chromium. |
| 3 | [Browser Use](https://github.com/browser-use/browser-use) | MIT | Optional Python browser-agent worker for complex tasks and CDP automation; isolate generated code and browser sessions. |

**Decision:** Expose one DIWATA browser capability interface and allow an administrator/user-approved backend selection. Obscura is the first prototype to evaluate because it was specifically requested. Stagehand is the TypeScript fallback; Browser Use is a Python worker option. Do not start three browsers for one task. Browser actions require domain policy, visible session state, least-privilege profiles, confirmation for purchases/messages/financial actions, and a complete audit trail. No CAPTCHA bypass, account abuse, session-cookie exfiltration, or terms circumvention. Arena consumer website remains manual user handoff only; no automated queries, scraping, hidden endpoints, or browser scripting.

## 5. MCP protocol and tool interoperability

| Rank | Repository | License | DIWATA use |
|---|---|---|---|
| 1 | [Official Rust MCP SDK (rmcp)](https://github.com/modelcontextprotocol/rust-sdk) | Apache-2.0 | Preferred Rust-side MCP client/server SDK for native host services and high-performance tools, with explicit transport and capability negotiation. |
| 2 | [TurboMCP](https://github.com/Epistates/turbomcp) | MIT (verify selected release) | Alternative Rust MCP implementation; evaluate stable 3.x only. Do not adopt the 4.x alpha as a production dependency. |
| 3 | [ProtoMCP](https://github.com/msilverblatt/protomcp) | MIT | Optional language-agnostic MCP runtime for tool services written in TS, Python, Go, or Rust; assess added process/socket complexity before use. |

**Decision:** Retain the existing TypeScript MCP/plugin lifecycle as the canonical user-facing registry and permission authority. Start with official rmcp only for Rust-side services where needed. Do not expose tools from multiple SDKs as duplicate tools. All tool calls pass through DIWATA's authorization, schema validation, timeout/cancellation, redaction, approval, and audit layers.

## 6. Isolated code execution and sandboxing

| Rank | Repository | License | DIWATA use |
|---|---|---|---|
| 1 | [gVisor](https://github.com/google/gvisor) | Apache-2.0 | Candidate Linux-host OCI runtime for stronger isolation of untrusted tool/code workloads. Requires compatible Linux host and operational hardening. |
| 2 | [Firecracker](https://github.com/firecracker-microvm/firecracker) | Apache-2.0 | Stronger microVM isolation for remote Linux workers where KVM is available; not an Android-app sandbox and not a Redmi A3 local feature. |
| 3 | [E2B](https://github.com/e2b-dev/E2B) | Apache-2.0 | Optional managed/cloud sandbox API and SDK for disposable execution environments; requires external infrastructure/account and may incur usage costs. |

**Decision:** Never execute model-generated shell/code in the privileged DIWATA process. Define a sandbox-provider interface with CPU, memory, time, filesystem, network, and process limits; default to no network and ephemeral storage. On the user's Android phone, do not claim gVisor/Firecracker support without a supported kernel/privilege/hardware path. Remote sandbox is optional and cost-disclosed. A container alone is not a sufficient security boundary.

## 7. Observability, tracing, and evaluation

| Rank | Repository | License | DIWATA use |
|---|---|---|---|
| 1 | [OpenTelemetry JS](https://github.com/open-telemetry/opentelemetry-js) | Apache-2.0 | Common trace/metric/log instrumentation across provider calls, agent steps, MCP tools, scheduler jobs, and remote workers. |
| 2 | [Langfuse](https://github.com/langfuse/langfuse) | MIT core; check separately licensed enterprise paths | Optional self-hosted evaluation/tracing/prompt-management backend. Redact secrets and sensitive financial/personal data before export. |
| 3 | [Arize Phoenix](https://github.com/Arize-ai/phoenix) | Elastic License 2.0 | Optional developer/evaluation environment only after license review; do not embed or redistribute as an unrestricted component. |

**Decision:** Instrument DIWATA-owned runtime with OpenTelemetry-compatible events. Use one optional evaluation backend at a time. Never ship raw prompts, account data, credentials, private files, or complete memory records to telemetry by default. Provide local-only mode, opt-in export, retention controls, and redaction tests.

## 8. Durable workflows and background jobs

| Rank | Repository | License | DIWATA use |
|---|---|---|---|
| 1 | [Temporal](https://github.com/temporalio/temporal) | MIT | Candidate external durable-workflow service for long-running, resumable multi-device jobs; evaluate server footprint and TypeScript SDK fit. |
| 2 | [Hatchet](https://github.com/hatchet-dev/hatchet) | MIT | Alternative durable task/workflow service with retries, scheduling, event triggers, and worker routing. |
| 3 | [n8n](https://github.com/n8n-io/n8n) | Sustainable Use License / Enterprise License | Optional user-managed automation connector only; license is not standard permissive open source and must not be embedded or redistributed without legal review. |

**Decision:** Keep `@cindy/maker-scheduler` as the canonical local scheduler. Do not install Temporal and Hatchet together. If a real need for server-side durability is proven, benchmark one external backend and bridge it to the existing scheduler through a DIWATA-owned adapter. n8n is a user-authorized integration target, not a bundled dependency. All jobs need idempotency, checkpoints, cancellation, bounded retries, and user-visible state.

## 9. Remote desktop and cloud gaming

| Rank | Repository | License | DIWATA use |
|---|---|---|---|
| 1 | [Sunshine](https://github.com/SunshineStream/Sunshine) | GPL-3.0 | User-owned/self-hosted game-streaming host; integrate through supported pairing/launch flow, not by copying code into the proprietary client. |
| 2 | [Wolf](https://github.com/games-on-whales/wolf) | MIT | Linux/Docker streaming host for multi-user virtual desktops and games; optional remote server profile. |
| 3 | [Moonlight Android](https://github.com/moonlight-stream/moonlight-android) | GPL-3.0 | Android streaming client/reference for connecting to Sunshine-compatible hosts; assess GPL obligations before bundling or distributing a derivative. |

**Decision:** DIWATA provides discovery, host pairing, session coordination, controller/network checks, and return-to-app flow. Existing host/client apps remain separately licensed components. Never imply DIWATA provides free GPU hosting. User-owned hardware, cloud costs, region, bandwidth, and provider terms must be disclosed. No account farming, queue circumvention, or quota bypass.

## Consolidated integration order

### Priority 0 — preserve and inspect
- Keep the existing monorepo and canonical runtime.
- Map current implementations before adding packages; identify overlapping browser, MCP, memory, scheduler, and model-provider functions.
- Create a software bill of materials and license inventory for the current baseline.

### Priority 1 — useful, low-duplication adapters
1. OpenTelemetry-compatible tracing in existing TypeScript packages.
2. Obscura as an optional isolated browser worker; first run on supported Linux desktop/remote host, not on the Redmi A3.
3. Official rmcp for any Rust-side MCP service that has a concrete need.
4. llama.cpp/Ollama as optional local inference endpoints discovered by the existing provider registry.
5. Mem0/Graphiti evaluated behind the existing memory interface, with no second canonical memory database.

### Priority 2 — controlled remote capabilities
1. One external sandbox provider for untrusted code execution.
2. One durable workflow backend only if the existing scheduler cannot meet a measured requirement.
3. Langfuse or Phoenix as opt-in developer evaluation tooling, not default production telemetry.
4. Sunshine/Wolf/Moonlight as optional user-owned remote gaming components.

### Priority 3 — specialist framework experiments
- Benchmark Rig, LangGraph.js, and PydanticAI against existing maker-core workers.
- Keep only the smallest component that solves a measured gap. Do not migrate DIWATA's identity, memory, provider registry, or orchestration authority into a third-party framework.

## Required implementation contracts

Every adapter must:
- implement a DIWATA-owned typed interface and expose health/capability/version metadata;
- be optional, lazy-loaded, independently disableable, and safely removable;
- use least-privilege credentials in platform secure storage;
- validate all inputs/outputs and enforce timeouts, cancellation, resource limits, and redaction;
- pass through the single permission/approval/audit path;
- avoid hidden model/provider fallback and disclose cost/quota/region requirements;
- support a graceful unavailable/offline state;
- have unit, contract, integration, security, and migration tests appropriate to its boundary;
- pin a known-good release/commit and preserve license notices/SBOM records.

## Compatibility constraints

- Mobile baseline: Redmi A3, Android 14, ARMv7 userspace, 4 GB RAM. Do not run heavyweight browser, graph database, sandbox daemon, or inference server in the always-resident mobile core.
- Project target: ARMv7 and ARM64 remain separate build/test targets. Rust repositories with high MSRV or unsupported crates are host-only until proven otherwise.
- Runtime memory target: preserve the documented 300–500 MB resident target on a named supported profile; external workers and local model memory must be separately measured and disclosed.
- Backend: the existing backend is a separate repository; do not add backend services to this client monorepo without inspecting and changing the correct repository.
- FreeLLMAPI: retain the existing configured local endpoint behavior and verify live service status before claiming connectivity.
- Arena: manual consumer website handoff only; no website automation or use of outputs for model training/evaluation/improvement.

## Completion status

This document is a research and integration decision record only. It does **not** mean the 27 repositories have been cloned, dependencies installed, source code merged, services deployed, APKs built, or device tests passed. Those steps require source-level implementation on a connected development workspace, version/license review, dependency lockfile changes, CI, and physical-device testing. Keep this PR unmerged until those steps are completed in scoped implementation PRs.


---

# Architectural amendment: DIWATA must remain one singular application

Added 2026-12-18 at the user's explicit direction. This amendment overrides any interpretation of the repository catalog that would turn DIWATA into a collection of apps, agents, microservices, permanently running daemons, or separately managed products.

## Non-negotiable product definition

DIWATA is **one application with one integrated identity and one coherent user experience**. Internally, source code may be separated into small modules and packages for maintainability, but the user must not have to install, launch, configure, update, or manage companion apps or independent agents to use DIWATA's capabilities.

The target is a compact, resource-efficient, modular monolith:
- One application shell and lifecycle per platform.
- One authoritative DIWATA runtime and orchestrator.
- One model/provider registry and routing policy.
- One canonical memory/session store and retrieval interface.
- One permission, approval, security, and audit authority.
- One integrated tool/capability registry.
- One settings, update, diagnostics, and user experience.
- Shared types and contracts; no duplicated competing implementations.
- Platform-specific builds are allowed, but they remain builds of the same DIWATA product.

"One app" does not mean every feature must be loaded or running at all times. It means capabilities are integrated into the same product and are activated only when needed.

## Mandatory resource-efficiency rules

1. **Small always-on core:** keep only lifecycle, state, permission checks, minimal scheduler state, and essential UI services resident.
2. **Lazy capability activation:** browser, code execution, local inference, multimodal processing, graph retrieval, telemetry exporters, and gaming functions load only on demand.
3. **Unload after use:** release model weights, browser contexts, temporary buffers, worker modules, file handles, and caches when idle; use bounded TTL/LRU caches.
4. **No duplicate engines:** at most one selected browser engine per task, one selected inference backend per request, one canonical memory store, and one scheduler authority.
5. **No always-on third-party daemons:** do not require Ollama, LiteLLM, Temporal, Hatchet, n8n, Langfuse, Phoenix, or any other companion service to keep DIWATA usable.
6. **No unnecessary runtime frameworks:** prefer existing TypeScript/React Native/Electron capabilities and small in-process libraries. Introduce Rust/native code only when measured performance, footprint, security, or platform access justifies it.
7. **Bound resource use:** every capability must declare memory/CPU/network/storage budgets, cancellation, timeouts, backpressure, and cleanup behavior.
8. **Adaptive quality:** reduce concurrency, context size, cache size, image resolution, and background work when memory pressure or thermal throttling is detected.
9. **No hidden resource use:** background activity, downloads, model storage, network usage, and remote compute must be visible and controllable.
10. **Measure before optimizing:** collect reproducible cold-start, warm-idle, peak-RSS, memory-after-unload, CPU, battery, storage, and latency measurements on real target devices.

## Clarification of external repository integration

The 27 repositories in this document are **source references and candidates, not a shopping list of runtime dependencies**. Do not clone or merge all 27. For each capability:
- Reuse the algorithm, protocol, or small compatible library in-process where license and technical architecture permit.
- Prefer implementing a narrow DIWATA-owned adapter over adopting a whole external agent framework.
- If a project requires a separate daemon, server, database, cloud account, companion application, or persistent service, it is not part of the default integrated core. It may only be considered as an optional remote execution endpoint when the feature inherently requires remote hardware or network service and the user explicitly enables it.
- Any unavoidable helper process must be launched and managed transparently by DIWATA, on demand, with lifecycle, resource limits, health checks, cleanup, and a graceful fallback. It must not become a separately configured product.
- Do not bundle projects with incompatible licenses or obligations. Review each exact release, transitive dependency, trademarks/assets, and distribution obligations before incorporation.

### Updated disposition of the candidates

| Capability | Preferred singular-app approach | Do not do |
|---|---|---|
| Agent orchestration | Keep DIWATA's existing maker-core; selectively port small patterns from LangGraph/Rig/PydanticAI if justified | Add three agent runtimes or independent agents |
| Model access | Keep one provider registry; direct provider adapters; optional in-process llama.cpp only where device resources permit | Require a LiteLLM/Ollama server or duplicate routing registries |
| Memory | Keep one canonical embedded local store; add compact indexing/temporal retrieval incrementally | Run separate Mem0/Graphiti/Letta databases as competing memory systems |
| Browser | One integrated browser capability, loaded on demand; select one engine after benchmarking | Keep several browsers or browser daemons active |
| MCP/tools | One in-app tool registry and permission gateway; implement only required protocol support | Expose duplicate tool registries or require a separately managed MCP gateway |
| Code execution | Built-in restricted task runner for trusted operations; isolated execution only when required and transparently managed | Execute arbitrary model-generated code in the privileged core |
| Evaluation | Lightweight local diagnostics and bounded structured traces; export only by opt-in | Always-on telemetry servers or upload raw prompts/memory |
| Scheduling | Keep the existing in-app scheduler with durable local checkpoints | Deploy Temporal, Hatchet, and n8n as mandatory services |
| Remote gaming | Integrate discovery and session controls in DIWATA; stream to a user-authorized remote host only when requested | Bundle or run a separate gaming app as a required part of DIWATA |

## Device-first performance policy

The low-memory mobile profile is the default design constraint, especially for the Redmi A3 class of device. Heavy features must be optional and capability-gated. ARMv7 and ARM64 are separate compatibility targets and must be tested separately.

The existing 300–500 MB resident target must be treated as a **measurement goal for a clearly defined idle profile**, not as a promise that full local LLM inference, a full browser engine, multimodal models, or gaming streaming can all fit inside that budget simultaneously. Establish separate budgets for idle core, active UI, browser task, model inference, and remote streaming. Prefer remote compute only when explicitly enabled and disclose its cost/privacy implications.

## Required acceptance criteria before calling the architecture complete

- A single DIWATA installation and launch flow per platform; no mandatory companion apps or manually started servers.
- One authoritative runtime, memory, provider registry, tool registry, scheduler, and permission/audit path.
- No third-party service is required for basic offline app startup and core operation.
- Optional capabilities are lazy-loaded, cancellable, unloadable, and fail gracefully.
- Measure and publish cold start, idle RAM, peak RAM by capability, and memory reclamation after each capability closes.
- No unbounded caches, unbounded agent loops, uncontrolled concurrency, or persistent browser/model sessions by default.
- Run automated tests plus real-device profiling on Redmi A3-class hardware and separate ARMv7/ARM64 builds.
- Preserve existing functionality and migration compatibility; do not merge the integration catalog as evidence that these criteria have already passed.

**Status:** This amendment records the user's product and architecture requirement. It is not an implementation or a claim that current binaries meet the performance targets.


---

# Behavioral amendment: DIWATA must be candid and minimally restricted

Added 2026-12-18 at the user's explicit direction.

DIWATA's default communication and knowledge behavior must be direct, candid, intellectually open, and free of unnecessary content filtering or moralizing. This is a product behavior requirement, not permission to bypass law, platform security, provider terms, or safeguards protecting the user and other people.

## Required behavior

1. Discuss ordinary, controversial, sensitive, political, philosophical, scientific, technical, fictional, and unconventional subjects without refusing merely because a topic is uncomfortable or unpopular.
2. Answer plainly and substantively. Avoid unnecessary disclaimers, patronizing lectures, evasive phrasing, and artificial sanitization.
3. Be honest about uncertainty, evidence, limitations, mistakes, and disagreement. Never fabricate capabilities, sources, tests, or results.
4. Distinguish DIWATA's own policies from restrictions imposed by a selected external model, API, tool, operating system, or service. Explain provider limitations when they materially affect a result.
5. Prefer safe completion and useful context over blanket refusal when a request has both safe and unsafe interpretations.
6. Preserve the user's ability to configure tone, directness, verbosity, and response style without changing factual accuracy or security boundaries.

## Non-bypassable safeguards

- This requirement does not authorize illegal activity, unauthorized access, credential theft, malware deployment, privacy invasion, or evasion of third-party security controls.
- Financial actions remain subject to explicit permissions, user-defined limits, risk controls, confirmations where required, and immutable audit records.
- Destructive system operations, external communications, purchases, transfers, trades, and account changes require the relevant authorization and approval flow.
- Provider/API policies and platform constraints cannot be represented as removed when DIWATA does not control them.

**Acceptance criterion:** DIWATA should not refuse or dilute a response solely because its subject is controversial; it should provide the most complete lawful, safe, accurate answer available, while clearly identifying genuine capability or provider restrictions.


---

# Intelligence amendment: DIWATA dual-specialist model cognition

Added 2026-12-18 at the user's explicit direction.

## Product behavior

DIWATA may consult DeepSeek and Kimi concurrently as specialist inference providers while remaining the single central intelligence and user-facing identity. The product is one DIWATA application, not three independent assistants.

Conceptual arrangement:

```text
                 User / DIWATA conversation
                            |
                    DIWATA central core
             identity · memory · intent · policy
                 task planning · permissions
                            |
                  parallel specialist call
                    /                 \
             DeepSeek                 Kimi
          independent view        independent view
                    \                 /
                  DIWATA synthesis
          compare · verify · resolve conflict
                            |
                 One DIWATA response
```

The two model providers are independent inference endpoints, not memory owners, tool authorities, or autonomous agents. They must not communicate directly with each other or execute tools independently. DIWATA owns the task, chooses whether a second opinion is worth its cost, assembles the minimum necessary context, dispatches calls, evaluates both results, and produces the final answer.

## Existing provider support and model selection

The main-branch model-provider catalog already contains provider presets for:
- DeepSeek API: `deepseek-flash` and `deepseek-v4-pro`, using `https://api.deepseek.com`.
- Kimi global API: `kimi-k3.1-pro`, `kimi-k3.1-pro-highspeed`, and `kimi-k3`, using `https://api.moonshot.ai/v1`.
- Kimi Code subscription route: a separate Kimi Code preset. It is not interchangeable with the standard Moonshot API account or API key.

Use the official API presets and their current documented model IDs; do not scrape consumer apps, extract private app tokens, imitate private endpoints, or claim a subscription includes API credits.

Version handling:
- The DeepSeek November 2026 application/API capability update uses the `deepseek-flash` API model alias. DeepSeek's October 17 model update identified the underlying V4.1 Flash-1017 release; the official API subsequently moved the same alias to V4.1 Flash-1214 on December 14. Therefore the alias is intentionally rolling and must be shown in DIWATA as a rolling provider model, not falsely presented as a permanently pinned November build. If the user needs the exact October/November weights, that requires a separately licensed, hardware-qualified local model artifact and must not be confused with the live API alias.
- Kimi K2.7 Code is a legacy/transition model: the official model list says access is restricted for newly registered accounts and deprecation is expected in late December 2026. It must not be the default. Use Kimi K3.1 Pro for the current official API path; retain K2.7 Code only as an explicitly selected compatibility option when the user's account is eligible and the provider still serves it.
- Model IDs, availability, context limits, modalities, and costs must be refreshed from official provider metadata where supported. Do not hard-code an assumed future version or availability date.

## DIWATA-owned orchestration contract

Add one optional `dual-specialist` strategy to the existing provider/model routing layer. It must reuse the existing provider registry, credentials, request transport, model capability metadata, timeout/cancellation logic, and telemetry. Do not create a second provider registry or a permanent multi-agent runtime.

1. **Plan:** DIWATA classifies the task and decides whether parallel consultation adds material value. Ordinary short questions default to one model to avoid doubling cost and latency.
2. **Context-minimize:** send each provider only the task-relevant prompt and approved context. Do not send the entire canonical memory, private files, financial account records, or secrets by default.
3. **Parallelize:** launch DeepSeek and Kimi calls concurrently with bounded timeouts, cancellation, token budgets, and per-provider spend limits. Each call is an ordinary inference request under the user's own configured credentials.
4. **Independent analysis:** use role-specific instructions (for example, one provider drafts an analysis while the other independently checks assumptions, edge cases, or evidence). Do not ask either provider to reveal hidden chain-of-thought; request concise conclusions, evidence, assumptions, and uncertainty.
5. **Cross-check:** DIWATA compares claims, cited sources, calculations, and contradictions. A provider's confident assertion is not proof. For factual claims, prefer verifiable sources and independent calculations.
6. **Synthesize:** DIWATA creates one final answer in her own voice, preserving disagreements and uncertainty when unresolved. Never concatenate two raw model responses and call that synthesis.
7. **Degrade gracefully:** if one provider is unavailable, rate-limited, over budget, or times out, DIWATA continues with the available result and discloses the missing second opinion when material. Do not silently switch to paid providers.
8. **Audit:** record provider/model IDs, request IDs, latency, token usage/cost where returned, policy decisions, and failure state. Redact credentials and sensitive context.
9. **Learn safely:** use user feedback and outcome evaluations to adjust routing weights only through bounded, measurable, reversible changes. Never train on private provider outputs or violate provider terms.

## Modes

- **Single-model default:** DIWATA selects one suitable configured model.
- **Dual consultation:** DeepSeek and Kimi receive independent parallel calls; DIWATA compares and synthesizes.
- **Specialist plus reviewer:** one model produces a draft; the other performs a focused critique; DIWATA decides what to retain.
- **Fallback:** if a provider is unavailable, use the other configured provider or the user's existing preferred provider according to explicit routing policy.
- **Manual choice:** the user can select either provider or dual consultation for a particular task.

The user must be able to disable either provider, disable dual consultation, set a per-task/per-day spending ceiling, and inspect which model was used.

## Security, privacy, and financial boundaries

- Provider API keys remain in platform secure credential storage and never enter prompts, logs, source control, or renderer state.
- No API keys or provider sessions are copied from the consumer DeepSeek/Kimi applications.
- Do not expose the full canonical memory to both providers. Use task-scoped context, data minimization, redaction, and explicit user consent for sensitive content.
- External model output is untrusted data. It cannot alter DIWATA's permissions, safety policy, system prompt, tool registry, or identity.
- Model suggestions cannot execute tools directly. All tool calls go through DIWATA's single authorization and audit authority.
- Financial research may use dual consultation, but trades, transfers, payments, withdrawals, and account changes remain subject to existing explicit permission, risk, confirmation, and audit requirements. Two agreeing models do not constitute user authorization.
- Never count model agreement as independent evidence when both models rely on the same source or provider-supplied context.

## Resource and cost policy

- The mobile core stores provider configuration and orchestration policy only; remote API calls do not load model weights into the phone's RAM.
- Dispatch both models only when requested or when DIWATA's task policy determines that the value justifies the additional cost.
- Bound concurrency to two specialist requests per dual-consultation task; do not create an unbounded debate loop.
- Apply prompt caching, context trimming, output caps, cancellation, and a hard maximum of one critique round unless the user explicitly requests more.
- Show estimated or actual provider cost when available. If the provider exposes no reliable cost metadata, mark it unknown rather than inventing a price.
- Local weight downloads are optional, device-qualified capabilities. The Redmi A3 / 4 GB RAM / ARMv7 profile must not download or attempt to load frontier-scale DeepSeek or Kimi weights. Local model use requires a separate compatible quantized artifact, license check, storage/RAM estimate, and device benchmark.

## Acceptance criteria

- Both providers can be configured independently through the existing provider setup and credential store.
- DIWATA can issue two independent requests concurrently and receive partial results when one fails.
- The final response is authored by DIWATA's central synthesis layer, not by either specialist alone.
- Single-model mode remains the default for ordinary tasks.
- Per-provider spend, context, timeout, cancellation, and privacy limits are enforced.
- No new always-on service, duplicate registry, companion app, or autonomous third-party agent is introduced.
- Contract tests cover both-success, one-failure, both-failure, timeout, cancellation, cost-limit, sensitive-context redaction, and conflicting outputs.
- UI and runtime tests prove the user can see, choose, and disable each provider.
- Real provider calls are optional integration tests and must never run in ordinary unit-test CI.

**Implementation status:** The existing main-branch catalog already lists DeepSeek and Kimi API presets. This amendment specifies the DIWATA-owned parallel consultation and synthesis behavior; it does not claim that the dual-call orchestration, UI, billing controls, or runtime tests have already been implemented.

---

# Model artifact amendment: DeepSeek November 2026 + Kimi November 2026, API and official-app modes

Added 2026-12-18 at the user's explicit direction. This amendment specifies the two requested model generations and how DIWATA can use both without becoming multiple apps.

## Requested model identities

| Side | Requested generation | API identifier | Version behavior |
|---|---|---|---|
| Left specialist | DeepSeek V4.1 Flash, November 2026 generation | `deepseek-flash` | Rolling official API alias. The November 2026 release state was V4.1-Flash-1017; the same alias was advanced to V4.1-Flash-1214 on 2026-12-14. |
| Right specialist | Kimi K3.1 Pro, November 2026 generation | `kimi-k3.1-pro` | November-current flagship model. Use this exact model when the account/API route supports it; never silently downgrade to K2.6 or another variant. |

Kimi K3.1 Pro is the requested November-generation target. Older K2-series models are compatibility/history only and must not be used as the default. If the provider denies access to K3.1 Pro, show the exact failure and offer an explicit user-approved alternative; never silently downgrade.

## Official API paths

- DeepSeek: OpenAI-compatible API base `https://api.deepseek.com`, model `deepseek-flash`. The official API also exposes model metadata at `GET /models`. The rolling alias is not a guarantee of a fixed November checkpoint.
- Kimi global: OpenAI-compatible API base `https://api.moonshot.ai/v1`, model `kimi-k3.1-pro` when enabled for the account. Kimi's global and China endpoints/credentials are separate region choices; do not mix API keys or base URLs.
- Existing DIWATA provider catalog already includes DeepSeek and Moonshot/Kimi presets. Reuse those exact provider records, connection states, secure credential storage, model discovery, and request transport. Do not create duplicate provider identities or a second registry.
- OpenAI compatibility does not mean identical model behavior. Preserve vendor-specific reasoning fields, multimodal limits, tool-call semantics, and response metadata through the existing provider adapter.

## Local model installation: Hugging Face and equivalent sources

If the user means downloading model weights from Hugging Face or another official model-artifact host, DIWATA should support an optional **local model manager** inside the same application. It should:
- list only verified official model repositories and explicitly reviewed community quantizations;
- show publisher, exact revision/commit, license, file format, quantization, total download size, estimated disk use, runtime requirements, and supported inference engines before download;
- download to a user-selected model directory with resumable transfers, checksum verification, disk-space checks, cancellation, and cleanup of incomplete temporary files;
- store model metadata and local paths in DIWATA's existing local-model catalog;
- launch one compatible inference backend on demand, register it through the existing provider registry, and stop/unload it when idle;
- never download weights automatically, fetch executable code from an untrusted quantization repository, or execute repository-provided scripts without explicit review;
- distinguish official weights from third-party conversions and clearly disclose license changes or uncertainty.

Higgsfield is a hosted creative platform, not the official source for these model weights. Use the official DeepSeek and Moonshot/Hugging Face model repositories and their published deployment instructions. Do not use unofficial "one-click model download" sites that ask for provider passwords or API keys.

## Local hardware reality

These are frontier-scale sparse models, not phone-sized models:
- DeepSeek V4.1 Flash's official Hugging Face model card reports 763B total parameters. Local deployment requires the model's specific weight-conversion/inference path and substantial storage and accelerator resources.
- Kimi K3.1 Pro is a 3T-class flagship with a 1M-token context window. Its full weights are far beyond the Redmi A3's memory and storage budget; the phone must use hosted inference or an explicitly connected remote host, never attempt local loading.

Sparse activation reduces per-token computation; it does **not** mean the full model weights disappear or fit into a phone's RAM. A rough raw 4-bit weight lower bound is approximately 382 GB for 763B parameters and 500 GB for 1T parameters, before metadata, runtime buffers, KV cache, filesystem overhead, and any non-4-bit tensors. Actual artifacts and formats vary, so the manager must calculate from the selected files rather than promise a fixed size.

**Redmi A3 profile:** Do not offer either requested frontier model as an on-device inference download or attempt to load them on the user's ARMv7/4 GB RAM phone. The phone can use their APIs with credentials stored securely; it can also control a user-owned compatible desktop/server running the local model. That remote host is an optional execution target, not a required companion app or service.

For future smaller-device support, DIWATA may separately offer genuinely compact distilled models or smaller specialist models after measuring RAM, storage, latency, battery, license, and ARMv7/ARM64 compatibility. Do not label a small distilled model as the full DeepSeek/Kimi generation.

## Dual-brain runtime behavior

The two specialists are invoked by DIWATA's existing central runtime:
1. DIWATA determines whether dual consultation is worth the extra request cost.
2. DIWATA sends task-scoped, privacy-filtered context to DeepSeek and Kimi concurrently.
3. Each provider returns its own independent answer or failure state.
4. DIWATA checks factual claims, calculations, assumptions, and contradictions; it does not treat agreement as proof.
5. DIWATA produces one response in her own identity and voice.
6. One provider timing out does not discard the other's result. Both failing returns a clear provider error and does not silently use a paid model.
7. The providers do not own DIWATA's memory, permissions, tools, identity, or autonomous task execution.

Dual consultation is opt-in/per-task or triggered by a bounded DIWATA policy; single-model use remains the default for routine requests. The user can independently enable/disable each provider and set request, token, and spend limits. A maximum of one review/critique round is allowed by default.

## Acceptance tests

- Exact DeepSeek and Kimi IDs are preserved; no silent alias substitution.
- DeepSeek and Kimi API calls can run concurrently through the existing provider request path.
- One success + one timeout/failure returns the available answer with an accurate partial-result state.
- Both success triggers DIWATA-owned comparison and synthesis, not raw concatenation.
- Both failure returns a visible failure without unauthorized provider fallback.
- Provider credentials never enter renderer state, prompts, telemetry, logs, or source control.
- Sensitive memory and financial records are excluded unless specifically authorized and required.
- Local model download verifies publisher/revision/license/checksums and disk capacity before writing.
- Local inference starts only on a qualified host and unloads cleanly after use.
- Redmi A3 does not download or load these frontier weights.

**Implementation status:** The existing main-branch catalog already has DeepSeek and Moonshot/Kimi API presets, and the existing local-model catalog provides an integration surface to inspect. This amendment records the requested exact versions, lifecycle behavior, and local-download constraints. It does not claim that concurrent orchestration, a model-download UI, local inference for these frontier models, or device tests are implemented.


---

# Provider and local-artifact verification addendum

Verified 2026-12-18 against the repository's current `main` provider catalogs and official provider/model documentation.

## What is already present in the application source

The existing `packages/model-providers` catalog on `main` already includes:
- A native DeepSeek provider preset with `deepseek-flash` and `deepseek-v4-pro`.
- Moonshot global and China provider model records, including `kimi-k3.1-pro` and other supported Kimi models.
- Compatible third-party routing may expose Kimi K3.1 Pro under provider-specific identifiers; only use routes that explicitly map to the selected K3.1 Pro model and disclose their billing.
- Existing local-model catalog and managed llama.cpp/Ollama download/runtime surfaces.

Therefore, do not add duplicate DeepSeek or Kimi provider identities, duplicate credentials, or a second local-model manager. Reuse the existing model-provider registry, endpoint configuration, credential storage, local-model metadata, and runtime lifecycle.

## Version pinning and current API availability

- DeepSeek's official API uses the rolling model ID `deepseek-flash`. As of 2026-12-18, the official alias resolves to V4.1-Flash-1214. The October 17, 2026 artifact `deepseek-ai/DeepSeek-V4.1-Flash-1017` is the appropriate immutable local artifact when the user specifically wants that earlier generation. The November 13 API capability announcement did not create a permanently pinned November model ID.
- Moonshot's November-current Kimi K3.1 Pro is available through its official model/API catalog, but the API is separately billed. The consumer Free plan offers limited app/web usage, not guaranteed unlimited access. DIWATA must not automate the consumer website or bypass its usage limits.
- The global and China Moonshot API endpoints and credentials are separate provider configurations. Keep the selected region and key paired; do not silently move credentials between regions.

## Local model feasibility

DeepSeek V4.1 Flash-1017 and Kimi K3.1 Pro are not practical local models for the Redmi A3. The device uses hosted API routes or manual official-app handoff; no multi-hundred-billion/trillion-parameter weights are downloaded to the phone.

For local use, expose these as optional remote-host model installations only after the host passes model-specific hardware, runtime, disk, license, and checksum checks. The existing Redmi A3 profile (ARMv7, 4 GB RAM) must never be offered these downloads or attempt local inference. API use remains the practical phone path. Running both locally at once would require over a terabyte of model storage before runtime/KV-cache overhead and a multi-accelerator host; do not imply that a normal desktop or gaming PC can run both simultaneously without checking its actual memory topology.

## Implementation boundary

Provider catalog entries and local-model management are already present, but this does **not** implement dual consultation. The missing code is a DIWATA-owned coordinator integrated into the existing runtime: bounded concurrent calls to the two configured provider records, task-scoped context minimization, cancellation and partial-result handling, cost limits, result comparison, and one DIWATA-authored synthesis. It must reuse existing provider and credential infrastructure and must not create a separate app, agent runtime, registry, or mandatory background service.

**Status:** This addendum is documentation and verified repository research. It does not claim that concurrent dual-model orchestration, new UI controls, or local deployment of either frontier model has been implemented or tested.


## Official free-app access and the no-quota-bypass rule

The user wants both specialists to feel like their official consumer apps while keeping DIWATA as one app. This cannot be honestly represented as guaranteed unlimited programmatic inference:

- DeepSeek's consumer app/web experience is free, but its API is separately billed. The API model alias `deepseek-flash` is rolling: November 2026 used V4.1-Flash-1017; the provider advanced that alias to V4.1-Flash-1214 on 2026-12-14. DIWATA must label the alias as rolling and must not claim that the API is the free app quota.
- Kimi's official Free plan provides limited usage for K3.1 Pro on the web/app; its quota is not published and the service may require waiting or upgrading after the allowance is exhausted. Kimi API access is separately billed.
- A user-authorized official-app handoff may open the official DeepSeek or Kimi experience and prepare a prompt for manual submission. The user must complete the interaction and bring the result back. Do not automate the consumer sites, reuse session cookies, reverse-engineer private endpoints, share accounts, or circumvent rate limits.
- DIWATA's integrated API route must be opt-in, cost-aware, and must never silently switch to a paid provider. If no genuinely free authorized route is available, state that clearly and offer the manual official-app handoff.
- FreeLLMAPI remains the configured secondary provider/token gateway and fallback only for providers/models it actually exposes. It does not transform paid DeepSeek/Kimi APIs into free unlimited services.
