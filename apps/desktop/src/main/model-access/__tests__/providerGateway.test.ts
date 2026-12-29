import { afterEach, describe, expect, it, vi } from 'vitest';

import { createProviderGateway, createFetchProviderAdapter, type ProviderAdapter } from '../providerGateway.js';

describe('providerGateway', () => {
  it('discovers capabilities from the adapter', () => {
    const gw = createProviderGateway();
    const adapter: ProviderAdapter = {
      id: 'a',
      capabilities: ['text', 'vision'],
      async request() { return { ok: true }; },
    };
    expect(gw.discoverCapabilities(adapter)).toEqual(['text', 'vision']);
    expect(gw.supports(adapter, 'text')).toBe(true);
    expect(gw.supports(adapter, 'audio')).toBe(false);
  });

  it('refuses an unsupported capability with a clear error and does not call the adapter', async () => {
    const gw = createProviderGateway();
    const request = vi.fn(async () => ({ ok: true }));
    const adapter: ProviderAdapter = {
      id: 'cap-adapter',
      capabilities: ['text'],
      request,
    };
    const result = await gw.invoke(adapter, { capability: 'vision' });
    expect(result.ok).toBe(false);
    expect(result.error?.code).toBe('unsupported_capability');
    expect(result.error?.message).toContain('vision');
    expect(request).not.toHaveBeenCalled();
  });

  it('times out and aborts the upstream request', async () => {
    const gw = createProviderGateway({ defaultTimeoutMs: 20 });
    let upstreamAborted = false;
    const adapter: ProviderAdapter = {
      id: 'slow',
      capabilities: ['text'],
      request: (_input, signal) => new Promise(resolve => {
        const t = setTimeout(() => resolve({ ok: true, data: 'late' }), 200);
        signal.addEventListener('abort', () => { upstreamAborted = true; clearTimeout(t); });
      }),
    };
    const result = await gw.invoke(adapter, { capability: 'text' }, { timeoutMs: 20 });
    expect(result.ok).toBe(false);
    expect(result.error?.code).toBe('timeout');
    expect(upstreamAborted).toBe(true);
  });

  it('cancels when the parent signal aborts and stops upstream work', async () => {
    const gw = createProviderGateway();
    const controller = new AbortController();
    let upstreamAborted = false;
    let finished = false;
    const adapter: ProviderAdapter = {
      id: 'cancellable',
      capabilities: ['text'],
      request: (_input, signal) => new Promise(resolve => {
        signal.addEventListener('abort', () => { upstreamAborted = true; resolve({ ok: false, error: { code: 'cancelled', message: 'aborted' } }); });
      }),
    };
    const promise = gw.invoke(adapter, { capability: 'text' }, { signal: controller.signal });
    controller.abort();
    const result = await promise;
    expect(upstreamAborted).toBe(true);
    expect(result.ok).toBe(false);
    expect(result.error?.code).toBe('cancelled');
    finished = true;
    expect(finished).toBe(true);
  });

  it('reports a quota / rate-limit error and does not swallow it', async () => {
    const gw = createProviderGateway();
    const quota = { remaining: 0, limit: 100, retryAfterMs: 1000 };
    const adapter: ProviderAdapter = {
      id: 'limited',
      capabilities: ['text'],
      async request() {
        return { ok: false, status: 429, quota, error: { code: 'rate_limit', message: 'Too many requests', status: 429, retryable: true } };
      },
    };
    const result = await gw.invoke(adapter, { capability: 'text' });
    expect(result.ok).toBe(false);
    expect(result.error?.code).toBe('rate_limit');
    expect(result.error?.status).toBe(429);
    expect(result.quota).toEqual(quota);
  });

  it('surfaces a thrown rate-limit error instead of swallowing it', async () => {
    const gw = createProviderGateway();
    const adapter: ProviderAdapter = {
      id: 'throws',
      capabilities: ['text'],
      async request() {
        const err: any = new Error('rate limit exceeded');
        err.status = 429;
        throw err;
      },
    };
    const result = await gw.invoke(adapter, { capability: 'text' });
    expect(result.ok).toBe(false);
    expect(result.error?.code).toBe('rate_limit');
  });

  it('routes a fetch-style adapter through the gateway', async () => {
    const gw = createProviderGateway();
    const fetcher = vi.fn(async (path: string, signal: AbortSignal) => ({ path, aborted: signal.aborted }));
    const adapter = createFetchProviderAdapter({
      id: 'fetch-adapter',
      capabilities: ['model-discovery'],
      fetch: fetcher,
      pathFromInput: (input) => String((input.payload as { path?: string })?.path ?? ''),
    });
    const result = await gw.invoke(adapter, { capability: 'model-discovery', payload: { path: '/x' } });
    expect(result.ok).toBe(true);
    expect(fetcher).toHaveBeenCalled();
    expect((result.data as { path: string }).path).toBe('/x');
  });
});
