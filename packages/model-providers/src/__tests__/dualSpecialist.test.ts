import { describe, expect, it, vi } from 'vitest';
import { runDualSpecialist, type DualSpecialistOptions, type SpecialistAdapter, type SpecialistRequest } from '../dualSpecialist.js';

function adapters(overrides: Partial<Record<'deepseek' | 'kimi', Partial<SpecialistAdapter>>> = {}) {
  const make = (id: 'deepseek' | 'kimi'): SpecialistAdapter => ({
    id,
    providerId: id === 'deepseek' ? 'deepseek' : 'moonshot-kimi-global',
    modelId: id === 'deepseek' ? 'deepseek-flash' : 'kimi-k2.6',
    enabled: true,
    maxOutputTokens: 512,
    estimatedCostUsd: 0.01,
    invoke: vi.fn(async (_request: SpecialistRequest) => ({ text: id + ' result' })),
    ...overrides[id],
  });
  return [make('deepseek'), make('kimi')] as const;
}

const synthesize = vi.fn(async ({ outcomes }: { outcomes: readonly { status: string }[] }) =>
  'DIWATA: ' + outcomes.filter(o => o.status === 'success').length + ' result(s) synthesized');

function options(specialists = adapters(), extra: Partial<DualSpecialistOptions> = {}): DualSpecialistOptions {
  return {
    mode: 'parallel' as const,
    prompt: 'Analyze this task.',
    contextClassification: 'public' as const,
    specialists,
    synthesize,
    ...extra,
  };
}

describe('runDualSpecialist', () => {
  it('runs DeepSeek and Kimi concurrently and returns DIWATA synthesis', async () => {
    const pair = adapters();
    const result = await runDualSpecialist(options(pair));
    expect(pair[0].invoke).toHaveBeenCalledTimes(1);
    expect(pair[1].invoke).toHaveBeenCalledTimes(1);
    expect(result.outcomes.map(o => o.status)).toEqual(['success', 'success']);
    expect(result.finalText).toBe('DIWATA: 2 result(s) synthesized');
    expect(result.partial).toBe(false);
  });

  it('preserves the successful answer when one provider fails', async () => {
    const pair = adapters({ kimi: { invoke: vi.fn(async (_request: SpecialistRequest) => { throw new Error('offline'); }) } });
    const result = await runDualSpecialist(options(pair));
    expect(result.outcomes.map(o => o.status)).toEqual(['success', 'failed']);
    expect(result.outcomes[1].failure).toBe('provider-error');
    expect(result.partial).toBe(true);
    expect(result.finalText).toContain('1 result');
  });

  it('returns an explicit partial failure when both providers fail', async () => {
    const pair = adapters({
      deepseek: { invoke: vi.fn(async () => { throw new Error('offline'); }) },
      kimi: { invoke: vi.fn(async () => { throw new Error('offline'); }) },
    });
    const result = await runDualSpecialist(options(pair));
    expect(result.outcomes.every(o => o.status === 'failed')).toBe(true);
    expect(result.partial).toBe(true);
  });

  it('times out a stalled provider without discarding the other result', async () => {
    const pair = adapters({ kimi: { invoke: vi.fn((_request: SpecialistRequest) => new Promise<never>(() => undefined)) } });
    const result = await runDualSpecialist(options(pair, { timeoutMs: 5 }));
    expect(result.outcomes[1].failure).toBe('timeout');
    expect(result.outcomes[0].status).toBe('success');
  });

  it('does not dispatch sensitive context without explicit authorization', async () => {
    const pair = adapters();
    const result = await runDualSpecialist(options(pair, { contextClassification: 'sensitive' }));
    expect(pair[0].invoke).not.toHaveBeenCalled();
    expect(pair[1].invoke).not.toHaveBeenCalled();
    expect(result.outcomes.every(o => o.failure === 'privacy-blocked')).toBe(true);
  });

  it('requires cost estimates when a hard budget ceiling is configured', async () => {
    const pair = adapters({ kimi: { estimatedCostUsd: undefined } });
    const result = await runDualSpecialist(options(pair, { maxEstimatedCostUsd: 0.05 }));
    expect(pair[0].invoke).toHaveBeenCalledTimes(1);
    expect(pair[1].invoke).not.toHaveBeenCalled();
    expect(result.outcomes[1].failure).toBe('cost-unknown');
  });

  it('blocks the whole pair when the combined estimate exceeds the budget', async () => {
    const pair = adapters();
    const result = await runDualSpecialist(options(pair, { maxEstimatedCostUsd: 0.01 }));
    expect(pair.every(s => vi.mocked(s.invoke).mock.calls.length === 0)).toBe(true);
    expect(result.outcomes.every(o => o.failure === 'budget-exceeded')).toBe(true);
  });

  it('supports one bounded primary-and-reviewer pass', async () => {
    const pair = adapters();
    const result = await runDualSpecialist(options(pair, { mode: 'review' }));
    expect(pair[0].invoke).toHaveBeenCalledTimes(1);
    expect(pair[1].invoke).toHaveBeenCalledTimes(1);
    expect(vi.mocked(pair[1].invoke).mock.calls[0]![0].prompt).toContain('DRAFT TO REVIEW');
    expect(result.outcomes).toHaveLength(2);
  });

  it('uses one provider in single mode', async () => {
    const pair = adapters();
    const result = await runDualSpecialist(options(pair, { mode: 'single' }));
    expect(pair[0].invoke).toHaveBeenCalledTimes(1);
    expect(pair[1].invoke).not.toHaveBeenCalled();
    expect(result.outcomes).toHaveLength(1);
  });

  it('honors cancellation before dispatch without invoking either provider', async () => {\n    const pair = adapters();\n    const controller = new AbortController();\n    controller.abort();\n    const result = await runDualSpecialist(options(pair, { signal: controller.signal }));\n    expect(pair.every(s => vi.mocked(s.invoke).mock.calls.length === 0)).toBe(true);\n    expect(result.outcomes.every(o => o.failure === 'cancelled')).toBe(true);\n  });\n\n  it('rejects duplicate or missing specialist adapters', async () => {
    await expect(runDualSpecialist(options([adapters()[0], adapters()[0]]))).rejects.toThrow(
      'Exactly one DeepSeek and one Kimi adapter are required',
    );
  });
});
