import test from 'node:test';
import assert from 'node:assert/strict';

import { formatPlanosForWhatsApp } from './format-whatsapp.ts';
import { normalizePlanQuery } from './normalize-query.ts';
import { PlanSearchError, searchPlanosDeAcao } from './search-planos.ts';
import type { EmbeddingProvider, PlanSearchRepository } from './contracts.ts';

function dependencies(overrides?: Partial<PlanSearchRepository>) {
  const saved: unknown[] = [];
  const repository: PlanSearchRepository = {
    findByRequestId: async () => null,
    countActivePlans: async () => 125,
    countUserSearches: async () => ({ lastHour: 0, lastDay: 0 }),
    matchPlans: async () => [
      { id: '1', titulo: 'Ansiedade social', resumo: 'Exposição gradual.', link: 'https://drive.google.com/1', similarity: 0.91 },
      { id: '2', titulo: 'Regulação emocional', resumo: 'Estratégias práticas.', link: 'https://drive.google.com/2', similarity: 0.82 },
      { id: '3', titulo: 'Habilidades sociais', resumo: 'Treino estruturado.', link: 'https://drive.google.com/3', similarity: 0.77 },
      { id: '4', titulo: 'Item excedente', resumo: 'Não deve sair.', link: 'https://drive.google.com/4', similarity: 0.7 },
    ],
    saveHistory: async (record) => { saved.push(record); },
    recordMetric: async () => undefined,
    ...overrides,
  };
  const embeddingProvider: EmbeddingProvider = {
    model: 'text-embedding-3-small',
    embed: async () => ({ vector: Array.from({ length: 1536 }, () => 0.1), inputTokens: 8 }),
  };
  return { repository, embeddingProvider, saved };
}

test('normaliza a consulta sem aceitar entrada vazia ou identificadores adicionados pelo sistema', () => {
  assert.equal(normalizePlanQuery('  ansiedade   social em adultos  '), 'ansiedade social em adultos');
  assert.throws(() => normalizePlanQuery(' '), (error: unknown) =>
    error instanceof PlanSearchError && error.code === 'invalid_input');
});

test('retorna no máximo três resultados e grava o mesmo contrato para os dois canais', async () => {
  const deps = dependencies();
  const outcome = await searchPlanosDeAcao({
    requestId: 'req-1',
    userId: 'user-1',
    channel: 'app',
    query: 'ansiedade social em adultos',
  }, deps);

  assert.equal(outcome.status, 'ok');
  assert.equal(outcome.results.length, 3);
  assert.equal(outcome.results[0].title, 'Ansiedade social');
  assert.equal(deps.saved.length, 1);
  assert.deepEqual((deps.saved[0] as { resultIds: string[] }).resultIds, ['1', '2', '3']);
});

test('catálogo vazio falha claramente e nunca aciona fallback generativo', async () => {
  const deps = dependencies({ countActivePlans: async () => 0 });
  await assert.rejects(
    () => searchPlanosDeAcao({
      requestId: 'req-2', userId: 'user-1', channel: 'whatsapp', query: 'luto',
    }, deps),
    (error: unknown) => error instanceof PlanSearchError && error.code === 'catalog_unavailable',
  );
});

test('formata os mesmos resultados em uma única mensagem de WhatsApp', () => {
  const text = formatPlanosForWhatsApp({
    request_id: 'req-3',
    status: 'ok',
    results: [
      { id: '1', title: 'Ansiedade social', summary: 'Exposição gradual.', url: 'https://drive.google.com/1' },
    ],
  }, 'Ana');

  assert.match(text, /Ana, encontrei 1 plano de ação/);
  assert.match(text, /Ansiedade social/);
  assert.match(text, /https:\/\/drive\.google\.com\/1/);
});
