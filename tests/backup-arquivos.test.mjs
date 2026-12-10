// 1.0.20 (10/12/2026): regra do titular — tudo o que for gerado fica no Drive
// dele, como principal ou como copia. A rotina roda como o titular (gatilho dele).
import test from 'node:test';
import assert from 'node:assert/strict';
import { montarAppsScript, dadosDeAcordo } from './apoio/appsScriptFalso.mjs';

const servidor = await import('../src/server/Code.js');
const { backupArquivos } = await import('../src/server/backupArquivos.js');

const PASTA = 'application/vnd.google-apps.folder';

function cenario() {
  const ambiente = montarAppsScript({ conta: 'operador@gmail.com' });
  const { id_acordo: id } = servidor.salvarAcordo(dadosDeAcordo());
  servidor.executarAcao({ idAcordo: id, acao: 'gerarDocumento', parametros: {} });
  const arquivos = ambiente.registros('Arquivos').filter((a) => a.id_acordo === id);
  const ids = arquivos.map((a) => /\/d\/([^/]+)/.exec(a.url_drive)[1]);
  const modificado = { valor: '2026-12-10T10:00:00Z' };
  const permissoes = [];
  // Acervo falso: acervo/12. DEZEMBRO/MARIA DE TESTE com as minutas e a peticao;
  // um arquivo do titular, que nao se copia.
  const arvore = {
    acervo: [{ id: 'pasta-mes', name: '12. DEZEMBRO', mimeType: PASTA }],
    'pasta-mes': [{ id: 'pasta-caso', name: 'MARIA DE TESTE', mimeType: PASTA }],
    'pasta-caso': () => [
      ...ids.map((fid) => ({ id: fid, name: fid, mimeType: 'x', ownedByMe: false, modifiedTime: modificado.valor })),
      { id: 'peticao-1', name: 'PETICAO.pdf', mimeType: 'application/pdf', ownedByMe: false, modifiedTime: modificado.valor },
      { id: 'meu-1', name: 'meu.pdf', mimeType: 'application/pdf', ownedByMe: true, modifiedTime: modificado.valor }
    ]
  };
  globalThis.Session = { ...globalThis.Session, getEffectiveUser: () => ({ getEmail: () => 'titular@gmail.com' }) };
  globalThis.Drive = {
    Files: {
      get: (fid) => ({ id: fid, name: `nome-${fid}`, ownedByMe: false, modifiedTime: modificado.valor, trashed: false }),
      list: ({ q }) => {
        const pai = /'([^']+)' in parents/.exec(q)[1];
        const filhos = arvore[pai];
        return { files: typeof filhos === 'function' ? filhos() : (filhos || []) };
      }
    },
    Permissions: { create: (p) => permissoes.push(p.emailAddress) }
  };
  const pastasCriadas = [];
  const estadoArquivos = new Map();
  const pasta = (nome) => ({
    nome,
    getId: () => `p-${nome}`,
    getFoldersByName: () => ({ hasNext: () => false }),
    createFolder: (n) => { pastasCriadas.push(n); return pasta(n); },
    getFilesByName: (n) => {
      const existe = estadoArquivos.get(n);
      let dado = Boolean(existe);
      return { hasNext: () => dado, next: () => { dado = false; return existe; } };
    },
    createFile: (n, conteudo) => {
      const arq = { conteudo, setContent(c) { arq.conteudo = c; }, getBlob: () => ({ getDataAsString: () => arq.conteudo }) };
      estadoArquivos.set(n, arq);
      return arq;
    }
  });
  DriveApp.getRootFolder = () => pasta('raiz');
  // A pasta de backup reaberta pelo id (2a rodada) tem de enxergar o mesmo estado.
  const getFolderByIdOriginal = DriveApp.getFolderById;
  DriveApp.getFolderById = (fid) => (String(fid).startsWith('p-') ? pasta(fid) : getFolderByIdOriginal(fid));
  return { ambiente, id, ids, modificado, permissoes, pastasCriadas, estadoArquivos };
}

function limpar() {
  delete globalThis.Drive;
}

test('copia para o Drive do titular o que nao e dele: aba Arquivos e peticao do acervo', () => {
  const { ambiente, ids, permissoes, pastasCriadas } = cenario();
  try {
    const r = backupArquivos('titular@gmail.com');
    assert.equal(r.ok, true);
    assert.equal(r.copiados, ids.length + 1, 'os 3 da minuta e a peticao');
    assert.equal(r.pastas_lidas, 3);
    assert.equal(r.pendente, false);
    const backups = ambiente.registros('Backups');
    for (const id of [...ids, 'peticao-1']) assert.ok(backups.some((b) => b.id_origem === id && b.id_copia), id);
    assert.ok(!backups.some((b) => b.id_origem === 'meu-1'), 'arquivo do titular nao se copia');
    assert.ok(pastasCriadas.some((n) => /BACKUP GERADOR DE ACORDOS/.test(n)));
    assert.ok(pastasCriadas.includes('12. DEZEMBRO') && pastasCriadas.includes('MARIA DE TESTE'), 'espelha o caminho da peticao');
    assert.ok(permissoes.includes('operador@gmail.com'), 'operadora le a copia');
    assert.ok(!permissoes.includes('titular@gmail.com'));
  } finally { limpar(); }
});

test('varredura retomada: estado salvo e pausa entre varreduras completas', () => {
  const { estadoArquivos } = cenario();
  try {
    backupArquivos('t');
    const estado = JSON.parse(estadoArquivos.get('_estado-varredura.json').conteudo);
    assert.deepEqual(estado.fila, []);
    assert.ok(estado.terminada_em);
    const r2 = backupArquivos('t');
    assert.equal(r2.pastas_lidas, 0, 'dentro da pausa nao revarre');
  } finally { limpar(); }
});

test('com alteracao do original, a copia e refeita e a velha descartada', () => {
  const { ambiente, ids, modificado, estadoArquivos } = cenario();
  try {
    backupArquivos('t');
    const lixeiraAntes = ambiente.drive.lixeira.length;
    modificado.valor = '2026-12-10T15:00:00Z';
    const arq = estadoArquivos.get('_estado-varredura.json');
    arq.setContent(JSON.stringify({ fila: [], terminada_em: '2026-01-01T00:00:00Z' })); // pausa vencida
    const r = backupArquivos('t');
    assert.equal(r.atualizados, ids.length + 1);
    assert.equal(ambiente.drive.lixeira.length - lixeiraAntes, ids.length + 1, 'so copias antigas do titular');
  } finally { limpar(); }
});

test('abrir usa a copia de seguranca antes de reconstituir', () => {
  const { ambiente, id, ids } = cenario();
  try {
    backupArquivos('t');
    const docx = ambiente.registros('Arquivos').find((a) => a.id_acordo === id && a.tipo === 'docx');
    const idDocx = /\/d\/([^/]+)/.exec(docx.url_drive)[1];
    ambiente.drive.excluidos.add(idDocx);
    Drive.Files.get = (fid) => { if (fid === idDocx) throw new Error('File not found'); return { trashed: false, ownedByMe: false }; };
    const copia = ambiente.registros('Backups').find((b) => b.id_origem === idDocx);
    const resposta = servidor.abrirArquivoAcordo(docx.id_arquivo);
    assert.equal(resposta.como, 'backup');
    assert.equal(resposta.url, copia.url_copia);
    assert.equal(ambiente.registros('Arquivos').filter((a) => a.id_acordo === id).length, ids.length, 'nada reconstituido');
  } finally { limpar(); }
});

test('falhas seguidas acionam o disjuntor', () => {
  const { ambiente } = cenario();
  try {
    DriveApp.getFileById = () => { throw new Error('sem acesso'); };
    const r = backupArquivos('t');
    assert.equal(r.ok, false);
    assert.equal(r.pendente, true);
    assert.ok(r.falhas >= 3);
    assert.ok(ambiente.registros('Backups').some((b) => /^falha:1/.test(b.situacao)));
  } finally { limpar(); }
});

test('arquivo excluido em definitivo vira "inexistente", nao conta para o disjuntor e nao e retentado', () => {
  const { ambiente, ids } = cenario();
  try {
    Drive.Files.get = () => { throw new Error('Falha na chamada de API para drive.files.get com o erro File not found: x.'); };
    Drive.Files.list = () => ({ files: [] });
    const r = backupArquivos('t');
    assert.equal(r.ok, true, 'disjuntor nao dispara');
    assert.equal(r.inexistentes, ids.length);
    assert.ok(ambiente.registros('Backups').every((b) => b.situacao === 'inexistente'));
    let chamadas = 0;
    Drive.Files.get = () => { chamadas += 1; throw new Error('File not found'); };
    backupArquivos('t');
    assert.equal(chamadas, 0, 'inexistente nao e consultado de novo');
  } finally { limpar(); }
});

test('a rotina nao usa a trava de script das operadoras e respeita a propria marca', () => {
  const { ambiente } = cenario();
  try {
    let pegouTravaDeScript = false;
    const original = LockService.getScriptLock;
    LockService.getScriptLock = () => { pegouTravaDeScript = true; return original(); };
    const r = backupArquivos('t');
    assert.equal(r.ok, true);
    assert.equal(pegouTravaDeScript, false, 'nao pode segurar a trava usada por salvar/gerar');
    ambiente.props.set('BACKUP_ARQ_EM_CURSO', String(Date.now()));
    assert.equal(backupArquivos('t').motivo, 'outra rodada em curso');
    LockService.getScriptLock = original;
  } finally { limpar(); }
});
