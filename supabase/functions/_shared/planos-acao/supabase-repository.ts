import type {
  PlanSearchChannel,
  PlanSearchHistoryRecord,
  PlanSearchMetric,
  PlanSearchOutcome,
  PlanSearchRepository,
  RawPlanMatch,
} from './contracts.ts';

// O cliente chega das Edge Functions e permanece isolado neste adaptador.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SupabaseClient = any;

function assertNoError(error: { message?: string } | null, context: string): void {
  if (error) throw new Error(`${context}: ${error.message ?? 'erro desconhecido'}`);
}

export class SupabasePlanSearchRepository implements PlanSearchRepository {
  constructor(private readonly client: SupabaseClient) {}

  async findByRequestId(
    channel: PlanSearchChannel,
    requestId: string,
    userId: string,
  ): Promise<PlanSearchOutcome | null> {
    const { data, error } = await this.client
      .from('plano_chat_history')
      .select('response_json, latency_ms, embedding_model')
      .eq('channel', channel)
      .eq('request_id', requestId)
      .eq('user_id', userId)
      .maybeSingle();
    assertNoError(error, 'Falha ao consultar idempotência');
    if (!data?.response_json) return null;
    return {
      ...data.response_json,
      metadata: {
        embeddingModel: data.embedding_model ?? 'text-embedding-3-small',
        latencyMs: data.latency_ms ?? 0,
      },
    } as PlanSearchOutcome;
  }

  async countActivePlans(): Promise<number> {
    const { count, error } = await this.client
      .from('planos_de_acao')
      .select('id', { count: 'exact', head: true })
      .eq('ativo', true)
      .not('embedding', 'is', null);
    assertNoError(error, 'Falha ao verificar o catálogo');
    return count ?? 0;
  }

  async countUserSearches(userId: string): Promise<{ lastHour: number; lastDay: number }> {
    const now = Date.now();
    const [hourResult, dayResult] = await Promise.all([
      this.client
        .from('plano_chat_history')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId)
        .gte('created_at', new Date(now - 60 * 60 * 1000).toISOString()),
      this.client
        .from('plano_chat_history')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId)
        .gte('created_at', new Date(now - 24 * 60 * 60 * 1000).toISOString()),
    ]);
    assertNoError(hourResult.error, 'Falha ao verificar limite por hora');
    assertNoError(dayResult.error, 'Falha ao verificar limite diário');
    return { lastHour: hourResult.count ?? 0, lastDay: dayResult.count ?? 0 };
  }

  async matchPlans(vector: number[], threshold: number, count: number): Promise<RawPlanMatch[]> {
    const { data, error } = await this.client.rpc('match_planos_de_acao', {
      query_embedding: vector,
      match_threshold: threshold,
      match_count: count,
    });
    assertNoError(error, 'Falha na busca vetorial');
    return (data ?? []) as RawPlanMatch[];
  }

  async saveHistory(record: PlanSearchHistoryRecord): Promise<void> {
    const { error } = await this.client.from('plano_chat_history').upsert({
      user_id: record.userId,
      input_text: record.inputText,
      http_status: record.httpStatus,
      response_json: record.response,
      error_message: null,
      request_id: record.requestId,
      channel: record.channel,
      status: record.status,
      result_ids: record.resultIds,
      latency_ms: record.latencyMs,
      embedding_model: record.embeddingModel,
      expires_at: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString(),
    }, { onConflict: 'channel,request_id', ignoreDuplicates: true });
    assertNoError(error, 'Falha ao gravar histórico da busca');
  }

  async recordMetric(metric: PlanSearchMetric): Promise<void> {
    const { error } = await this.client.rpc('record_plano_search_metric', {
      p_channel: metric.channel,
      p_status: metric.status,
      p_latency_ms: metric.latencyMs,
      p_input_tokens: metric.inputTokens ?? 0,
    });
    assertNoError(error, 'Falha ao registrar métrica');
  }

  async purgeExpiredHistory(): Promise<void> {
    const { error } = await this.client.rpc('purge_expired_plano_search_history');
    assertNoError(error, 'Falha ao aplicar retenção do histórico');
  }
}
