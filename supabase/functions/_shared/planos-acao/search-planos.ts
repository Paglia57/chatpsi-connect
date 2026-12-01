import {
  type EmbeddingProvider,
  type PlanResult,
  PlanSearchError,
  type PlanSearchOutcome,
  type PlanSearchRepository,
  type PlanSearchChannel,
} from './contracts.ts';
import { normalizePlanQuery } from './normalize-query.ts';

export { PlanSearchError } from './contracts.ts';

const DEFAULT_THRESHOLD = 0.35;
const MAX_RESULTS = 3;
const MAX_SEARCHES_PER_HOUR = 30;
const MAX_SEARCHES_PER_DAY = 100;
const EXPECTED_VECTOR_SIZE = 1536;
const NO_MATCH_MESSAGE =
  'Não encontrei um plano de ação para esse tema. Tente descrever de outro jeito, por exemplo o foco terapêutico, a queixa ou a faixa etária.';

export interface SearchPlanosInput {
  requestId: string;
  userId: string;
  channel: PlanSearchChannel;
  query: string;
}

export interface SearchPlanosDependencies {
  repository: PlanSearchRepository;
  embeddingProvider: EmbeddingProvider;
  threshold?: number;
}

function isValidPublicUrl(value: string | null): value is string {
  if (!value) return false;
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

export async function searchPlanosDeAcao(
  input: SearchPlanosInput,
  dependencies: SearchPlanosDependencies,
): Promise<PlanSearchOutcome> {
  const startedAt = Date.now();
  const query = normalizePlanQuery(input.query);
  const { repository, embeddingProvider } = dependencies;

  const cached = await repository.findByRequestId(input.channel, input.requestId, input.userId);
  if (cached) return cached;

  await repository.purgeExpiredHistory?.();

  const usage = await repository.countUserSearches(input.userId);
  if (usage.lastHour >= MAX_SEARCHES_PER_HOUR || usage.lastDay >= MAX_SEARCHES_PER_DAY) {
    throw new PlanSearchError(
      'rate_limited',
      'Muitas buscas em pouco tempo. Aguarde alguns minutos e tente novamente.',
      429,
    );
  }

  const activePlans = await repository.countActivePlans();
  if (activePlans === 0) {
    throw new PlanSearchError(
      'catalog_unavailable',
      'O catálogo de planos de ação está temporariamente indisponível.',
      503,
    );
  }

  try {
    const embedding = await embeddingProvider.embed(query);
    if (embedding.vector.length !== EXPECTED_VECTOR_SIZE) {
      throw new Error(`Embedding com ${embedding.vector.length} dimensões; esperado ${EXPECTED_VECTOR_SIZE}.`);
    }

    const matches = await repository.matchPlans(
      embedding.vector,
      dependencies.threshold ?? DEFAULT_THRESHOLD,
      MAX_RESULTS,
    );
    const results: PlanResult[] = matches
      .filter((item) => Boolean(item.titulo?.trim()) && isValidPublicUrl(item.link))
      .slice(0, MAX_RESULTS)
      .map((item) => ({
        id: item.id,
        title: item.titulo!.trim(),
        summary: item.resumo?.trim() ?? '',
        url: item.link!,
      }));
    const latencyMs = Date.now() - startedAt;
    const response: PlanSearchOutcome = {
      request_id: input.requestId,
      status: results.length > 0 ? 'ok' : 'no_match',
      results,
      ...(results.length === 0 ? { message: NO_MATCH_MESSAGE } : {}),
      metadata: {
        embeddingModel: embeddingProvider.model,
        inputTokens: embedding.inputTokens,
        latencyMs,
      },
    };

    await repository.saveHistory({
      requestId: input.requestId,
      userId: input.userId,
      channel: input.channel,
      inputText: query,
      status: response.status,
      resultIds: results.map((item) => item.id),
      response: {
        request_id: response.request_id,
        status: response.status,
        results: response.results,
        message: response.message,
      },
      httpStatus: 200,
      latencyMs,
      embeddingModel: embeddingProvider.model,
    });
    await repository.recordMetric({
      channel: input.channel,
      status: response.status,
      latencyMs,
      inputTokens: embedding.inputTokens,
    }).catch(() => undefined);
    return response;
  } catch (error) {
    if (error instanceof PlanSearchError) throw error;
    await repository.recordMetric({
      channel: input.channel,
      status: 'error',
      latencyMs: Date.now() - startedAt,
    }).catch(() => undefined);
    throw new PlanSearchError(
      'search_failed',
      'Não foi possível buscar os planos de ação agora.',
      502,
    );
  }
}
