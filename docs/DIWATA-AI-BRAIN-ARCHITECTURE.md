# DIWATA AI Brain and Provider Architecture

**Status:** Approved single-agent product direction; Arena consumer-web access is a manual user handoff only. Automated Arena web access is prohibited by its published website terms. Official API use remains separately gated.  
**Last checked:** 2026-12-17  
**Scope:** One DIWATA agent runtime using multiple model gateways; this does not create multiple agent personalities or independent memory systems.

## 1. Product decision

DIWATA remains the single agent, with one identity, policy layer, memory/session model, tool-execution path, and audit trail.

The user's requested primary AI infrastructure is:

1. **FreeLLMAPI:** the preferred free-first inference/token-pooling gateway, including the user's Termux deployment where available. DIWATA automatically selects among models exposed by this gateway according to task capability, availability, privacy, quota and user policy.
2. **Arena consumer website (`https://arena.ai/`):** an optional, manually operated external research/model-comparison destination. DIWATA may open the official site and prepare a user-visible handoff, but must not automate prompts, scrape model listings, control the site, reuse sessions, or bypass daily limits. The user manually submits and retrieves content.
3. **Arena API:** a separate optional inference integration only if the user and account satisfy its current organization/business eligibility, terms, credentials, data, and spend requirements. API access is not the free website and is not assumed to be unlimited.
4. **Other user-authorized providers:** optional capability-matched alternatives through the existing provider registry. No hidden paid-provider substitution.

LMArena/Arena is not DIWATA's agent identity, memory, scheduler, permission system, or autonomous policy engine. It supplies model inference. DIWATA owns orchestration, context selection, memory, tools, safety, provider choice, and task completion.

## 2. Arena consumer website: free access and automation boundary

The user specifically requested the ordinary Arena website as a free model source, with DIWATA choosing models automatically. The published Arena website Terms do not permit that integration method:
- The Terms prohibit programmatic or automated access, automatically querying the service, scraping/extracting model names or identifiers, and reverse engineering.
- The Terms prohibit sharing an account/password and warn that inputs may be shared with third-party AI providers and may not remain confidential.
- Arena's published Pro-plan FAQ says free access continues with daily usage, but free access has limits; unlimited use is not offered. Some frontier-model access and direct model selection in Agent Mode are paid features.

Therefore DIWATA must not automate the consumer website through browser control, DOM scripting, hidden endpoints, scraping, session-cookie reuse, or simulated human interaction. It must not attempt to evade limits or use multiple accounts to multiply free usage.

Permitted product treatment:
- Provide an explicit **Open Arena** action that opens `https://arena.ai/` in the user's normal browser.
- DIWATA may prepare a draft prompt locally for the user to copy, but must not submit it automatically.
- The user manually chooses the Arena mode/model, submits the prompt, and brings any desired result back to DIWATA.
- Mark this as a manual external handoff, not an integrated DIWATA inference call. No automatic model selection or background agent execution through the website.
- Warn before handoff that inputs may be disclosed to Arena and third-party model providers. Never send secrets, raw financial records, credentials, OTPs, recovery codes, session cookies, or unnecessary sensitive personal information.
- DIWATA's automatic model selection must instead operate over FreeLLMAPI's configured model pool and other officially supported, authorized provider APIs.

Official consumer-site references:
- Website: https://arena.ai/
- Website Terms: https://help.arena.ai/articles/5629909088-terms-of-use
- Free daily usage and Pro limits: https://help.arena.ai/articles/1761803627-arena-experiments-the-pro-plan

## 3. Arena API: verified interface and limits

The official Arena API documentation currently describes:
- OpenAI-compatible base URL: `https://api.arena.ai/v1`.
- Anthropic-compatible base URL: `https://api.arena.ai`.
- Bearer API-key authentication; Anthropic format also accepts `x-api-key`.
- `POST /v1/chat/completions`, `POST /v1/responses`, `POST /v1/messages`, and `GET /v1/models`.
- Streaming responses.
- `arena-auto` as a router model. Documentation says this route is tuned for coding tasks and may behave unexpectedly outside coding tools; DIWATA must not assume it is universally optimal.
- Direct model IDs are discovered through the API or workspace model catalog. Direct model access requires paid or promotional (all-model) funds.
- Requests are charged against the workspace balance. All keys in a workspace share rate limits.
- Arena does not automatically fall back to another model after a request fails.

Official references:
- API reference: https://platform.arena.ai/docs/api
- Quickstart: https://platform.arena.ai/docs/quickstart
- Errors and rate limits: https://platform.arena.ai/docs/errors
- Privacy: https://platform.arena.ai/privacy
- Terms: https://platform.arena.ai/terms
- Acceptable Use Policy: https://platform.arena.ai/acceptable-use-policy

### Eligibility and legal gate

The current Arena API Terms describe the service as for business and professional use, not consumers, and require an organization account and eligibility checks. Before enabling Arena as a live primary provider, confirm that the user's intended account/use is eligible and that the user has independently reviewed and accepted the current terms and acceptable-use policy. Do not represent the consumer Arena website's free access as free API inference.

This is a real gate, not a setup inconvenience. Until eligibility is confirmed, the provider remains an optional configured integration and FreeLLMAPI remains the usable inference route.

### Data and acceptable-use gate

Arena's privacy and terms explain that prompts/inputs are routed to third-party model providers, whose data handling and retention rules may differ. Its current acceptable-use policy restricts using Arena Outputs to train, fine-tune, calibrate, validate, test, distill, or otherwise develop/improve AI/ML models or technologies, and includes restrictions concerning competing products/services.

Therefore:
- Never use Arena outputs as training, fine-tuning, distillation, benchmark, evaluation-dataset, or self-improvement material for DIWATA's models or AI technology.
- Do not scrape Arena's consumer website, reverse engineer private endpoints, or use unofficial browser automation as an inference integration. Use the documented official API only.
- Keep Arena output handling limited to fulfilling the user's direct request and normal user-visible session continuity, subject to the applicable terms.
- Keep provider health, latency, error, token/cost, and availability metrics separate from prompt/output content. Do not infer output quality from model self-critique.
- Do not send bank credentials, API keys, OTPs, recovery codes, session cookies, raw financial account data, private medical records, or unnecessary personal data to Arena or any other external model provider.
- For financial workflows, prefer deterministic local calculations and verified provider data. Send only the minimum non-sensitive abstraction needed for language assistance, and only when the user has authorized that provider/data flow.
- Show the selected provider, model, expected/observed charge where available, and data-routing notice before enabling external inference. Provide a per-provider off switch.

## 4. FreeLLMAPI role

FreeLLMAPI remains a first-class provider in the existing provider architecture. Its current documentation describes an OpenAI-compatible gateway at `http://localhost:3001/v1`, with a unified key and support for model listing, streaming, tool calling, routing strategies, usage, and additional compatible API surfaces. Its separate MCP server is configurable and may be disabled.

Official references:
- API: https://github.com/emmgmm/FreeLLMAPI/blob/main/docs/en/api/01-rest-api.md
- Clients/MCP: https://github.com/emmgmm/FreeLLMAPI/blob/main/docs/en/clients/01-agent-clients.md
- Installation and Android/Termux notes: https://github.com/Pendia/FreeLLMAPI/blob/main/docs/en/install/01-install.md

Integration rules:
- Use the existing provider registry and credential flow; do not create another router or token vault.
- Default Termux endpoint is editable and applies only when the FreeLLMAPI service is running on the same device/host. A remote host needs a deliberately configured reachable HTTPS or trusted private-network endpoint.
- Never hard-code or commit the unified key. Store it in platform-backed secure storage and redact it from logs, crash reports, analytics, exports, and diagnostics.
- Discover models through `GET /v1/models`; use the user's configured model/fallback chain. Record the routed model/provider metadata when returned.
- Treat "free" as a provider/account quota that can change, not as a guarantee of unlimited tokens or permanent availability.
- FreeLLMAPI's own `auto` router and DIWATA's provider router must not create opaque nested failover. Preserve routed-via metadata and make fallback policy visible.

## 5. DIWATA provider-selection and failover policy

DIWATA uses one provider orchestrator. It selects a provider/model for each task using explicit policy and current evidence:
- Task capability: coding, general reasoning, research, vision, document, structured output, tool calls, or other supported modality.
- User-selected provider priority and allowlist.
- Eligibility, available credits/quota, rate limits, region, and account restrictions.
- Model capability metadata and measured latency/reliability.
- Privacy classification of the task data.
- User-defined cost ceiling and whether external inference is permitted.

Default policy:
1. Use FreeLLMAPI's configured model pool as the default free-first inference path, selecting models automatically only from its live model catalog and verified capability metadata.
2. Use other official provider APIs only when the user has enabled them and eligibility, privacy, quota/credit, and spend checks pass. Arena API remains optional and separate from the free website.
3. Offer the Arena website only as a manual external handoff; never route a DIWATA task to it automatically.
4. Never silently route a request to a paid provider. If provider choice changes, disclose it in the session or provider status.
5. If no eligible provider is available, pause safely and explain the specific reason. Do not pretend a request succeeded.

Arena error handling:
- 429: respect `Retry-After` and rate-limit headers; use bounded backoff. Fallback only if the user's policy allows it.
- 402: do not retry; stop and report insufficient/required credits. Do not silently switch to a paid alternative.
- 401/403/400/422: do not retry unchanged; surface the authentication, eligibility, model, or request problem.
- 5xx/502/503/504: bounded retry only where safe. For ambiguous/non-idempotent external actions, reconcile state before retrying.
- Preserve Arena trace IDs for diagnostics, without logging prompts or credentials.

FreeLLMAPI errors follow its returned provider/error metadata. The DIWATA layer may fail over only through an explicitly configured policy and must retain the upstream route and usage details.

## 6. Token and context efficiency

- Keep one canonical conversation/session history and one canonical memory architecture.
- Build a compact, task-specific context packet rather than forwarding all project or personal history to every model.
- Use retrieval, deduplication, hierarchical summaries, and provenance labels; retain exact source links/records for decisions that require verification.
- Track input/output tokens, cache use, model limits, request latency, errors, and spend where each provider exposes them.
- Set per-task token budgets, maximum output limits, timeouts, concurrency limits, and cancellation.
- Do not repeatedly send large static context if provider caching or local retrieval can reduce token use safely.
- Keep user-authored requirements separate from model-generated summaries and hypotheses.
- Never drop safety, permission, financial, or user-intent constraints during compression. If a key requirement is uncertain, retrieve the source or ask rather than invent.

## 7. Self-adaptive core interaction

The self-adaptive core remains provider-neutral and governed by the existing `DIWATA-SELF-ADAPTIVE-CORE.md` and the merged guarded runtime-planner work.

It may adapt:
- Which already-authorized provider/model is selected for a task.
- Context size, retrieval depth, summarization timing, concurrency, retry/backoff, checkpoint timing, and resource scheduling.
- Operational heuristics based on independent, permitted evidence such as deterministic test results, provider health, latency, user correction, and measured resource outcomes.

It must not:
- Use Arena-generated outputs to train, tune, benchmark, test, validate, or improve DIWATA's AI models/technology under the current Arena AUP.
- Treat a model's self-critique as independent verification.
- Change user instructions, identity, security policies, approval gates, provider permissions, financial limits, or audit history.
- Enable a provider, spend credits, or move money without the relevant explicit authorization.
- perform unbounded self-modification or deploy arbitrary generated code.

For Arena, content-quality learning and output-based model evaluation are disabled unless the applicable written terms are later confirmed to permit a specific use. Operational metrics that do not contain prompt/output content may be used for provider reliability and resource scheduling.

## 8. Implementation stages and acceptance criteria

### Stage A — provider preset and configuration
- Add Arena API and FreeLLMAPI presets to the existing provider catalog for the supported Claude Code, Codex, and Pi protocols.
- Add `/v1/models` discovery and the documented protocol-specific endpoints.
- Keep `arena-auto` and direct models disabled until the user explicitly enables the provider/model.
- Keep API keys in the existing platform-backed credential store; never commit them.
- Add tests for preset identity, base URLs, wire protocols, model discovery, disabled-by-default state, URL classification, and credential redaction.
- Current implementation candidate: PR #10 (`diwata/ai-provider-gateways`), specifically `packages/model-providers/src/piProviderPresets.ts` and `packages/model-providers/src/__tests__/providerDetection.test.ts`. The preset helper is consumed by `packages/model-providers/src/builtin.ts` to populate the existing `BUNDLED_CATALOG`; it does not create a second provider registry.

### Stage B — DIWATA routing policy
- Extend the existing `packages/model-providers` registry and invocation/provider-routing path; do not add a second provider registry, model router, or agent runtime.
- Keep `packages/maker-core` as the single canonical agent runtime. Its Claude Code, Codex, and Pi harnesses are execution adapters available to DIWATA, not separate DIWATA identities or separate memories.
- Keep Desktop and Node Host behavior aligned through the existing shared core and host assembly contracts.
- Add task capability matching, privacy classification, provider eligibility checks, cost/quota gates, and explicit fallback.
- Add tests for no-credit, rate-limit, invalid-key, unsupported-model, provider outage, no fallback, and user-disabled-provider cases.

### Stage C — real endpoint verification
- With a user-supplied Arena API key, verify `GET /v1/models`, one bounded chat request, streaming, cancellation, usage/charge visibility, and trace IDs.
- With the user's existing FreeLLMAPI Termux instance, verify model listing, authorization, chat, streaming, tool calls, usage metadata, and MCP state separately.
- Never ask the user to paste keys into chat. Use the app's secure credential entry.
- Do not run billable tests without explicit per-test spend consent and a configured hard cap.

### Stage D — release readiness
- Run provider package tests/build/typecheck, repository lint, engineering guards, DCO checks, and CI.
- Verify Android/desktop credential storage and redaction.
- Verify provider disable/revoke and safe fallback.
- Document actual account eligibility, pricing, rate limits, model capabilities, and measured behavior.
- Keep the PR draft until all required checks pass.

## 9. Repository integration map and current implementation status (as of 2026-12-17)

The singular product is implemented by extending the repository's existing shared systems, not by creating a parallel DIWATA engine:
- **Canonical agent runtime:** `packages/maker-core/src/agents/` (shared runtime and existing Claude Code, Codex, and Pi harnesses). DIWATA's identity, task policy, and memory must remain above these harness adapters.
- **Canonical model/provider layer:** `packages/model-providers/src/` (`builtin.ts`, `registry.ts`, `invocation.ts`, `providerUse.ts`, and the preset/catalog pipeline). This remains the only provider registry and route-selection foundation.
- **Desktop/Node Host provider assembly:** `apps/desktop/src/main/maker-host/createDesktopProviderService.ts`, `provider-service.ts`, and `provider-route.ts`. Changes to shared runtime ports must follow the repository's Desktop/Host parity rules.
- **Existing memory, MCP/plugin, scheduler, and cross-device layers:** reuse `packages/maker-core`, `packages/maker-shared`, `packages/maker-scheduler`, `packages/lizi-mcps`, `packages/plugin-protocol`, and `packages/device-link*` rather than adding duplicates.

Current status:
- **FreeLLMAPI:** A first-class editable local preset is staged in draft PR #10, using `http://127.0.0.1:3001/v1` and `/v1/models`. Loopback only works when the gateway runs on the same host as the requesting runtime. If Termux runs on the phone while DIWATA's inference runtime runs on a PC, the user must deliberately configure a reachable, secured endpoint or an approved device-link route; localhost is not cross-device transport.
- **Arena consumer website:** Manual handoff only. Published website Terms prohibit automated/programmatic access, auto-querying, scraping, and reverse engineering. Free daily usage is not unlimited; direct model selection for Agent Mode and frontier-model access have paid limitations. No web automation will be implemented.
- **Arena API:** A provider preset and focused tests are staged in PR #10 for Claude Code, Codex, and Pi protocol routes. `arena-auto` is disabled by default. No live connection, key configuration, eligibility confirmation, or API call has occurred.
- **Routing:** The existing provider registry and routing infrastructure are present, but the DIWATA-specific Arena/FreeLLMAPI policy—eligibility, privacy, task capability, quota/credit, cost ceiling, explicit fallback, and route disclosure—is not yet implemented or verified end-to-end.
- **Agent unity:** The design uses one `maker-core` runtime and existing harness adapters. No new standalone agent engine, memory store, provider registry, or tool executor is authorized.
- **Eligibility:** Arena's current business/professional-use terms must be reviewed against the user's intended use before live activation.
- **Validation:** PR #10's package tests/build/typecheck, repository lint, engineering guards, DCO checker, and CI have not been run in this environment. Keep it draft until the required checks pass.
