/**
 * DIWATA-owned coordination for the DeepSeek + Kimi specialist pair.
 *
 * This module deliberately owns no credentials, provider registry, HTTP client,
 * memory store, or tool executor. The caller supplies already-authorized
 * invocation and synthesis functions from the canonical DIWATA runtime.
 */
export const DIWATA_SPECIALIST_MODELS = {
  deepseek: {
    providerId: 'deepseek',
    modelId: 'deepseek-flash',
    requestedGeneration: 'November 2026 API generation',
  },
  kimi: {
    providerId: 'moonshot-kimi-global',
    modelId: 'kimi-k3.1-pro',
    requestedGeneration: 'November 2026 model generation',
  },
} as const;

export type SpecialistId = 'deepseek' | 'kimi';
export type DualSpecialistMode = 'single' | 'parallel' | 'review';
export type ContextClassification = 'public' | 'internal' | 'sensitive';
export type SpecialistFailure =
  | 'disabled'
  | 'unavailable'
  | 'timeout'
  | 'cancelled'
  | 'budget-exceeded'
  | 'cost-unknown'
  | 'privacy-blocked'
  | 'provider-error';

export interface SpecialistUsage {
  inputTokens?: number;
  outputTokens?: number;
  /** Provider-reported cost in USD. Omit when the provider does not report it. */
  costUsd?: number;
}

export interface SpecialistResponse {
  text: string;
  requestId?: string;
  usage?: SpecialistUsage;
}

export interface SpecialistRequest {
  taskId?: string;
  prompt: string;
  instruction: string;
  modelId: string;
  maxOutputTokens: number;
  signal: AbortSignal;
}

export interface SpecialistAdapter {
  id: SpecialistId;
  providerId: string;
  modelId: string;
  enabled: boolean;
  maxOutputTokens: number;
  /** Estimated USD cost for this request, supplied by the existing pricing layer. */
  estimatedCostUsd?: number;
  invoke(request: SpecialistRequest): Promise<SpecialistResponse>;
}

export interface SpecialistOutcome {
  specialist: SpecialistId;
  providerId: string;
  modelId: string;
  status: 'success' | 'failed' | 'skipped';
  failure?: SpecialistFailure;
  response?: SpecialistResponse;
  latencyMs: number;
}

export interface DualSpecialistSynthesisInput {
  prompt: string;
  mode: DualSpecialistMode;
  outcomes: readonly SpecialistOutcome[];
  signal: AbortSignal;
}

export interface DualSpecialistOptions {
  mode: DualSpecialistMode;
  /** Used by single and review modes. Defaults to DeepSeek. */
  primary?: SpecialistId;
  taskId?: string;
  prompt: string;
  contextClassification: ContextClassification;
  /** Sensitive context is denied unless the caller explicitly authorizes it. */
  allowSensitiveContext?: boolean;
  /** Hard request-level estimate ceiling. Requires estimates for every dispatched model. */
  maxEstimatedCostUsd?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
  specialists: readonly SpecialistAdapter[];
  /** Must be DIWATA's own synthesis/composition function, never a specialist tool executor. */
  synthesize(input: DualSpecialistSynthesisInput): Promise<string>;
}

export interface DualSpecialistResult {
  mode: DualSpecialistMode;
  outcomes: readonly SpecialistOutcome[];
  finalText: string;
  partial: boolean;
  synthesisError?: 'cancelled' | 'failed';
}

const DEFAULT_TIMEOUT_MS = 45_000;
const MAX_TIMEOUT_MS = 180_000;
const MAX_OUTPUT_TOKENS = 16_384;
const MIN_OUTPUT_TOKENS = 1;

function failure(
  specialist: SpecialistAdapter,
  reason: SpecialistFailure,
  latencyMs = 0,
): SpecialistOutcome {
  return {
    specialist: specialist.id,
    providerId: specialist.providerId,
    modelId: specialist.modelId,
    status: reason === 'disabled' || reason === 'unavailable' ||
      reason === 'budget-exceeded' || reason === 'cost-unknown' ||
      reason === 'privacy-blocked' ? 'skipped' : 'failed',
    failure: reason,
    latencyMs,
  };
}

function safeTimeout(value: number | undefined): number {
  if (!Number.isFinite(value)) return DEFAULT_TIMEOUT_MS;
  return Math.min(MAX_TIMEOUT_MS, Math.max(1, Math.floor(value!)));
}

function outputLimit(value: number): number {
  if (!Number.isFinite(value)) return 1_024;
  return Math.min(MAX_OUTPUT_TOKENS, Math.max(MIN_OUTPUT_TOKENS, Math.floor(value)));
}

async function invokeOne(
  specialist: SpecialistAdapter,
  prompt: string,
  instruction: string,
  taskId: string | undefined,
  timeoutMs: number,
  parentSignal?: AbortSignal,
): Promise<SpecialistOutcome> {
  const started = Date.now();
  if (parentSignal?.aborted) return failure(specialist, 'cancelled');
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let abortListener: (() => void) | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error('DIWATA_SPECIALIST_TIMEOUT'));
    }, timeoutMs);
  });
  const cancelled = new Promise<never>((_resolve, reject) => {
    if (!parentSignal) return;
    abortListener = () => {
      controller.abort();
      reject(new Error('DIWATA_SPECIALIST_CANCELLED'));
    };
    parentSignal.addEventListener('abort', abortListener, { once: true });
  });

  try {
    const response = await Promise.race([
      specialist.invoke({
        ...(taskId ? { taskId } : {}),
        prompt,
        instruction,
        modelId: specialist.modelId,
        maxOutputTokens: outputLimit(specialist.maxOutputTokens),
        signal: controller.signal,
      }),
      timeout,
      cancelled,
    ]);
    if (!response || typeof response.text !== 'string') {
      throw new Error('Invalid specialist response');
    }
    return {
      specialist: specialist.id,
      providerId: specialist.providerId,
      modelId: specialist.modelId,
      status: 'success',
      response,
      latencyMs: Math.max(0, Date.now() - started),
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    const reason: SpecialistFailure = message === 'DIWATA_SPECIALIST_TIMEOUT'
      ? 'timeout'
      : message === 'DIWATA_SPECIALIST_CANCELLED' || parentSignal?.aborted
        ? 'cancelled'
        : 'provider-error';
    return failure(specialist, reason, Math.max(0, Date.now() - started));
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    if (abortListener && parentSignal) {
      parentSignal.removeEventListener('abort', abortListener);
    }
  }
}

function specialistInstruction(id: SpecialistId, mode: DualSpecialistMode): string {
  if (mode === 'review') {
    return id === 'deepseek'
      ? 'Independently solve the task. State concise conclusions, evidence, assumptions, and uncertainty. Do not reveal hidden chain-of-thought.'
      : 'Act as an independent reviewer of the supplied draft. Identify concrete errors, unsupported claims, missing cases, and valid points. Give concise conclusions and evidence; do not reveal hidden chain-of-thought.';
  }
  return id === 'deepseek'
    ? 'Provide an independent analytical solution. State conclusions, key calculations or evidence, assumptions, and uncertainty. Do not reveal hidden chain-of-thought.'
    : 'Provide an independent research-oriented solution. Check assumptions, edge cases, alternative explanations, and evidence. State conclusions and uncertainty; do not reveal hidden chain-of-thought.';
}

function preflight(
  options: DualSpecialistOptions,
  selected: readonly SpecialistAdapter[],
): Map<SpecialistId, SpecialistOutcome> {
  const skipped = new Map<SpecialistId, SpecialistOutcome>();
  for (const specialist of selected) {
    let reason: SpecialistFailure | undefined;
    if (!specialist.enabled) reason = 'disabled';
    else if (options.contextClassification === 'sensitive' && options.allowSensitiveContext !== true) {
      reason = 'privacy-blocked';
    } else if (options.maxEstimatedCostUsd !== undefined &&
      (specialist.estimatedCostUsd === undefined ||
        !Number.isFinite(specialist.estimatedCostUsd) || specialist.estimatedCostUsd < 0)) {
      reason = 'cost-unknown';
    }
    if (reason) skipped.set(specialist.id, failure(specialist, reason));
  }

  if (options.maxEstimatedCostUsd !== undefined) {
    const eligible = selected.filter(s => !skipped.has(s.id));
    const estimate = eligible.reduce((sum, s) => sum + (s.estimatedCostUsd ?? 0), 0);
    if (!Number.isFinite(options.maxEstimatedCostUsd) ||
      options.maxEstimatedCostUsd < 0 || estimate > options.maxEstimatedCostUsd) {
      for (const specialist of eligible) {
        skipped.set(specialist.id, failure(specialist, 'budget-exceeded'));
      }
    }
  }
  return skipped;
}

/**
 * Runs one specialist, both specialists concurrently, or one bounded
 * draft-and-review pass. The central synthesis callback always owns the
 * user-facing answer. No tools are executed by this module.
 */
export async function runDualSpecialist(
  options: DualSpecialistOptions,
): Promise<DualSpecialistResult> {
  if (!options.prompt.trim()) throw new Error('A non-empty task prompt is required');
  if (options.specialists.length !== 2 ||
    new Set(options.specialists.map(s => s.id)).size !== 2 ||
    !options.specialists.some(s => s.id === 'deepseek') ||
    !options.specialists.some(s => s.id === 'kimi')) {
    throw new Error('Exactly one DeepSeek and one Kimi adapter are required');
  }

  const primaryId = options.primary ?? 'deepseek';
  const ordered = [...options.specialists].sort((a, b) =>
    a.id === primaryId ? -1 : b.id === primaryId ? 1 : 0);
  const selected = options.mode === 'single' ? ordered.slice(0, 1) : ordered;
  const skipped = preflight(options, selected);
  const timeoutMs = safeTimeout(options.timeoutMs);
  const outcomes: SpecialistOutcome[] = [];

  if (options.mode === 'parallel') {
    const runnable = selected.filter(s => !skipped.has(s.id));
    const results = await Promise.all(runnable.map(s => invokeOne(
      s, options.prompt, specialistInstruction(s.id, 'parallel'),
      options.taskId, timeoutMs, options.signal,
    )));
    outcomes.push(...selected.map(s => skipped.get(s.id) ??
      results.find(result => result.specialist === s.id)!));
  } else {
    const first = selected[0];
    if (first) {
      const firstResult = skipped.get(first.id) ?? await invokeOne(
        first, options.prompt, specialistInstruction(first.id, options.mode),
        options.taskId, timeoutMs, options.signal,
      );
      outcomes.push(firstResult);
      if (options.mode === 'review') {
        const reviewer = selected[1];
        if (reviewer) {
          if (skipped.has(reviewer.id)) outcomes.push(skipped.get(reviewer.id)!);
          else if (firstResult.status !== 'success' || !firstResult.response) {
            outcomes.push(failure(reviewer, 'unavailable'));
          } else {
            const reviewPrompt = [
              options.prompt,
              '\n\n--- DRAFT TO REVIEW ---\n',
              firstResult.response.text,
            ].join('');
            outcomes.push(await invokeOne(
              reviewer, reviewPrompt, specialistInstruction(reviewer.id, 'review'),
              options.taskId, timeoutMs, options.signal,
            ));
          }
        }
      }
    }
  }

  const orderedOutcomes = [...outcomes].sort((a, b) =>
    a.specialist === primaryId ? -1 : b.specialist === primaryId ? 1 : 0);
  const successful = orderedOutcomes.filter(o => o.status === 'success');
  const synthesisController = new AbortController();
  if (options.signal?.aborted) synthesisController.abort();
  let abortListener: (() => void) | undefined;
  if (options.signal) {
    abortListener = () => synthesisController.abort();
    options.signal.addEventListener('abort', abortListener, { once: true });
  }
  try {
    const finalText = await options.synthesize({
      prompt: options.prompt,
      mode: options.mode,
      outcomes: orderedOutcomes,
      signal: synthesisController.signal,
    });
    if (typeof finalText !== 'string' || !finalText.trim()) {
      throw new Error('DIWATA synthesis returned an empty response');
    }
    return {
      mode: options.mode,
      outcomes: orderedOutcomes,
      finalText,
      partial: successful.length < selected.length,
    };
  } catch (error) {
    return {
      mode: options.mode,
      outcomes: orderedOutcomes,
      finalText: 'DIWATA could not safely synthesize the specialist responses. Review the individual results or retry.',
      partial: true,
      synthesisError: options.signal?.aborted ? 'cancelled' : 'failed',
    };
  } finally {
    if (abortListener && options.signal) {
      options.signal.removeEventListener('abort', abortListener);
    }
  }
}
