import assert from 'node:assert/strict';
import test from 'node:test';

import {
  normalizeEvolutionContent,
  parseEvolutionContent,
} from './evolutionParser.ts';

test('normaliza valores inesperados sem lançar erro durante a transição', () => {
  const unexpectedValues: unknown[] = [null, undefined, {}, [], 42, true];

  for (const value of unexpectedValues) {
    assert.equal(normalizeEvolutionContent(value), '');
    assert.deepEqual(parseEvolutionContent(value), []);
  }
});

test('mantém a evolução textual pronta para renderização', () => {
  const parsed = parseEvolutionContent('EVOLUÇÃO CLÍNICA\nPaciente: A.B.\nTexto da evolução.');

  assert.deepEqual(parsed, [
    { type: 'title', content: 'EVOLUÇÃO CLÍNICA' },
    { type: 'metadata', content: 'Paciente: A.B.' },
    { type: 'text', content: 'Texto da evolução.' },
  ]);
});
