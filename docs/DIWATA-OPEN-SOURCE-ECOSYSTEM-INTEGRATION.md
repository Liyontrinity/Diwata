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
