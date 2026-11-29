import test from 'node:test';
import assert from 'node:assert/strict';
import { acordoParaQuadro } from '../src/lib/quadro.js';

// Caso real de 17/09/2026: a interface recebia a linha crua, com campos de data
// e colunas que ela nao usa, e o payload nao atravessava a ponte do Apps Script.
test('a linha crua da planilha vira payload plano para o quadro', () => {
  const linha = {
    id_acordo: 'ACO-00099',
    nome_executado: 'MARIA DE TESTE',
    status: 'minuta_gerada',
    etapa_quadro: 'rascunho',
    versao: 3,
    status_paralelo: 'suspenso',
    arquivado: 'nao',
    valor_principal: 1234.56,
    processos: '0000000-00.2026.4.05.8201',
    // campos que a tela nao usa e que nao podem atravessar:
    data_envio: new Date('2026-09-17T00:00:00Z'),
    criado_em: new Date('2026-09-17T12:00:00Z'),
    atualizado_em: new Date('2026-09-17T12:30:00Z'),
    motivo_arquivamento: '',
    responsavel: 'alguem@exemplo.com'
  };

  const quadro = acordoParaQuadro(linha);

  assert.deepEqual(Object.keys(quadro).sort(), [
    'arquivado',
    'etapa_quadro',
    'id_acordo',
    'nome_executado',
    'processos',
    'status',
    'status_paralelo',
    'valor_principal',
    'versao'
  ]);
  for (const [campo, valor] of Object.entries(quadro)) {
    assert.ok(
      ['string', 'number'].includes(typeof valor),
      `${campo} saiu como ${typeof valor}; so tipo primitivo atravessa a ponte`
    );
  }
  assert.equal(quadro.valor_principal, 1234.56);
  assert.equal(quadro.status, 'minuta_gerada');
  assert.equal(quadro.etapa_quadro, 'rascunho');
  assert.equal(quadro.versao, 3);
});

test('linha incompleta nao quebra o quadro', () => {
  const quadro = acordoParaQuadro({ id_acordo: 'ACO-00100' });
  assert.equal(quadro.id_acordo, 'ACO-00100');
  assert.equal(quadro.status, 'rascunho');
  assert.equal(quadro.valor_principal, 0);
  assert.equal(quadro.nome_executado, '');
});
