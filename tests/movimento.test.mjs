import test from 'node:test';
import assert from 'node:assert/strict';
import { avaliarMovimento, colunaDoAcordo, ETAPAS_FLUXO } from '../src/lib/fluxo.js';

test('arraste permite todos os retornos e saltos entre colunas', () => {
  for (const origem of ETAPAS_FLUXO) for (const destino of ETAPAS_FLUXO) {
    assert.deepEqual(avaliarMovimento(origem.id, destino.id),
      origem.id === destino.id ? { semAlteracao: true } : { acao: 'moverCard' });
  }
  assert.ok(avaliarMovimento('rascunho', 'inexistente').erro);
});
test('posicao manual tem precedencia sem alterar o registro do acordo', () => {
  assert.equal(colunaDoAcordo({ status: 'enviado_financeiro', etapa_quadro: 'rascunho' }), 'rascunho');
  assert.equal(colunaDoAcordo({ status: 'protocolado' }), 'protocolar');
  assert.equal(colunaDoAcordo({ status: 'apto_peticionar', etapa_quadro: 'invalida' }), 'protocolar');
});
test('os dois estados de protocolo pertencem a mesma coluna', () => {
  assert.equal(avaliarMovimento('protocolado', 'protocolar').semAlteracao, true);
  assert.equal(avaliarMovimento('apto_peticionar', 'protocolar').semAlteracao, true);
});
