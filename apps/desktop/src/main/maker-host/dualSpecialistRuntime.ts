/**
 * Desktop transport adapters for DIWATA's DeepSeek + Kimi coordinator.
 *
 * Reuses the existing one-shot provider dispatcher so credentials, endpoint
 * selection, route-disable checks, timeout handling, and usage attribution
 * stay inside the established provider runtime. No second HTTP stack or
 * credential store is introduced.
 */
import {
  DIWATA_SPECIALIST_MODELS,
  runDualSpecialist,
  type DualSpecialistOptions,
  type DualSpecialistResult,
  type SpecialistAdapter,
  type SpecialistRequest,
  type SpecialistResponse,
} from '@cindy/model-providers';
import { requestExplicitUtilityText } from '../utility-model/oneShotCandidates.js';

function createAdapter(
  id: 'deepseek' | 'kimi',
  providerId: string,
  modelId: string,
): SpecialistAdapter {
  return {
    id,
    providerId,
    modelId,
    enabled: true,
    maxOutputTokens: 4_096,
    async invoke(request: SpecialistRequest): Promise<SpecialistResponse> {
      if (request.signal.aborted) throw new Error('Specialist request cancelled');
      const result = await requestExplicitUtilityText(
        request.prompt,
        {
          providerId,
          agentKind: 'codex',
          model: modelId,
          systemPrompt: request.instruction,
          maxTokens: request.maxOutputTokens,
          timeoutMs: 45_000,
          signal: request.signal,
          source: 'diwata-dual-specialist',
          ...(request.taskId ? { sessionId: request.taskId } : {}),
          disableReasoning: false,
        },
      );
      if (!result.ok) {
        const reason = result.reason;
        throw new Error(`DIWATA specialist ${id} request failed: ${reason}`);
      }
      return {
        text: result.text,
      };
    },
  };
}

/**
 * Returns adapters wired to DIWATA's existing authenticated provider
 * dispatcher. The caller still decides whether to invoke them and must
 * provide the central synthesis callback to runDualSpecialist.
 */
export function createDiwataSpecialistAdapters(): readonly SpecialistAdapter[] {
  return [
    createAdapter(
      'deepseek',
      DIWATA_SPECIALIST_MODELS.deepseek.providerId,
      DIWATA_SPECIALIST_MODELS.deepseek.modelId,
    ),
    createAdapter(
      'kimi',
      DIWATA_SPECIALIST_MODELS.kimi.providerId,
      DIWATA_SPECIALIST_MODELS.kimi.modelId,
    ),
  ];
}


/**
 * Runs DIWATA's specialist pair through the existing authenticated desktop
 * provider runtime. The caller must supply DIWATA's central synthesis function;
 * this wrapper never lets either specialist become the user-facing authority.
 */
export function runDiwataSpecialists(
  options: Omit<DualSpecialistOptions, 'specialists'>,
): Promise<DualSpecialistResult> {
  return runDualSpecialist({
    ...options,
    specialists: createDiwataSpecialistAdapters(),
  });
}
