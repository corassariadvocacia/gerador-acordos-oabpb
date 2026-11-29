import test from 'node:test';
import assert from 'node:assert/strict';
import { montarPlanoCondicao, montarPlanoAcordo } from '../src/lib/planoPagamento.js';

test('divide igualmente e ajusta os centavos na ultima parcela', () => {
  const plano = montarPlanoCondicao({
    tipo: 'principal', meio: 'boleto', valor: 5990.67, parcelas: 6,
    primeiroVencimento: '2026-01-22'
  });
  assert.equal(plano.parcelas.length, 6);
  assert.equal(plano.parcelas[0].valor, 998.44);
  assert.equal(plano.parcelas[5].valor, 998.47);
  const soma = plano.parcelas.reduce((t, p) => t + p.valor, 0);
  assert.equal(Math.round(soma * 100) / 100, 5990.67);
  assert.equal(plano.parcelas[0].vencimento, '2026-01-22');
  assert.equal(plano.parcelas[5].vencimento, '2026-06-22');
});

test('boleto unico gera uma parcela so', () => {
  const plano = montarPlanoCondicao({
    tipo: 'principal', meio: 'boleto', valor: 7554.95, parcelas: 1,
    primeiroVencimento: '2026-09-30'
  });
  assert.equal(plano.parcelas.length, 1);
  assert.equal(plano.parcelas[0].valor, 7554.95);
});

test('entrada e descontada do saldo parcelado', () => {
  const plano = montarPlanoCondicao({
    tipo: 'principal', meio: 'boleto', valor: 7382.92, parcelas: 6,
    primeiroVencimento: '2026-09-05', temEntrada: true,
    valorEntrada: 2000, vencimentoEntrada: '2026-05-25'
  });
  assert.equal(plano.parcelas.length, 7);
  assert.equal(plano.parcelas[0].tipoParcela, 'entrada');
  assert.equal(plano.parcelas[0].valor, 2000);
  assert.equal(plano.parcelas[0].vencimento, '2026-05-25');
  assert.equal(plano.parcelas[1].valor, 897.15);
  assert.equal(plano.parcelas[6].valor, 897.17);
  const soma = plano.parcelas.reduce((t, p) => t + p.valor, 0);
  assert.equal(Math.round(soma * 100) / 100, 7382.92);
});

test('pagamento combinado preserva a forma de cada meio', () => {
  const acordo = montarPlanoAcordo([
    { tipo: 'principal', bloco: 1, meio: 'boleto', valor: 5075.77, parcelas: 6, primeiroVencimento: '2026-04-06' },
    { tipo: 'principal', bloco: 2, meio: 'cartao', valor: 5204.6, parcelas: 10, primeiroVencimento: '2026-04-06' },
    { tipo: 'honorarios', meio: 'boleto', valor: 1028.04, parcelas: 1, primeiroVencimento: '2026-04-15' },
    { tipo: 'custas', meio: 'boleto', valor: 51.77, parcelas: 1, primeiroVencimento: '2026-04-15' }
  ]);
  assert.equal(acordo.condicoes.length, 4);
  assert.equal(acordo.condicoes[0].parcelas.length, 6);
  assert.equal(acordo.condicoes[1].parcelas.length, 10);
  // 5075,77 + 5204,60 + 1028,04 + 51,77 = 11360,18
  assert.equal(acordo.totalGeral, 11360.18);
});

// A planilha devolve datas como objeto Date; sem normalizacao o calendario
// silenciosamente virava NaN no documento gerado. O modulo precisa falhar alto.
test('recusa vencimento fora do formato ISO', () => {
  assert.throws(
    () =>
      montarPlanoCondicao({
        tipo: 'principal', meio: 'boleto', valor: 100, parcelas: 2,
        primeiroVencimento: new Date('2026-04-06')
      }),
    /VENCIMENTO_INVALIDO/
  );
});
