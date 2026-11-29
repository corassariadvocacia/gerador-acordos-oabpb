import test from 'node:test';
import assert from 'node:assert/strict';
import { podeExecutar } from '../src/server/papeis.js';

test('operador faz o dia a dia', () => {
  assert.equal(podeExecutar('operador', 'salvarAcordo'), true);
  assert.equal(podeExecutar('operador', 'gerarDocumento'), true);
  assert.equal(podeExecutar('operador', 'registrarPagamento'), true);
});

test('operador nao autoriza excecao nem protocolo antecipado', () => {
  assert.equal(podeExecutar('operador', 'protocoloAntecipado'), false);
  assert.equal(podeExecutar('operador', 'alteracaoPercentual'), false);
  assert.equal(podeExecutar('operador', 'naoSeAplica'), false);
  assert.equal(podeExecutar('operador', 'alteracaoPosAssinatura'), false);
});

test('autorizador acumula o papel de operador e autoriza excecoes', () => {
  assert.equal(podeExecutar('autorizador', 'salvarAcordo'), true);
  assert.equal(podeExecutar('autorizador', 'protocoloAntecipado'), true);
  assert.equal(podeExecutar('autorizador', 'alteracaoPercentual'), true);
});

test('administrador faz tudo e gerencia usuarios', () => {
  assert.equal(podeExecutar('administrador', 'gerirUsuarios'), true);
  assert.equal(podeExecutar('administrador', 'protocoloAntecipado'), true);
});

// Manutencao do acervo muda pasta e compartilhamento de todo mundo: fica com o
// administrador, e nao com quem so movimenta o fluxo.
test('manutencao do acervo exige administrador', () => {
  assert.equal(podeExecutar('administrador', 'manutencaoAcervo'), true);
  assert.equal(podeExecutar('autorizador', 'manutencaoAcervo'), false);
  assert.equal(podeExecutar('operador', 'manutencaoAcervo'), false);
});

test('operador movimenta cobranca e status paralelo', () => {
  assert.equal(podeExecutar('operador', 'cobrancaEmitida'), true);
  assert.equal(podeExecutar('operador', 'definirStatusParalelo'), true);
});

test('papel desconhecido nao faz nada', () => {
  assert.equal(podeExecutar('visitante', 'salvarAcordo'), false);
});
