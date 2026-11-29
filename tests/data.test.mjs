import test from 'node:test';
import assert from 'node:assert/strict';
import { dataIso, formatarDataBr } from '../src/lib/data.js';

test('formata data ISO no padrao brasileiro', () => {
  assert.equal(formatarDataBr('2026-04-06'), '06/04/2026');
  assert.equal(formatarDataBr('2026-12-31'), '31/12/2026');
});

test('aceita mes e dia sem zero a esquerda', () => {
  assert.equal(formatarDataBr('2026-4-6'), '06/04/2026');
});

test('entrada incompleta ou em outro formato devolve vazio', () => {
  // Antes desta fonte unica a tela recebia "06/04/2026" de um modulo e
  // "NaN/NaN/NaN" do outro, conforme o caminho da chamada.
  assert.equal(formatarDataBr(''), '');
  assert.equal(formatarDataBr(undefined), '');
  assert.equal(formatarDataBr(null), '');
  assert.equal(formatarDataBr('06/04/2026'), '');
  assert.equal(formatarDataBr('2026-04'), '');
});

test('dataIso converte o Date da planilha e preserva texto', () => {
  assert.equal(dataIso(new Date('2026-04-06T12:00:00Z')), '2026-04-06');
  assert.equal(dataIso('2026-04-06'), '2026-04-06');
  assert.equal(dataIso(''), '');
  assert.equal(dataIso(undefined), '');
});
