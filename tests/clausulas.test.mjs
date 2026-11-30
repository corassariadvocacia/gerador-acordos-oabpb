import test from 'node:test';
import assert from 'node:assert/strict';
import { montarClausulas, clausulaTerceira } from '../src/lib/clausulas.js';

const acordoBase = {
  nomeExecutado: 'MARIA EXEMPLO DA SILVA',
  valorPrincipal: 5990.67,
  dataAssinatura: '2026-01-22',
  exercicios: [
    { ano: 2020, bloco: 1, rotulo: 'anuidades de 2020 a 2024' }
  ],
  condicoes: [
    { tipo: 'principal', meio: 'boleto', valor: 5990.67, parcelas: 6, primeiroVencimento: '2026-01-22' },
    { tipo: 'honorarios', meio: 'boleto', valor: 599.07, parcelas: 1, primeiroVencimento: '2026-01-22' },
    { tipo: 'custas', meio: 'boleto', valor: 29.95, parcelas: 1, primeiroVencimento: '2026-01-22' }
  ],
  desfecho: 'parcelamento_boletos'
};

test('a primeira clausula traz numeral e extenso coerentes', () => {
  const { primeira } = montarClausulas(acordoBase);
  assert.ok(primeira.includes('R$ 5.990,67'));
  assert.ok(primeira.includes('cinco mil, novecentos e noventa reais e sessenta e sete centavos'));
  assert.ok(primeira.includes('anuidades de 2020 a 2024'));
});

test('a segunda clausula descreve cada condicao com o seu meio', () => {
  const { segunda } = montarClausulas(acordoBase);
  assert.ok(segunda.includes('6 (seis) parcelas'));
  assert.ok(segunda.includes('boleto bancário'));
  assert.ok(segunda.includes('honorários'));
  assert.ok(segunda.includes('custas'));
  assert.ok(segunda.includes('22/01/2026'));
});

// A redacao natural do documento coloca quantidade e valor da parcela antes do
// meio ("em 10 (dez) parcelas ... por meio de cartao de credito"), como nos
// acordos do acervo. O teste confere os dois fatos separadamente.
test('pagamento combinado aparece com a forma propria de cada meio', () => {
  const { segunda } = montarClausulas({
    ...acordoBase,
    valorPrincipal: 10280.37,
    condicoes: [
      { tipo: 'principal', bloco: 1, meio: 'boleto', valor: 5075.77, parcelas: 6, primeiroVencimento: '2026-04-06' },
      { tipo: 'principal', bloco: 2, meio: 'cartao', valor: 5204.6, parcelas: 10, primeiroVencimento: '2026-04-06' },
      { tipo: 'honorarios', meio: 'boleto', valor: 1028.04, parcelas: 1, primeiroVencimento: '2026-04-15' },
      { tipo: 'custas', meio: 'boleto', valor: 51.77, parcelas: 1, primeiroVencimento: '2026-04-15' }
    ]
  });
  assert.ok(segunda.includes('por meio de boleto bancário'));
  assert.ok(segunda.includes('cartão de crédito'));
  assert.ok(segunda.includes('10 (dez) parcelas'));
  assert.ok(segunda.includes('referente ao bloco 2'));
});

test('a terceira clausula muda com o desfecho', () => {
  const porParcelamento = clausulaTerceira('parcelamento_boletos');
  const porSuspensao = clausulaTerceira('suspensao_pagamento');
  assert.ok(porParcelamento.includes('HOMOLOGAÇÃO DO ACORDO'));
  assert.notEqual(porParcelamento, porSuspensao);
});

// 30/11/2026 (titular): cartao pede extincao com a transacao aprovada; boletos, com a confirmacao interna da OAB/PB
test('a terceira clausula segue a regra de cartao e da confirmacao interna', () => {
  const cartao = clausulaTerceira('adimplemento_cartao');
  assert.ok(cartao.includes('aprovada a transação no cartão de crédito'));
  assert.ok(cartao.includes('extinção da execução'));
  for (const d of ['adimplemento_cartao', 'pagamento_boleto', 'pagamento_boleto_unico', 'suspensao_pagamento']) {
    const t = clausulaTerceira(d);
    assert.ok(!t.includes('comprovação do pagamento'), d);
    assert.ok(t.includes('dispensada a juntada de comprovante'), d);
  }
  assert.ok(clausulaTerceira('pagamento_boleto').includes('confirmado o pagamento pela parte Exequente'));
  assert.ok(clausulaTerceira('suspensao_pagamento').includes('SUSPENSÃO'));
});

// Os acordos reais do acervo sao acentuados. Texto juridico sem acento
// ("CLAUSULA", "divida") deprecia o documento e ja saiu assim em producao.
test('as clausulas saem com acentuacao correta', () => {
  const { primeira, segunda, terceira } = montarClausulas(acordoBase);
  assert.ok(primeira.startsWith('CLÁUSULA PRIMEIRA:'));
  assert.ok(segunda.startsWith('CLÁUSULA SEGUNDA:'));
  assert.ok(terceira.startsWith('CLÁUSULA TERCEIRA:'));
  assert.ok(primeira.includes('líquida, certa e exigível'));
  assert.ok(primeira.includes('Certidão de Dívida Ativa'));
  assert.ok(segunda.includes('será adimplido'));
  for (const texto of [primeira, segunda, terceira]) {
    assert.ok(!/\bCLAUSULA\b/.test(texto), `clausula sem acento: ${texto.slice(0, 40)}`);
    assert.ok(!/\bdivida\b/.test(texto), `"divida" sem acento em: ${texto.slice(0, 40)}`);
    assert.ok(!/\bexecucao\b/.test(texto), `"execucao" sem acento em: ${texto.slice(0, 40)}`);
  }
});

test('a segunda clausula informa o dia de vencimento mensal', () => {
  const { segunda } = montarClausulas(acordoBase);
  assert.ok(segunda.includes('com vencimento no dia 22 de cada mês'));
  assert.ok(segunda.includes('iniciando-se em 22/01/2026'));
});

test('honorarios e custas saem juntos no mesmo boleto apartado', () => {
  const { segunda } = montarClausulas(acordoBase);
  assert.ok(segunda.includes('referente a honorários advocatícios e custas/despesas processuais'));
  assert.ok(segunda.includes('R$ 629,02'));
  assert.ok(segunda.includes('seiscentos e vinte e nove reais e dois centavos'));
});

test('divida em dois blocos e confessada separadamente, com extenso proprio', () => {
  const { primeira } = montarClausulas({
    ...acordoBase,
    valorPrincipal: 10280.37,
    exercicios: [
      { ano: 2020, bloco: 1, rotulo: 'anuidades dos exercicios de 2020 a 2024' },
      { ano: 2015, bloco: 2, rotulo: 'anuidades dos exercicios de 2015 a 2019' }
    ],
    condicoes: [
      { tipo: 'principal', bloco: 1, meio: 'boleto', valor: 5075.77, parcelas: 6, primeiroVencimento: '2026-04-06' },
      { tipo: 'principal', bloco: 2, meio: 'cartao', valor: 5204.6, parcelas: 10, primeiroVencimento: '2026-04-06' }
    ]
  });
  assert.ok(primeira.includes('R$ 5.075,77'));
  assert.ok(primeira.includes('cinco mil e setenta e cinco reais e setenta e sete centavos'));
  assert.ok(primeira.includes('R$ 5.204,60'));
  assert.ok(primeira.includes('cinco mil, duzentos e quatro reais e sessenta centavos'));
  assert.ok(primeira.includes('De igual modo'));
  assert.ok(primeira.includes('anuidades dos exercicios de 2015 a 2019'));
});
