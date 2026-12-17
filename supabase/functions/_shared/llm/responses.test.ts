import assert from 'node:assert/strict';
import test from 'node:test';

import { chatStreamViaResponses, chatViaOpenAIResponses } from './responses.ts';

// Apenas a fronteira HTTP é simulada; usamos os adaptadores reais do gateway.
Object.defineProperty(globalThis, 'Deno', {
  configurable: true,
  value: { env: { get: () => 'test-only-key' } },
});

test('Luna mantém modelo, instruções e resultados no ciclo de ferramentas', async (t) => {
  const requests: Record<string, unknown>[] = [];
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    requests.push(JSON.parse(String(init.body)));
    return Response.json(requests.length === 1 ? {
      id: 'resp_first',
      output: [{ type: 'function_call', call_id: 'call_plan', name: 'plano_de_acao', arguments: '{"tema":"teste"}' }],
    } : {
      id: 'resp_final',
      output: [{ type: 'message', content: [{ type: 'output_text', text: 'Material encontrado.' }] }],
      usage: { input_tokens: 10, output_tokens: 5, total_tokens: 15 },
    });
  });

  const result = await chatViaOpenAIResponses({
    task: 'clinico', userText: 'Busque um material de teste.', threadId: 'resp_previous',
    tools: [{
      name: 'plano_de_acao',
      parameters: { type: 'object', properties: { tema: { type: 'string' } } },
      handler: async (args) => { assert.equal(args.tema, 'teste'); return 'Material de teste'; },
    }],
  }, { model: 'gpt-6-luna', instructions: 'Use somente materiais retornados pela ferramenta.' });

  assert.equal(requests.length, 2);
  for (const body of requests) {
    assert.equal(body.model, 'gpt-6-luna');
    assert.deepEqual(body.reasoning, { effort: 'none' });
    assert.equal(body.reasoning_effort, undefined);
    assert.equal(body.instructions, 'Use somente materiais retornados pela ferramenta.');
  }
  assert.equal(requests[0].previous_response_id, 'resp_previous');
  assert.equal(requests[1].previous_response_id, 'resp_first');
  assert.deepEqual(requests[1].input, [{ type: 'function_call_output', call_id: 'call_plan', output: 'Material de teste' }]);
  assert.equal(result.text, 'Material encontrado.');
  assert.equal(result.threadId, 'resp_final');
  assert.deepEqual(result.usage, { prompt: 10, completion: 5, total: 15 });
});

test('stream Luna mantém o SSE esperado pelo app e persiste o response id', async (t) => {
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    assert.equal(body.model, 'gpt-6-luna');
    assert.deepEqual(body.reasoning, { effort: 'none' });
    assert.equal(body.stream, true);
    assert.equal(body.previous_response_id, undefined);
    const events = [
      { type: 'response.created', response: { id: 'resp_stream' } },
      { type: 'response.output_text.delta', delta: 'EVOLUÇÃO' },
      { type: 'response.completed', response: { id: 'resp_stream', usage: { input_tokens: 2, output_tokens: 1, total_tokens: 3 } } },
    ];
    return new Response(events.map(event => `data: ${JSON.stringify(event)}\n\n`).join(''));
  });
  let savedId = '';
  const stream = await chatStreamViaResponses(
    { task: 'evolution', userText: 'Exemplo sintético.', threadId: 'thread_legacy' },
    { model: 'gpt-6-luna', instructions: 'Retorne o exemplo.' },
    (id, usage) => { savedId = id; assert.equal(usage?.total, 3); },
  );
  const output = await new Response(stream).text();
  assert.match(output, /"choices":\[\{"delta":\{"content":"EVOLUÇÃO"\}\}\]/);
  assert.ok(output.endsWith('data: [DONE]\n\n'));
  assert.equal(savedId, 'resp_stream');
});
