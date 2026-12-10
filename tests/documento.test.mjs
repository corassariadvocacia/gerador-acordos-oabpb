import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const raiz = resolve(import.meta.dirname, '..');
const manifest = JSON.parse(readFileSync(resolve(raiz, 'appsscript.json'), 'utf8'));
const servico = readFileSync(resolve(raiz, 'src/server/documentoService.js'), 'utf8');

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

// Historico, comprovado por execucao real na conta da Procuradoria: as quatro
// vias de conversao para .docx foram recusadas pelo ambiente. Por isso o pacote
// OOXML e montado pelo proprio projeto (src/lib/docx.js).
test('o manifest nao exige escopo alem do que a conta ja concedeu', () => {
  assert.ok(
    manifest.oauthScopes.includes('https://www.googleapis.com/auth/drive'),
    'falta o escopo drive'
  );
  assert.deepEqual(
    (manifest.dependencies || {}).enabledAdvancedServices || [],
    [
      { userSymbol: 'Docs', serviceId: 'docs', version: 'v1' },
      // 1.0.20: Drive v3 so para ler `trashed` de minuta excluida, no escopo drive existente.
      { userSymbol: 'Drive', serviceId: 'drive', version: 'v3' }
    ],
    'Docs para paginacao e Drive v3 para o estado do arquivo, nos escopos ja concedidos'
  );
  // A 1.0.16 (nov/2026) passou a chamar a API do Cadastro da Advocacia (UrlFetchApp) e publicou
  // script.external_request, ja consentido em producao. Fica travado: so estes seis escopos.
  assert.deepEqual([...manifest.oauthScopes].sort(), [
    'https://www.googleapis.com/auth/documents',
    'https://www.googleapis.com/auth/drive',
    'https://www.googleapis.com/auth/script.external_request',
    'https://www.googleapis.com/auth/script.scriptapp',
    'https://www.googleapis.com/auth/spreadsheets',
    'https://www.googleapis.com/auth/userinfo.email'
  ], 'escopo novo exigiria novo consentimento de todas as contas');
});

test('a geracao do DOCX monta o pacote OOXML em vez de converter', () => {
  assert.ok(servico.includes(DOCX), 'o MIME de .docx precisa estar explicito');
  assert.match(servico, /montarPartesDocx/);
  assert.match(servico, /Utilities\.zip/);
  assert.ok(!servico.includes('UrlFetchApp.fetch'), 'a geracao nao pode depender de chamada externa');
});

test('a data do documento vem da data de envio', () => {
  // A leitura de acordo.data_assinatura imprimia "undefined/undefined/0" no
  // fecho do acordo, porque o formulario passou a usar apenas data de envio.
  assert.ok(
    !servico.includes('formatarDataBr(acordo.data_assinatura)'),
    'a data do documento nao pode ler uma coluna que o formulario nao preenche'
  );
  assert.match(servico, /formatarDataBr\(dataAssinatura\)/);
});

test('a falha do Word nao derruba o PDF', () => {
  // O PDF e o artefato de envio e protocolo: ele nunca pode depender do Word.
  const posicaoPdf = servico.indexOf('copia.getAs(MimeType.PDF)');
  const posicaoDocx = servico.indexOf('const docxBlob = exportarDocxDoAcordo(blocos, nomeDocx');
  assert.ok(posicaoPdf > -1 && posicaoDocx > -1);
  assert.ok(posicaoPdf < posicaoDocx, 'o PDF precisa ser gerado antes do DOCX');
});
