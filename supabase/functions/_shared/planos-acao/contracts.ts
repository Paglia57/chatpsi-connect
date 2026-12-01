export type PlanSearchChannel = 'app' | 'whatsapp';
export type PlanSearchStatus = 'ok' | 'no_match';

export interface PlanResult {
  id: string;
  title: string;
  summary: string;
  url: string;
}

export interface PlanSearchResponse {
  request_id: string;
  status: PlanSearchStatus;
  results: PlanResult[];
  message?: string;
}

export interface PlanSearchOutcome extends PlanSearchResponse {
  metadata?: {
    embeddingModel: string;
    inputTokens?: number;
    latencyMs: number;
  };
}

export interface RawPlanMatch {
  id: string;
  titulo: string | null;
  resumo: string | null;
  link: string | null;
  similarity: number;
}

export interface PlanSearchHistoryRecord {
  requestId: string;
  userId: string;
  channel: PlanSearchChannel;
  inputText: string;
  status: PlanSearchStatus;
  resultIds: string[];
  response: PlanSearchResponse;
  httpStatus: number;
  latencyMs: number;
  embeddingModel: string;
}

export interface PlanSearchMetric {
  channel: PlanSearchChannel;
  status: PlanSearchStatus | 'error';
  latencyMs: number;
  inputTokens?: number;
}

export interface PlanSearchRepository {
  findByRequestId(channel: PlanSearchChannel, requestId: string, userId: string): Promise<PlanSearchOutcome | null>;
  countActivePlans(): Promise<number>;
  countUserSearches(userId: string): Promise<{ lastHour: number; lastDay: number }>;
  matchPlans(vector: number[], threshold: number, count: number): Promise<RawPlanMatch[]>;
  saveHistory(record: PlanSearchHistoryRecord): Promise<void>;
  recordMetric(metric: PlanSearchMetric): Promise<void>;
  purgeExpiredHistory?(): Promise<void>;
}

export interface EmbeddingProvider {
  model: string;
  embed(text: string): Promise<{ vector: number[]; inputTokens?: number }>;
}

export class PlanSearchError extends Error {
  readonly code: 'invalid_input' | 'rate_limited' | 'catalog_unavailable' | 'search_failed';
  readonly status: number;

  constructor(
    code: 'invalid_input' | 'rate_limited' | 'catalog_unavailable' | 'search_failed',
    message: string,
    status: number,
  ) {
    super(message);
    this.name = 'PlanSearchError';
    this.code = code;
    this.status = status;
  }
}
