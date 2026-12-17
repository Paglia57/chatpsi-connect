import assert from 'node:assert/strict';
import test from 'node:test';

import { chatModelOptions, defaultModel, resolveBackend, responsesModelOptions } from './config.ts';

test('usa Responses quando a configuração está ausente', () => {
  assert.equal(resolveBackend(undefined), 'responses');
});

test('impede reativar o backend Assistants já desligado', () => {
  assert.equal(resolveBackend('assistants'), 'responses');
});

test('aceita explicitamente Responses', () => {
  assert.equal(resolveBackend('responses'), 'responses');
});

test('configuração do Luna e rollback respeitam o contrato de cada endpoint', (t) => {
  let override: string | undefined;
  const original = Object.getOwnPropertyDescriptor(globalThis, 'Deno');
  Object.defineProperty(globalThis, 'Deno', {
    configurable: true,
    value: { env: { get: () => override } },
  });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'Deno', original);
    else Reflect.deleteProperty(globalThis, 'Deno');
  });

  assert.equal(defaultModel(), 'gpt-6-luna');
  assert.deepEqual(chatModelOptions(), { model: 'gpt-6-luna', reasoning_effort: 'none' });
  assert.deepEqual(responsesModelOptions(), { model: 'gpt-6-luna', reasoning: { effort: 'none' } });
  override = '  ';
  assert.equal(defaultModel(), 'gpt-6-luna');
  override = ' gpt-4.1-mini ';
  assert.deepEqual(chatModelOptions(), { model: 'gpt-4.1-mini' });
  assert.deepEqual(responsesModelOptions(), { model: 'gpt-4.1-mini' });
  assert.deepEqual(chatModelOptions('gpt-6-luna'), { model: 'gpt-6-luna', reasoning_effort: 'none' });
});
