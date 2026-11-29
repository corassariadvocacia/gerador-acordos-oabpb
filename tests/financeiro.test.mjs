import test from 'node:test';
import assert from 'node:assert/strict';
import { calcularHonorarios, calcularCustas, validarPartesDoPrincipal } from '../src/lib/financeiro.js';

test('honorarios sao 10 por cento do principal por padrao', () => {
  assert.equal(calcularHonorarios(5990.67, 10), 599.07);
  assert.equal(calcularHonorarios(5989.25, 10), 598.93);
});

test('custas sao 0,5 por cento do valor da CDA original', () => {
  assert.equal(calcularCustas(2300.28, 0.5), 11.5);
  assert.equal(calcularCustas(2762.73, 0.5), 13.81);
  assert.equal(calcularCustas(5990.67, 0.5), 29.95);
});

test('honorarios mais custas fecham 10,5 por cento quando a CDA iguala o principal', () => {
  const principal = 5990.67;
  const total = calcularHonorarios(principal, 10) + calcularCustas(principal, 0.5);
  assert.equal(Math.round(total * 100) / 100, 629.02);
});

test('a soma das partes do principal precisa fechar com o principal', () => {
  const ok = validarPartesDoPrincipal([{ valor: 5075.77 }, { valor: 5204.6 }], 10280.37);
  assert.equal(ok.ok, true);
  assert.equal(ok.diferenca, 0);

  const ruim = validarPartesDoPrincipal([{ valor: 2000 }], 3000);
  assert.equal(ruim.ok, false);
  assert.equal(ruim.diferenca, 1000);
});
