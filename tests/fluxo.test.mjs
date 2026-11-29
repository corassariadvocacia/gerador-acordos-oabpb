import test from 'node:test';
import assert from 'node:assert/strict';
import { ETAPAS_FLUXO, acaoDaEtapa, montarChecklist, proximaEtapa } from '../src/lib/fluxo.js';

test('o fluxo tem oito etapas do rascunho ao concluido', () => {
  assert.equal(ETAPAS_FLUXO.length, 8);
  assert.equal(ETAPAS_FLUXO[0].id, 'rascunho');
  assert.equal(ETAPAS_FLUXO.at(-1).id, 'concluido');
});

test('a checklist marca o que passou e aponta a etapa atual', () => {
  const checklist = montarChecklist('enviado_financeiro');
  assert.equal(checklist.filter((e) => e.concluida).length, 4);
  assert.equal(checklist.find((e) => e.atual).id, 'enviado_financeiro');
  assert.equal(checklist[5].concluida, false);
});

test('cada etapa tem a acao que a avanca', () => {
  assert.equal(acaoDaEtapa('rascunho'), 'gerarDocumento');
  assert.equal(acaoDaEtapa('assinada_recebida'), 'enviarFinanceiro');
  assert.equal(acaoDaEtapa('apto_peticionar'), '');
  assert.equal(proximaEtapa('assinada_recebida'), 'enviado_financeiro');
});

test('Protocolar agrega estados antigos sem marcar protocolo por mera transicao', () => {
  for (const status of ['apto_peticionar', 'protocolado']) {
    const atual = montarChecklist(status).find(e => e.atual);
    assert.equal(atual.id, 'protocolar');
    assert.equal(atual.titulo, 'Protocolar');
    assert.equal(atual.acao, '');
  }
});

// "Aguardando pagamento" nao tem check-box: ela fecha quando as parcelas
// exigiveis entram, e protocolar antes disso e excecao com autorizacao.
test('a etapa de pagamento e automatica e a de cobranca tem acao propria', () => {
  assert.equal(acaoDaEtapa('enviado_financeiro'), 'cobrancaEmitida');
  assert.equal(acaoDaEtapa('aguardando_pagamento'), '');
  assert.equal(montarChecklist('aguardando_pagamento').find((e) => e.atual).acao, '');
});

test('etapa desconhecida cai no inicio do fluxo', () => {
  assert.equal(montarChecklist('inexistente')[0].atual, true);
  assert.equal(proximaEtapa('concluido'), 'concluido');
});
