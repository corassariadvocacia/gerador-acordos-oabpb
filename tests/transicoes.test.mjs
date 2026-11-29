import test from 'node:test';
import assert from 'node:assert/strict';
import { proximoEstado, exigeAutorizacao } from '../src/server/transicoes.js';

test('caminho ordinario do rascunho ao aguardando pagamento', () => {
  let estado = 'rascunho';
  estado = proximoEstado(estado, 'gerarDocumento');
  assert.equal(estado, 'minuta_gerada');
  estado = proximoEstado(estado, 'enviarAssinatura');
  assert.equal(estado, 'enviada_assinatura');
  estado = proximoEstado(estado, 'registrarAssinatura');
  assert.equal(estado, 'assinada_recebida');
  estado = proximoEstado(estado, 'enviarFinanceiro');
  assert.equal(estado, 'enviado_financeiro');
  estado = proximoEstado(estado, 'cobrancaEmitida');
  assert.equal(estado, 'aguardando_pagamento');
});

// `registrarPagamento` continua valendo nesse ponto para nao travar caso que ja
// estava em "enviado ao financeiro" quando a etapa ganhou acao propria.
test('enviado ao financeiro aceita as duas acoes de cobranca', () => {
  assert.equal(proximoEstado('enviado_financeiro', 'cobrancaEmitida'), 'aguardando_pagamento');
  assert.equal(proximoEstado('enviado_financeiro', 'registrarPagamento'), 'aguardando_pagamento');
  assert.equal(proximoEstado('aguardando_pagamento', 'apto_peticionar'), 'apto_peticionar');
});

test('transicao invalida e recusada', () => {
  assert.throws(() => proximoEstado('rascunho', 'registrarAssinatura'), /TRANSICAO_INVALIDA/);
});

test('protocolo com pagamento pendente exige autorizacao', () => {
  assert.equal(
    exigeAutorizacao('assinada_recebida', 'apto_peticionar', { pendencias: ['principal'] }),
    true
  );
  assert.equal(exigeAutorizacao('assinada_recebida', 'apto_peticionar', { pendencias: [] }), false);
});

test('conclusao depende de todos os CNJ protocolados', () => {
  assert.equal(proximoEstado('protocolado', 'concluir', { processosPendentes: 1 }), 'protocolado');
  assert.equal(proximoEstado('protocolado', 'concluir', { processosPendentes: 0 }), 'concluido');
});
