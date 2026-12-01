import { PlanSearchError } from './contracts.ts';

const MAX_QUERY_LENGTH = 1000;

export function normalizePlanQuery(value: string): string {
  const normalized = (value ?? '').replace(/\s+/g, ' ').trim();
  if (normalized.length < 2) {
    throw new PlanSearchError('invalid_input', 'Informe um tema com pelo menos 2 caracteres.', 400);
  }
  if (normalized.length > MAX_QUERY_LENGTH) {
    throw new PlanSearchError(
      'invalid_input',
      `O tema deve ter no máximo ${MAX_QUERY_LENGTH} caracteres.`,
      400,
    );
  }
  return normalized;
}
