// 1.0.20 (10/12/2026): minuta excluida do Drive de quem a gerou (relato da
// Edna: "O arquivo solicitado foi excluido"). O "abrir" do cartao passa pelo
// servidor, que abre o original, restaura da lixeira da dona ou reconstitui a
// versao a partir da Base, sem mudar etapa nem versao.
import test from 'node:test';
import assert from 'node:assert/strict';
import { montarAppsScript, dadosDeAcordo } from './apoio/appsScriptFalso.mjs';

const servidor = await import('../src/server/Code.js');

function acordoComMinuta(conta = 'operador@gmail.com') {
  const ambiente = montarAppsScript({ conta });
  const { id_acordo: id } = servidor.salvarAcordo(dadosDeAcordo());
  servidor.executarAcao({ idAcordo: id, acao: 'gerarDocumento', parametros: {} });
  const arquivos = () => ambiente.registros('Arquivos').filter((a) => a.id_acordo === id);
  const ativo = (tipo) => arquivos().find((a) => a.tipo === tipo && a.situacao === 'ativa');
  const idDrive = (registro) => /\/d\/([^/]+)/.exec(registro.url_drive)[1];
  return { ambiente, id, arquivos, ativo, idDrive };
}

test('arquivo intacto abre o original, sem tocar no Drive nem na Base', () => {
  const { ambiente, ativo } = acordoComMinuta();
  const docx = ativo('docx');
  const antes = ambiente.registros('Arquivos').length;
  const criados = ambiente.drive.criados.length;
  const resposta = servidor.abrirArquivoAcordo(docx.id_arquivo);
  assert.equal(resposta.como, 'original');
  assert.equal(resposta.url, docx.url_drive);
  assert.equal(ambiente.registros('Arquivos').length, antes);
  assert.equal(ambiente.drive.criados.length, criados);
});

test('na lixeira da propria conta: restaura o arquivo e os irmaos da versao', () => {
  const { ambiente, ativo, idDrive } = acordoComMinuta();
  for (const tipo of ['doc_editavel', 'docx', 'pdf_minuta']) ambiente.drive.lixeira.push(idDrive(ativo(tipo)));
  const resposta = servidor.abrirArquivoAcordo(ativo('docx').id_arquivo);
  assert.equal(resposta.como, 'restaurado');
  assert.equal(resposta.url, ativo('docx').url_drive);
  assert.deepEqual(ambiente.drive.lixeira, [], 'os tres sairam da lixeira');
  assert.ok(ambiente.registros('EventosAuditoria').some((e) => e.acao === 'restaurarArquivo'));
});

test('excluido em definitivo: reconstitui so o que se perdeu, mesma versao, mesma etapa', () => {
  const { ambiente, id, arquivos, ativo, idDrive } = acordoComMinuta();
  const statusAntes = ambiente.registros('Acordos').find((a) => a.id_acordo === id).status;
  const docxAntigo = ativo('docx');
  const docAntigo = ativo('doc_editavel');
  const pdfAntigo = ativo('pdf_minuta');
  ambiente.drive.excluidos.add(idDrive(docxAntigo));
  ambiente.drive.excluidos.add(idDrive(docAntigo));

  const resposta = servidor.abrirArquivoAcordo(docxAntigo.id_arquivo);
  assert.equal(resposta.como, 'reconstituido');
  assert.match(resposta.aviso, /confira com o PDF assinado/);

  const acordoDepois = ambiente.registros('Acordos').find((a) => a.id_acordo === id);
  assert.equal(acordoDepois.status, statusAntes, 'a etapa nao muda');
  assert.equal(Number(acordoDepois.versao), Number(docxAntigo.versao), 'a versao nao muda');

  const docxNovo = ativo('docx');
  assert.notEqual(docxNovo.id_arquivo, docxAntigo.id_arquivo);
  assert.equal(Number(docxNovo.versao), Number(docxAntigo.versao));
  assert.match(docxNovo.nome, /\(reconstituido \d{4}-\d{2}-\d{2}|\(reconstituido [\d-]+\)\.docx$/);
  assert.equal(resposta.url, docxNovo.url_drive);
  assert.equal(arquivos().find((a) => a.id_arquivo === docxAntigo.id_arquivo).situacao, 'excluida');
  assert.equal(arquivos().find((a) => a.id_arquivo === docAntigo.id_arquivo).situacao, 'excluida');

  // O PDF original estava intacto: continua o ativo, e a copia nova vai para a lixeira.
  assert.equal(ativo('pdf_minuta').id_arquivo, pdfAntigo.id_arquivo);
  assert.equal(arquivos().filter((a) => a.tipo === 'pdf_minuta' && a.situacao === 'ativa').length, 1);
  assert.ok(ambiente.registros('EventosAuditoria').some((e) => e.acao === 'reconstituirDocumento'));
});

test('na lixeira de outra conta: nao restaura (Drive recusa) e reconstitui', () => {
  const { ambiente, ativo, idDrive } = acordoComMinuta();
  const docx = ativo('docx');
  ambiente.drive.lixeira.push(idDrive(docx));
  ambiente.drive.alheios.add(idDrive(docx));
  const resposta = servidor.abrirArquivoAcordo(docx.id_arquivo);
  assert.equal(resposta.como, 'reconstituido');
  assert.notEqual(ativo('docx').id_arquivo, docx.id_arquivo);
});

test('funciona depois da assinatura: nao exige etapa de geracao', () => {
  const { ambiente, id, ativo, idDrive } = acordoComMinuta();
  servidor.executarAcao({ idAcordo: id, acao: 'enviarAssinatura', parametros: {} });
  servidor.executarAcao({ idAcordo: id, acao: 'registrarAssinatura', parametros: {} });
  const docx = ativo('docx');
  ambiente.drive.excluidos.add(idDrive(docx));
  const resposta = servidor.abrirArquivoAcordo(docx.id_arquivo);
  assert.equal(resposta.como, 'reconstituido');
  assert.equal(ambiente.registros('Acordos').find((a) => a.id_acordo === id).status, 'assinada_recebida');
});

test('identificador fora do padrao ou de outro tipo e recusado', () => {
  acordoComMinuta();
  assert.throws(() => servidor.abrirArquivoAcordo('../x'), /ARQUIVO_INVALIDO/);
  assert.throws(() => servidor.abrirArquivoAcordo('ARQ-99999'), /ARQUIVO_NAO_ENCONTRADO/);
});

test('conta fora da lista nao abre nada', () => {
  const { ambiente, ativo } = acordoComMinuta();
  const docx = ativo('docx');
  ambiente.trocarConta('estranho@gmail.com');
  assert.throws(() => servidor.abrirArquivoAcordo(docx.id_arquivo), /ACESSO_RESTRITO/);
});

test('a API do Drive manda: DriveApp diz que nao, a API diz lixeira de outra dona -> reconstitui', () => {
  const { ambiente, ativo, idDrive } = acordoComMinuta();
  const docx = ativo('docx');
  const alvo = idDrive(docx);
  globalThis.Drive = { Files: { get: (id) => (id === alvo
    ? { trashed: true, ownedByMe: false }
    : { trashed: false, ownedByMe: true }) } };
  try {
    const resposta = servidor.abrirArquivoAcordo(docx.id_arquivo);
    assert.equal(resposta.como, 'reconstituido');
    assert.equal(ambiente.drive.lixeira.includes(alvo), false, 'nao mexeu na lixeira alheia');
  } finally {
    delete globalThis.Drive;
  }
});

test('a API do Drive diz "not found": excluido em definitivo -> reconstitui', () => {
  const { ativo } = acordoComMinuta();
  const docx = ativo('docx');
  globalThis.Drive = { Files: { get: () => { throw new Error('API call to drive.files.get failed with error: File not found'); } } };
  try {
    assert.equal(servidor.abrirArquivoAcordo(docx.id_arquivo).como, 'reconstituido');
  } finally {
    delete globalThis.Drive;
  }
});
