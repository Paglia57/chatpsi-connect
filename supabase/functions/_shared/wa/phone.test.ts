import assert from 'node:assert/strict';
import test from 'node:test';

import { candidatesFor } from './phone.ts';

test('gera a variante brasileira com o nono dígito para o número recebido pela Meta', () => {
  assert.ok(candidatesFor('553291043953').includes('5532991043953'));
  assert.ok(candidatesFor('553291043953').includes('+5532991043953'));
});

test('gera a variante sem o nono dígito a partir do E.164 atual', () => {
  assert.ok(candidatesFor('+55 32 99104-3953').includes('553291043953'));
});

test('não transforma telefone fixo brasileiro em celular', () => {
  assert.deepEqual(candidatesFor('551132345678').sort(), ['+551132345678', '551132345678'].sort());
});

test('aceita móvel antigo iniciado por 8', () => {
  assert.ok(candidatesFor('553288765432').includes('5532988765432'));
});
