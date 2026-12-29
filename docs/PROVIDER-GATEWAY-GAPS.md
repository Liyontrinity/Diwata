# Provider Gateway Gaps

DIWATA piece 6: provider gateway. This doc maps the provider layer as it is today.
No interface is invented here; where something does not exist, it is stated.

## 1. Where provider requests are made

- `apps/desktop/src/main/maker-host/pi-provider-transport.ts:97` — `adapters` record maps wire protocol to pi-ai modules (`openai-completions`, `openai-responses`, `anthropic-messages`, `google-generative-ai`, `google-vertex`, `azure-openai-responses`, `bedrock-converse-stream`, `mistral-conversations`).
- `apps/desktop/src/main/maker-host/pi-provider-transport.ts:254` — `probePiProvider(options, signal, maxTokens)` runs a ping through `adapter.streamSimple`.
- `apps/desktop/src/main/maker-host/pi-provider-transport.ts:325` — `streamNativeProvider` builds an `AbortController` and combines it with the caller signal (`AbortSignal.any`).
- `apps/desktop/src/main/maker-host/pi-provider-transport.ts:390` — `adapter.streamSimple(model, context, { ..., signal, maxRetries: 0, ... })` is the actual upstream call.
- `apps/desktop/src/main/model-access/realtimeVoiceGuides.ts:34` — `createRealtimeVoiceGuides` fetches a guide via an injected `(path, signal) => Promise<unknown>`.
- `apps/desktop/src/main/utility-model/streamText.ts:30` — `readUtilityTextStream` reads a streaming `Response` body with a reader and cancels it in `finally`.
- `apps/desktop/src/main/model-access/gatewayConnection.ts:1` — `resolveGatewayConnection` resolves the Cindy (xd) gateway base URL and API key.

## 2. Streaming

- pi-ai `streamSimple` returns an async iterable of events (`apps/desktop/src/main/maker-host/pi-provider-transport.ts:390`).
- `ChatSseTranslator` converts events to SSE chunks; pending chunks are flushed to the response (`apps/desktop/src/main/maker-host/pi-provider-transport.ts` ~420+).
- Utility text streaming uses `ReadableStream.getReader()` and decodes SSE frames (`apps/desktop/src/main/utility-model/streamText.ts`).
- Voice SSE uses `ssePcmStream` with `reader.cancel()` on completion/error (`apps/desktop/src/main/voice-conversation/adapters/sse.ts`).

## 3. Cancellation

- `AbortController` per request combined with the caller signal (`apps/desktop/src/main/maker-host/pi-provider-transport.ts:325-326`).
- `reader.cancel()` in `finally` blocks (`streamText.ts`, `sse.ts`, `readBoundedResponseText`).
- Host provider fetch uses `AbortSignal.any([caller.signal, op.controller.signal])` and aborts on cancel (`apps/host/src/agent/m7/providerFetchSources.ts`).
- No single gateway-level cancellation exists; each adapter implements its own.

## 4. Errors

- HTTP status is captured in `diagnosticFetch` and classified into categories: `authentication` (401), `permission` (403), `rate_limit` (429), `provider_unavailable` (>=500), `request_rejected` (>=400), `unknown` (`apps/desktop/src/main/maker-host/pi-provider-transport.ts:363-368`).
- Error bodies are bounded to `NATIVE_ADAPTER_ERROR_BODY_LIMIT` (16 KiB) by `readBoundedResponseText` (`apps/desktop/src/main/maker-host/pi-provider-transport.ts:43, 73`).
- Bedrock failures are diagnosed from assistant message diagnostics (`bedrockFailureDiagnostic`).
- There is no common `ProviderError` type; errors are strings and HTTP statuses scattered across modules.

## 5. Quota and rate limits

- 429 is classified as `rate_limit` (`pi-provider-transport.ts:365`).
- Provider account usage / quota windows exist (`apps/desktop/src/main/provider-account-usage.ts`, `apps/desktop/src/main/host-window-adapters/providerQuotaWindowCore.ts`, `apps/desktop/src/shared/providerQuotaSource.ts`).
- No adapter exposes a uniform quota object on a request result. Quota is tracked separately by account/usage modules, not per request.

## 6. Capability discovery

- Capability is inferred from `model.modalities`, `model.supportsImageInput`, `model.efforts`, etc. (`invocationModelRecord` in `pi-provider-transport.ts`).
- `availableInterfaces` / `selectedInterface` exist in `ProviderRuntimeModelConfig` (`packages/model-providers/src/types.ts:287`).
- There is no `ProviderAdapter` interface or `supports(capability)` method. Capability checks are ad-hoc `if (model.api === ...)` branches.

## 7. What does not exist (gaps)

- No common `ProviderGateway` type that every adapter must satisfy.
- No uniform request timeout applied at a gateway boundary (timeouts are per-call: `utilityTextTimeout.ts`, `serverApiFetch` `timeoutMs`).
- No cancellation that is guaranteed to stop the upstream request across all adapters (host fetch does; voice/utility do; pi path relies on pi-ai honouring the signal).
- No structured error reporting type shared across adapters.
- No per-request quota awareness returned with the result.
- No capability discovery method on adapters.
- Official Arena access options are unconfirmed; only the Cindy (xd) gateway exists (`gatewayConnection.ts`).
- DeepSeek/Kimi exist only as compat transforms (`packages/model-compat/src/providers/deepseek.ts`) and catalog entries, not as standalone request adapters.

## 8. Smallest slice taken in piece 6

A new `ProviderGateway` type and implementation in `apps/desktop/src/main/model-access/providerGateway.ts`, with capability discovery, request timeout, cancellation that aborts the upstream signal, structured errors, and quota passthrough. The realtime voice guide fetch is routed through it (`apps/desktop/src/main/model-access/index.ts`).
Tests: `apps/desktop/src/main/model-access/__tests__/providerGateway.test.ts`.
