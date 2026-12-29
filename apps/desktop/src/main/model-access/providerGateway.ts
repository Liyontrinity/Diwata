// Provider gateway for DIWATA piece 6.
//
// A single type every provider adapter must satisfy, with capability discovery,
// a request timeout, cancellation that stops the upstream request, structured
// error reporting, and quota awareness. Adapters remain provider-specific; the
// gateway only enforces the shared contract.

export type ProviderCapability =
  | 'text'
  | 'streaming'
  | 'tools'
  | 'vision'
  | 'audio'
  | 'embeddings'
  | 'model-discovery';

export interface ProviderQuota {
  remaining?: number;
  limit?: number;
  resetAtMs?: number;
  retryAfterMs?: number;
}

export interface ProviderGatewayError {
  code: string;
  message: string;
  status?: number;
  retryable?: boolean;
  quota?: ProviderQuota;
}

export interface ProviderAdapterRequest {
  capability: ProviderCapability;
  payload?: unknown;
}

export interface ProviderAdapterResult {
  ok: boolean;
  data?: unknown;
  status?: number;
  quota?: ProviderQuota;
  error?: {
    code: string;
    message: string;
    status?: number;
    retryable?: boolean;
    quota?: ProviderQuota;
  };
}

export interface ProviderAdapter {
  readonly id: string;
  readonly capabilities: readonly ProviderCapability[];
  request(input: ProviderAdapterRequest, signal: AbortSignal): Promise<ProviderAdapterResult>;
}

export interface ProviderGatewayInvokeOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
  capability?: ProviderCapability;
}

export interface ProviderGatewayResult {
  ok: boolean;
  data?: unknown;
  quota?: ProviderQuota;
  error?: ProviderGatewayError;
  capability?: ProviderCapability;
}

export interface ProviderGateway {
  discoverCapabilities(adapter: ProviderAdapter): readonly ProviderCapability[];
  supports(adapter: ProviderAdapter, capability: ProviderCapability): boolean;
  invoke(
    adapter: ProviderAdapter,
    input: ProviderAdapterRequest,
    options?: ProviderGatewayInvokeOptions,
  ): Promise<ProviderGatewayResult>;
}

export interface CreateProviderGatewayOptions {
  defaultTimeoutMs?: number;
}

function normalizeError(
  adapter: ProviderAdapter,
  raw: ProviderAdapterResult['error'] | undefined,
  status: number | undefined,
  quota: ProviderQuota | undefined,
): ProviderGatewayError {
  const code = raw?.code ?? 'provider_error';
  return {
    code,
    message: raw?.message ?? `Provider ${adapter.id} request failed`,
    status: raw?.status ?? status,
    retryable: raw?.retryable,
    quota: raw?.quota ?? quota,
  };
}

function isRateLimitCode(code: string): boolean {
  return code === 'rate_limit' || code === 'quota_exceeded' || code === 'throttled';
}

export function createProviderGateway(options?: CreateProviderGatewayOptions): ProviderGateway {
  const defaultTimeoutMs = options?.defaultTimeoutMs;
  return {
    discoverCapabilities(adapter) {
      return adapter.capabilities;
    },
    supports(adapter, capability) {
      return adapter.capabilities.includes(capability);
    },
    async invoke(adapter, input, invokeOptions) {
      const capability = invokeOptions?.capability ?? input.capability;
      if (!adapter.capabilities.includes(capability)) {
        return {
          ok: false,
          capability,
          error: {
            code: 'unsupported_capability',
            message: `Provider ${adapter.id} does not support capability ${capability}`,
          },
        };
      }
      const timeoutMs = invokeOptions?.timeoutMs ?? defaultTimeoutMs;
      const controller = new AbortController();
      const parent = invokeOptions?.signal;
      let timedOut = false;
      let timer: ReturnType<typeof setTimeout> | undefined;

      const onParentAbort = () => {
        controller.abort(parent?.reason);
      };
      if (parent) {
        if (parent.aborted) controller.abort(parent.reason);
        else parent.addEventListener('abort', onParentAbort, { once: true });
      }
      if (timeoutMs !== undefined && timeoutMs >= 0) {
        timer = setTimeout(() => {
          timedOut = true;
          controller.abort(new Error('provider_gateway_timeout'));
        }, timeoutMs);
      }

      try {
        // Race the adapter against the abort signal so a timeout or cancel
        // returns promptly even if the adapter ignores the signal.
        const abortPromise = new Promise<never>((_, reject) => {
          if (controller.signal.aborted) reject(new Error('provider_gateway_aborted'));
          else controller.signal.addEventListener('abort', () => reject(new Error('provider_gateway_aborted')), { once: true });
        });
        const result = await Promise.race([
          adapter.request({ capability, payload: input.payload }, controller.signal),
          abortPromise,
        ]);
        const quota = result.quota;
        if (!result.ok) {
          const err = normalizeError(adapter, result.error, result.status, quota);
          // Surface rate-limit / quota errors explicitly; never swallow.
          if (isRateLimitCode(err.code) || result.status === 429) {
            return {
              ok: false,
              capability,
              quota,
              error: { ...err, code: isRateLimitCode(err.code) ? err.code : 'rate_limit' },
            };
          }
          return { ok: false, capability, quota, error: err };
        }
        return { ok: true, capability, data: result.data, quota };
      } catch (error) {
        const aborted = controller.signal.aborted;
        if (aborted) {
          if (timedOut) {
            return {
              ok: false,
              capability,
              error: {
                code: 'timeout',
                message: `Provider ${adapter.id} request timed out after ${timeoutMs}ms`,
                retryable: true,
              },
            };
          }
          return {
            ok: false,
            capability,
            error: {
              code: 'cancelled',
              message: `Provider ${adapter.id} request was cancelled`,
              retryable: false,
            },
          };
        }
        // Detect rate-limit / quota from thrown errors without swallowing.
        const message = error instanceof Error ? error.message : String(error);
        const status = (error as { status?: number } | null)?.status;
        if (status === 429 || /rate.?limit|quota/i.test(message)) {
          return {
            ok: false,
            capability,
            error: {
              code: 'rate_limit',
              message,
              status: status ?? 429,
              retryable: true,
            },
          };
        }
        return {
          ok: false,
          capability,
          error: {
            code: 'provider_error',
            message,
            status,
            retryable: false,
          },
        };
      } finally {
        if (timer) clearTimeout(timer);
        if (parent) parent.removeEventListener('abort', onParentAbort);
      }
    },
  };
}

// Adapter helper: wraps an existing (path, signal) fetch-style provider so it can
// be routed through the gateway. `pathFromInput` extracts the request path from
// the gateway input payload.
export interface FetchProviderAdapterOptions {
  id: string;
  capabilities: readonly ProviderCapability[];
  fetch: (path: string, signal: AbortSignal) => Promise<unknown>;
  pathFromInput?: (input: ProviderAdapterRequest) => string;
}

export function createFetchProviderAdapter(options: FetchProviderAdapterOptions): ProviderAdapter {
  return {
    id: options.id,
    capabilities: options.capabilities,
    async request(input, signal) {
      const path = options.pathFromInput ? options.pathFromInput(input) : String((input.payload as { path?: unknown } | undefined)?.path ?? '');
      try {
        const data = await options.fetch(path, signal);
        return { ok: true, data };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        const status = (error as { status?: number } | null)?.status;
        if (signal.aborted) {
          // Let the gateway decide timeout vs cancellation; report as cancelled here.
          return { ok: false, error: { code: 'cancelled', message, status } };
        }
        if (status === 429 || /rate.?limit|quota/i.test(message)) {
          return { ok: false, status: status ?? 429, error: { code: 'rate_limit', message, status: status ?? 429, retryable: true } };
        }
        return { ok: false, status, error: { code: 'provider_error', message, status } };
      }
    },
  };
}
