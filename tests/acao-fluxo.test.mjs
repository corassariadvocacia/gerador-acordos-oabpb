import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { exigeGeracaoDeDocumento } from '../src/lib/fluxo.js';

const raiz = resolve(import.meta.dirname, '..');
const acordoService = readFileSync(resolve(raiz, 'src/server/acordoService.js'), 'utf8');

test('a acao de gerar documento e a que produz a minuta', () => {
  assert.equal(exigeGeracaoDeDocumento('gerarDocumento'), true);
  assert.equal(exigeGeracaoDeDocumento('enviarAssinatura'), false);
  assert.equal(exigeGeracaoDeDocumento('registrarPagamento'), false);
  assert.equal(exigeGeracaoDeDocumento('enviarFinanceiro'), false);
});

// Regressao real (ACO-00031): o acordo foi salvo, a etapa ia avancar para
// "minuta_gerada" e nenhum documento existia, porque a acao so mexia no status.
// A geracao precisa acontecer antes de a etapa avancar; se falhar, a excecao
// sobe e o status nao muda.
test('executarAcao gera a minuta quando a acao e gerarDocumento', () => {
  assert.match(
    acordoService,
    /import \{ gerarDocumentoAcordo\b[^}]*\} from '\.\/documentoService\.js'/,
    'acordoService precisa do gerador de documento'
  );
  assert.match(
    acordoService,
    /exigeGeracaoDeDocumento\(acao\)/,
    'a decisao de gerar precisa passar pela regra do fluxo'
  );
  assert.match(
    acordoService,
    /gerarDocumentoAcordo\(idAcordo, conta\)/,
    'a acao gerarDocumento precisa produzir o PDF e o Word'
  );
  // Desde 23/09/2026 a transicao e CONFERIDA antes de gerar (gerar fora da
  // etapa e recusado sem tocar no Drive), mas o novo status so e GRAVADO
  // depois da geracao: falha na geracao continua sem avancar a etapa. O teste
  // de comportamento esta em tests/p2-servidor.test.mjs.
  const posicaoConferencia = acordoService.indexOf('proximoEstado(acordo.status, acao');
  const posicaoGeracao = acordoService.indexOf('gerarDocumentoAcordo(idAcordo, conta)');
  const posicaoGravacao = acordoService.indexOf('status: novo,');
  assert.ok(posicaoConferencia > 0 && posicaoConferencia < posicaoGeracao, 'conferir a transicao antes de gerar');
  assert.ok(
    posicaoGeracao < posicaoGravacao,
    'gerar antes de gravar a etapa: falha na geracao nao pode avancar a etapa'
  );
});
