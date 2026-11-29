import test from 'node:test';
import assert from 'node:assert/strict';
import { montarCondicoesFinanceiras } from '../src/lib/condicoes.js';

test('honorarios e custas saem do valor principal por percentual', () => {
  const { condicoes, valorHonorarios, valorCustas } = montarCondicoesFinanceiras({
    valorPrincipal: 10000,
    principal: { meio: 'boleto', parcelas: 10, primeiroVencimento: '2026-09-16' }
  });
  assert.equal(valorHonorarios, 1000);
  assert.equal(valorCustas, 50);
  assert.equal(condicoes.length, 2);
  assert.equal(condicoes[0].tipo, 'principal');
  assert.equal(condicoes[0].valor, 10000);
  assert.equal(condicoes[1].tipo, 'taxas');
  assert.equal(condicoes[1].valor, 1050);
  assert.equal(condicoes[1].percentualAplicado, 10);
  assert.equal(condicoes[1].detalhe.custas, 50);
});

test('percentual de honorarios pode ser alterado', () => {
  const { valorHonorarios } = montarCondicoesFinanceiras({
    valorPrincipal: 5990.67,
    percentualHonorarios: 15,
    principal: { primeiroVencimento: '2026-09-16' }
  });
  assert.equal(valorHonorarios, 898.6);
});

test('verba marcada como nao aplicavel sai do plano', () => {
  const { condicoes } = montarCondicoesFinanceiras({
    valorPrincipal: 1000,
    taxas: { naoSeAplica: true },
    principal: { primeiroVencimento: '2026-09-16' }
  });
  assert.equal(condicoes.length, 1);
  assert.equal(condicoes[0].tipo, 'principal');
});

test('taxas herdam o meio e o vencimento do principal', () => {
  const { condicoes } = montarCondicoesFinanceiras({
    valorPrincipal: 2000,
    principal: { meio: 'cartao', parcelas: 4, primeiroVencimento: '2026-10-05' }
  });
  assert.equal(condicoes[1].meio, 'cartao');
  assert.equal(condicoes[1].primeiroVencimento, '2026-10-05');
});

test('valor das custas pode ser informado manualmente', () => {
  const { condicoes, valorCustas } = montarCondicoesFinanceiras({
    valorPrincipal: 10000,
    valorCustasInformado: 29.95,
    principal: { primeiroVencimento: '2026-09-16' }
  });
  assert.equal(valorCustas, 29.95);
  assert.equal(condicoes[1].valor, 1029.95);
  assert.equal(condicoes[1].detalhe.percentualCustas, 0.5);
});

test('valor dos honorarios pode ser informado manualmente', () => {
  const { condicoes } = montarCondicoesFinanceiras({
    valorPrincipal: 10000,
    valorHonorariosInformado: 599.07,
    principal: { primeiroVencimento: '2026-09-16' }
  });
  assert.equal(condicoes[1].detalhe.honorarios, 599.07);
});
