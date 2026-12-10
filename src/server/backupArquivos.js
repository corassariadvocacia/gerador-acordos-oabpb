// 1.0.20 (10/12/2026) — tudo o que for gerado fica no Drive do titular.
//
// Regra do titular (10/12/2026): "Tudo o que for gerado precisa ficar no meu
// Drive (corassariadvogados@gmail.com), seja de forma principal seja backup".
// O app roda como quem acessa, entao minuta, peticao e proposta gerada por uma
// operadora nasce no Drive DELA, e ela pode excluir (foi o que sumiu com os
// Word/Docs dos acordos ACO-00188, 00195 e 00207). Esta rotina roda por gatilho
// instalado pelo titular — portanto COMO o titular — e copia para uma pasta da
// conta dele cada arquivo do acervo que nao e dele:
//   - arquivos registrados na aba Arquivos (inclusive os que ja estao na
//     lixeira da dona, enquanto o Drive ainda deixa copiar);
//   - todo arquivo de outra conta dentro da pasta do acervo (peticoes, propostas,
//     termos assinados, CDA anexada), por varredura das pastas do acervo,
//     retomada de onde parou a cada rodada (a busca global de "alterados" foi
//     medida em 10/12/2026: gastou a rodada inteira nos arquivos compartilhados
//     de fora do acervo e nao copiou nada).
// A copia e refeita quando o original muda (a operadora edita o Word depois de
// gerar). Nada do original e tocado: a rotina so le e copia.
//
// Autocontencao: trava de script (uma rodada por vez), orcamento de tempo com
// retomada na rodada seguinte, disjuntor de falhas seguidas, teto de copias por
// rodada, e registro de cada copia e falha na aba Backups.

import { atualizar, inserir, lerTodos, parametro, definirParametro, planilha } from './Datastore.js';
import { colunasDaAba } from './folhas.js';
import { idDoEndereco } from './documentoService.js';

const ORCAMENTO_MS = 4.5 * 60 * 1000;
const MARCA_EM_CURSO = 'BACKUP_ARQ_EM_CURSO';
const VALIDADE_MARCA_MS = 7 * 60 * 1000; // acima do limite de 6 min do Apps Script
const TETO_COPIAS = 150;
const MAX_FALHAS_SEGUIDAS = 5;
const MAX_TENTATIVAS = 3;
const NOME_RAIZ = 'BACKUP GERADOR DE ACORDOS OAB-PB (conta do titular)';
const MIME_PASTA = 'application/vnd.google-apps.folder';

function garantirAbaBackups() {
  const base = planilha();
  if (base.getSheetByName('Backups')) return;
  const aba = base.insertSheet('Backups');
  const colunas = colunasDaAba('Backups');
  aba.getRange(1, 1, 1, colunas.length).setValues([colunas]);
  aba.setFrozenRows(1);
}

// Pasta raiz no Meu Drive do titular, fora do acervo: operadora nao exclui o
// que nao e dela. Compartilhada como leitor com os usuarios ativos, sem e-mail
// de aviso, para o cartao poder abrir a copia quando o original sumir.
function pastaRaizDeBackup(conta) {
  const id = parametro('pasta_backup_arquivos_id');
  if (id) {
    try {
      return DriveApp.getFolderById(id);
    } catch (erro) {
      // pasta apagada: recria abaixo
    }
  }
  const pasta = DriveApp.getRootFolder().createFolder(NOME_RAIZ);
  definirParametro('pasta_backup_arquivos_id', pasta.getId(), conta);
  compartilharComUsuarios(pasta.getId());
  return pasta;
}

export function compartilharComUsuarios(idPasta) {
  if (typeof Drive === 'undefined' || !Drive.Permissions) return 0;
  const eu = String(Session.getEffectiveUser().getEmail() || '').toLowerCase();
  let feitos = 0;
  for (const u of lerTodos('UsuariosAutorizados')) {
    const email = String(u.email || '').toLowerCase();
    if (!email || email === eu || String(u.ativo).toLowerCase() === 'nao') continue;
    try {
      Drive.Permissions.create({ role: 'reader', type: 'user', emailAddress: email }, idPasta,
        { sendNotificationEmail: false });
      feitos += 1;
    } catch (erro) {
      // conta sem Google ou ja com acesso: segue
    }
  }
  return feitos;
}

function subpasta(pai, nome, cache) {
  const chave = `${pai.getId()}/${nome}`;
  if (cache.has(chave)) return cache.get(chave);
  const it = pai.getFoldersByName(nome);
  const pasta = it.hasNext() ? it.next() : pai.createFolder(nome);
  cache.set(chave, pasta);
  return pasta;
}

// Estado da varredura do acervo (fila de pastas), num JSON na pasta de backup
// do titular: Script Properties nao comporta a fila (limite de 9 KB).
const NOME_ESTADO = '_estado-varredura.json';
const PAUSA_ENTRE_VARREDURAS_MS = 15 * 60 * 1000;

function lerEstado(raiz) {
  const it = raiz.getFilesByName(NOME_ESTADO);
  if (!it.hasNext()) return { arquivo: null, estado: { fila: [], terminada_em: '' } };
  const arquivo = it.next();
  try {
    return { arquivo, estado: JSON.parse(arquivo.getBlob().getDataAsString()) };
  } catch (erro) {
    return { arquivo, estado: { fila: [], terminada_em: '' } };
  }
}

function salvarEstado(raiz, atual, estado) {
  const texto = JSON.stringify(estado);
  if (atual) atual.setContent(texto);
  else raiz.createFile(NOME_ESTADO, texto, 'application/json');
}

function filhosDaPasta(idPasta) {
  const filhos = [];
  let pagina;
  do {
    const resposta = Drive.Files.list({
      q: `'${idPasta}' in parents and trashed = false`,
      fields: 'nextPageToken, files(id,name,mimeType,ownedByMe,modifiedTime)',
      pageSize: 1000,
      pageToken: pagina,
      supportsAllDrives: true,
      includeItemsFromAllDrives: true
    });
    filhos.push(...(resposta.files || []));
    pagina = resposta.nextPageToken;
  } while (pagina);
  return filhos;
}

function registrosDaAbaArquivos() {
  return lerTodos('Arquivos')
    .filter((a) => idDoEndereco(a.url_drive))
    .map((a) => ({ id: idDoEndereco(a.url_drive), nome: a.nome, caminho: ['_POR ACORDO', String(a.id_acordo)], modificado: '' }));
}

export function backupArquivos(conta = 'gatilho') {
  const inicio = Date.now();
  const limite = inicio + ORCAMENTO_MS;
  // NUNCA a trava de script: ela e a mesma que as acoes das operadoras usam (comTrava). Medido em
  // 10/12/2026 13:34-13:36: a rodada de backup segurou a trava por 4,5 min e tres "executarAcao"
  // falharam por espera. A exclusao mutua da rotina e uma marca propria nas propriedades.
  const props = PropertiesService.getScriptProperties();
  const marca = Number(props.getProperty(MARCA_EM_CURSO)) || 0;
  if (marca && Date.now() - marca < VALIDADE_MARCA_MS) return { ok: false, motivo: 'outra rodada em curso' };
  props.setProperty(MARCA_EM_CURSO, String(Date.now()));
  const trava = { releaseLock: () => props.setProperty(MARCA_EM_CURSO, '') };
  const relatorio = { ok: true, copiados: 0, atualizados: 0, proprios: 0, falhas: 0, pastas_lidas: 0, pendente: false };
  try {
    garantirAbaBackups();
    const raiz = pastaRaizDeBackup(conta);
    const raizAcervo = parametro('pasta_acervo_id');
    const feitos = new Map(lerTodos('Backups').map((b) => [String(b.id_origem), b]));
    const ctx = { raiz, feitos, pastas: new Map(), falhasSeguidas: 0, copias: 0, limite, relatorio };

    // 1. Registros da aba Arquivos ainda sem copia (inclusive os que estao na
    //    lixeira da dona, que a varredura de pastas nao enxerga).
    for (const item of registrosDaAbaArquivos()) {
      if (!podeSeguir(ctx)) break;
      const anterior = feitos.get(item.id);
      if (anterior && (anterior.id_copia || ['proprio', 'inexistente'].includes(String(anterior.situacao)))) continue;
      processar(ctx, item, null);
    }

    // 2. Varredura das pastas do acervo, retomada de onde parou.
    const { arquivo: arquivoEstado, estado } = lerEstado(raiz);
    if (!estado.fila.length) {
      const ultima = Date.parse(estado.terminada_em || '') || 0;
      if (Date.now() - ultima >= PAUSA_ENTRE_VARREDURAS_MS) estado.fila = [{ id: raizAcervo, caminho: [] }];
    }
    while (estado.fila.length && podeSeguir(ctx)) {
      const pasta = estado.fila[0];
      let filhos;
      try {
        filhos = filhosDaPasta(pasta.id);
      } catch (erro) {
        estado.fila.shift();
        relatorio.falhas += 1;
        continue;
      }
      const naoProcessados = [];
      for (const f of filhos) {
        if (f.mimeType === MIME_PASTA) continue;
        if (f.ownedByMe) continue; // ja esta no Drive do titular
        const anterior = feitos.get(f.id);
        if (anterior && anterior.id_copia && String(f.modifiedTime) <= String(anterior.origem_modificada_em)) continue;
        naoProcessados.push(f);
      }
      let interrompida = false;
      for (const f of naoProcessados) {
        if (!podeSeguir(ctx)) { interrompida = true; break; }
        processar(ctx, { id: f.id, nome: f.name, caminho: pasta.caminho, modificado: f.modifiedTime }, f);
      }
      if (interrompida) break; // a pasta volta inteira na proxima rodada
      estado.fila.shift();
      for (const f of filhos) {
        if (f.mimeType === MIME_PASTA) estado.fila.push({ id: f.id, caminho: [...pasta.caminho, f.name] });
      }
      relatorio.pastas_lidas += 1;
    }
    if (!estado.fila.length) estado.terminada_em = new Date().toISOString();
    else relatorio.pendente = true;
    salvarEstado(raiz, arquivoEstado, estado);
    relatorio.pastas_na_fila = estado.fila.length;
    relatorio.duracao_s = Math.round((Date.now() - inicio) / 1000);
    return relatorio;
  } finally {
    trava.releaseLock();
  }
}

function podeSeguir(ctx) {
  if (Date.now() > ctx.limite || ctx.copias >= TETO_COPIAS) { ctx.relatorio.pendente = true; return false; }
  if (ctx.falhasSeguidas >= MAX_FALHAS_SEGUIDAS) { ctx.relatorio.pendente = true; ctx.relatorio.ok = false; return false; }
  return true;
}

// Copia um arquivo para o Drive do titular, espelhando o caminho. `meta` vem
// da listagem da pasta; sem ela (aba Arquivos), consulta a API.
function processar(ctx, item, meta) {
  const { feitos, relatorio } = ctx;
  const anterior = feitos.get(item.id);
  if (anterior && /^falha/.test(String(anterior.situacao)) &&
      Number(String(anterior.situacao).split(':')[1] || 0) >= MAX_TENTATIVAS) return;
  try {
    const dados = meta || Drive.Files.get(item.id, { fields: 'id,name,ownedByMe,modifiedTime', supportsAllDrives: true });
    if (dados.ownedByMe) {
      gravar(feitos, item, { nome: dados.name, situacao: 'proprio', origem_modificada_em: dados.modifiedTime });
      relatorio.proprios += 1;
      return;
    }
    const jaCopiado = anterior && anterior.id_copia;
    if (jaCopiado && String(dados.modifiedTime) <= String(anterior.origem_modificada_em)) return;
    let destino = ctx.raiz;
    for (const nome of item.caminho) destino = subpasta(destino, String(nome).slice(0, 120), ctx.pastas);
    const copia = DriveApp.getFileById(item.id).makeCopy(dados.name, destino);
    if (jaCopiado) {
      try { DriveApp.getFileById(anterior.id_copia).setTrashed(true); } catch (erro) { /* copia antiga e do titular */ }
      relatorio.atualizados += 1;
    } else {
      relatorio.copiados += 1;
    }
    gravar(feitos, item, {
      nome: dados.name,
      id_copia: copia.getId(),
      url_copia: copia.getUrl(),
      origem_modificada_em: dados.modifiedTime,
      situacao: 'copiado'
    });
    ctx.copias += 1;
    ctx.falhasSeguidas = 0;
  } catch (erro) {
    const texto = String(erro && erro.message ? erro.message : erro);
    // Arquivo ja excluido em definitivo: e estado esperado (a operadora apagou), nao defeito. Fica
    // registrado como inexistente, sem nova tentativa e sem contar para o disjuntor (medido na 1a
    // rodada real, 10/12/2026: cinco desses seguidos paravam a rodada).
    if (/not\s*found|n[aã]o encontrad/i.test(texto)) {
      gravar(feitos, item, { situacao: 'inexistente' });
      relatorio.inexistentes = (relatorio.inexistentes || 0) + 1;
      return;
    }
    const tentativas = anterior && /^falha/.test(String(anterior.situacao))
      ? Number(String(anterior.situacao).split(':')[1] || 0) + 1 : 1;
    gravar(feitos, item, { situacao: `falha:${tentativas}: ${String(erro && erro.message ? erro.message : erro).slice(0, 150)}` });
    relatorio.falhas += 1;
    ctx.falhasSeguidas += 1;
  }
}

function gravar(feitos, item, campos) {
  const anterior = feitos.get(item.id);
  const registro = {
    id_origem: item.id,
    nome: campos.nome || (anterior && anterior.nome) || item.nome || '',
    caminho: (item.caminho || []).join(' / '),
    id_copia: campos.id_copia || (anterior && anterior.id_copia) || '',
    url_copia: campos.url_copia || (anterior && anterior.url_copia) || '',
    origem_modificada_em: campos.origem_modificada_em || (anterior && anterior.origem_modificada_em) || '',
    copiado_em: campos.id_copia ? new Date().toISOString() : ((anterior && anterior.copiado_em) || ''),
    situacao: campos.situacao
  };
  if (anterior) atualizar('Backups', 'id_origem', item.id, registro);
  else inserir('Backups', registro);
  feitos.set(item.id, registro);
}

// Copia de seguranca de um arquivo, se houver (usada pelo "abrir" do cartao).
export function copiaDeSeguranca(idOrigem) {
  try {
    if (!planilha().getSheetByName('Backups')) return '';
    const achado = lerTodos('Backups').find((b) => String(b.id_origem) === String(idOrigem) && b.url_copia);
    return achado ? String(achado.url_copia) : '';
  } catch (erro) {
    return '';
  }
}
