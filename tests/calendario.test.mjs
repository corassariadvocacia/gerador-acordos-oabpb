import test from 'node:test';
import assert from 'node:assert/strict';
import { vencimentosMensais, diasEntre } from '../src/lib/calendario.js';

test('mantem o mesmo dia em todos os meses', () => {
  assert.deepEqual(vencimentosMensais('2026-04-06', 6), [
    '2026-04-06', '2026-05-06', '2026-06-06',
    '2026-07-06', '2026-08-06', '2026-09-06'
  ]);
});

test('usa o ultimo dia quando o mes nao tem o dia e volta ao dia original', () => {
  assert.deepEqual(vencimentosMensais('2026-01-31', 4), [
    '2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30'
  ]);
});

test('atravessa a virada do ano', () => {
  assert.deepEqual(vencimentosMensais('2026-11-10', 3), [
    '2026-11-10', '2026-12-10', '2027-01-10'
  ]);
});

test('conta dias entre duas datas', () => {
  assert.equal(diasEntre('2026-04-06', '2026-04-16'), 10);
});
