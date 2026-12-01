export interface PlanoResult {
  id: string;
  title: string;
  summary: string;
  url: string;
}

export interface PlanoSearchResponse {
  request_id: string;
  status: 'ok' | 'no_match';
  results: PlanoResult[];
  message?: string;
}

export function asPlanoSearchResponse(value: unknown): PlanoSearchResponse | null {
  if (!value || typeof value !== 'object') return null;
  const candidate = value as Partial<PlanoSearchResponse>;
  if (
    typeof candidate.request_id !== 'string' ||
    (candidate.status !== 'ok' && candidate.status !== 'no_match') ||
    !Array.isArray(candidate.results)
  ) return null;
  return candidate as PlanoSearchResponse;
}
