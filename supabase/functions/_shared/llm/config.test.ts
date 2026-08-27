import assert from 'node:assert/strict';
import test from 'node:test';

import { resolveBackend } from './config.ts';

test('usa Responses quando a configuração está ausente', () => {
  assert.equal(resolveBackend(undefined), 'responses');
});

test('impede reativar o backend Assistants já desligado', () => {
  assert.equal(resolveBackend('assistants'), 'responses');
});

test('aceita explicitamente Responses', () => {
  assert.equal(resolveBackend('responses'), 'responses');
});
