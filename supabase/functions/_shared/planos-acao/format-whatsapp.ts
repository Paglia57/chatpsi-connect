import type { PlanSearchResponse } from './contracts.ts';

export function formatPlanosForWhatsApp(response: PlanSearchResponse, displayName?: string): string {
  if (response.status === 'no_match' || response.results.length === 0) {
    return response.message ?? 'Não encontrei um plano de ação para esse tema. Tente descrever de outro jeito.';
  }

  const count = response.results.length;
  const subject = count === 1 ? '1 plano de ação' : `${count} planos de ação`;
  const greeting = displayName?.trim()
    ? `${displayName.trim()}, encontrei ${subject}:`
    : `Encontrei ${subject}:`;
  const items = response.results.map((plan, index) => {
    const summary = plan.summary ? `\n${plan.summary}` : '';
    return `*${index + 1}. ${plan.title}*${summary}\n${plan.url}`;
  });

  return `${greeting}\n\n${items.join('\n\n')}`;
}
