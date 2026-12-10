import { atualizar, comTrava, comGravacaoProtegida, inserir, lerTodos, parametro, proximoId } from './Datastore.js';
import { garantirColuna } from './Setup.js';
import { registrarEvento } from './auditoria.js';
import { montarClausulas } from '../lib/clausulas.js';
import { dataIso, formatarDataBr } from '../lib/data.js';
import { montarPartesDocx } from '../lib/docx.js';
import { exigirVersaoEsperada } from '../lib/fluxo.js';
import { formatarTermoDocumento } from './modeloDocumento.js';
import { qualificacaoExecutado } from '../lib/modeloTermo.js';
import { nomeDoArquivo, pastaDoMes } from './nomeArquivo.js';
import { estadoPelaApi } from './driveEstado.js';
import { copiaDeSeguranca } from './backupArquivos.js';

const MARCADOR_PRIMEIRA = '{{CLAUSULA_PRIMEIRA}}';
const MARCADOR_SEGUNDA = '{{CLAUSULA_SEGUNDA}}';
const MARCADOR_TERCEIRA = '{{CLAUSULA_TERCEIRA}}';
const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

// O .docx e montado por nos a partir do texto do proprio acordo.
//
// Historico das tentativas de conversao, todas comprovadas por execucao real:
//   1. DriveApp.getAs(.docx)  -> "a conversao nao e aceita";
//   2. API do Drive via UrlFetchApp -> exige o escopo script.external_request,
//      que demanda novo consentimento do titular da conta;
//   3. servico avancado Drive v3 -> devolve o arquivo, mas o cliente nao
//      interpreta resposta binaria e lanca excecao com o zip dentro;
//   4. HTML -> .docx pelo conversor -> "a conversao nao e aceita".
// Os blocos formatados e as imagens institucionais entram no OOXML sem
// converter nem achatar o texto do Google Docs.

function exportarDocxDoAcordo(blocos, nomeDocx, titulo) {
  const partes = montarPartesDocx({ blocos, titulo });
  const blobs = partes.map((parte) => parte.conteudoBase64
    ? Utilities.newBlob(Utilities.base64Decode(parte.conteudoBase64), 'image/png', parte.nome)
    : Utilities.newBlob(parte.conteudo, 'text/xml', parte.nome));
  const zip = Utilities.zip(blobs, nomeDocx);
  // Sem o content type explicito o Drive guarda o acordo como .zip.
  return zip.setContentType(DOCX_MIME).setName(nomeDocx);
}

function type(erro) {
  return erro && erro.message ? erro.message : String(erro);
}

function pastaDoAcervo(iso) {
  // A raiz do acervo ja e o ano ("ACORDOS 2026"), portanto a hierarquia aqui
  // e apenas mes, como nas pastas existentes: <acervo>/<MM. MES>/<pessoa>.
  const raiz = DriveApp.getFolderById(parametro('pasta_acervo_id'));
  const nomeMes = pastaDoMes(iso);
  const meses = raiz.getFoldersByName(nomeMes);
  return meses.hasNext() ? meses.next() : raiz.createFolder(nomeMes);
}

function pastaDoCaso(pastaMes, nomeExecutado) {
  const pastas = pastaMes.getFoldersByName(nomeExecutado);
  return pastas.hasNext() ? pastas.next() : pastaMes.createFolder(nomeExecutado);
}

// Etapas em que gerar a minuta faz sentido. Depois do envio para assinatura,
// gerar de novo exige antes reabrir o acordo (edicao ou alteracao pos-
// assinatura), que devolve o caso ao rascunho.
const ETAPAS_QUE_GERAM = ['rascunho', 'minuta_gerada'];

// Marca como superados os arquivos ativos do acordo (secao 8: nova geracao ou
// alteracao invalida a anterior). Com `abaixoDaVersao`, so as versoes menores
// que ela: a versao recem-gravada continua ativa. Linhas com erro continuam
// erro.
export function marcarArquivosSuperados(idAcordo, abaixoDaVersao) {
  garantirColuna('Arquivos', 'situacao');
  let marcados = 0;
  for (const arquivo of lerTodos('Arquivos')) {
    if (String(arquivo.id_acordo) !== String(idAcordo)) continue;
    const situacao = String(arquivo.situacao || 'ativa').toLowerCase();
    if (situacao !== 'ativa') continue;
    if (abaixoDaVersao !== undefined && Number(arquivo.versao) >= Number(abaixoDaVersao)) continue;
    atualizar('Arquivos', 'id_arquivo', arquivo.id_arquivo, { situacao: 'superada' });
    marcados += 1;
  }
  return marcados;
}

// Proxima versao de documento: nunca reutiliza numero ja gasto, nem por
// geracao anterior nem por falha (secao 5.1, pratica 2).
function proximaVersaoDocumento(acordo) {
  const gastas = lerTodos('Arquivos')
    .filter((a) => String(a.id_acordo) === String(acordo.id_acordo))
    .map((a) => Number(a.versao) || 0);
  return Math.max(Number(acordo.versao) || 1, ...gastas.map((v) => v + 1));
}

// Marca de geracao em andamento, por acordo, em Script Properties. Garante uma
// unica geracao por acordo por vez (secao 5.1, pratica 1) sem segurar a trava
// global durante o trabalho no Drive, que leva dezenas de segundos. Marca mais
// velha que o limite de execucao do Apps Script (6 min) e de execucao morta.
const PREFIXO_GERACAO = 'GERACAO_';
const VALIDADE_DA_MARCA_MS = 7 * 60 * 1000;

export function exigirGeracaoLivre(idAcordo) {
  const marca = Number(propriedades().getProperty(`${PREFIXO_GERACAO}${idAcordo}`)) || 0;
  if (marca && Date.now() - marca < VALIDADE_DA_MARCA_MS) {
    throw new Error('GERACAO_EM_ANDAMENTO: aguarde a geracao deste acordo terminar');
  }
}

function propriedades() {
  return PropertiesService.getScriptProperties();
}

function reservarGeracao(idAcordo, parametros) {
  return comTrava(() => {
    const acordo = lerTodos('Acordos').find((a) => String(a.id_acordo) === String(idAcordo));
    if (!acordo) throw new Error('ACORDO_NAO_ENCONTRADO');
    exigirVersaoEsperada(acordo, parametros);
    if (!ETAPAS_QUE_GERAM.includes(String(acordo.status || 'rascunho'))) {
      throw new Error(`GERACAO_FORA_DA_ETAPA: ${acordo.status}`);
    }
    exigirGeracaoLivre(idAcordo);
    propriedades().setProperty(`${PREFIXO_GERACAO}${idAcordo}`, String(Date.now()));
    garantirColuna('Arquivos', 'situacao');
    const versao = proximaVersaoDocumento(acordo);
    // A versao e reservada antes de tocar no Drive: se a geracao falhar, o
    // numero ja esta gasto e nao volta a ser usado.
    atualizar('Acordos', 'id_acordo', idAcordo, { versao, atualizado_em: new Date() });
    return { ...acordo, versao };
  });
}

function liberarGeracao(idAcordo) {
  try {
    propriedades().setProperty(`${PREFIXO_GERACAO}${idAcordo}`, '');
  } catch (erro) {
    // a marca expira sozinha; nao pode esconder o resultado da geracao
  }
}

function registrarFalha(idAcordo, conta, versao, erro) {
  comTrava(() => {
    // Linha que por acaso tenha entrado desta versao vira erro: nao pode sobrar
    // versao ativa incompleta.
    for (const arquivo of lerTodos('Arquivos')) {
      if (String(arquivo.id_acordo) === String(idAcordo) && Number(arquivo.versao) === Number(versao)) {
        atualizar('Arquivos', 'id_arquivo', arquivo.id_arquivo, { situacao: 'erro' });
      }
    }
    inserir('Arquivos', {
      id_arquivo: proximoId('Arquivos'),
      id_acordo: idAcordo,
      tipo: 'erro',
      versao,
      nome: `falha na geracao da versao ${versao}: ${type(erro)}`.slice(0, 300),
      url_drive: '',
      gerado_em: new Date(),
      gerado_por: conta,
      situacao: 'erro'
    });
    registrarEvento({
      conta,
      acao: 'gerarDocumentoFalhou',
      entidade: 'Acordos',
      idEntidade: idAcordo,
      depois: { versao, erro: type(erro).slice(0, 300) },
      justificativa: ''
    });
  });
}

// Uma geracao por acordo por vez; o trabalho no Drive roda fora da trava
// global, e so a reserva e o registro final passam por ela. Falha em qualquer
// ponto marca a versao como erro e preserva a versao anterior ativa (secao 11).
export function gerarDocumentoAcordo(idAcordo, conta, parametros) {
  const acordo = reservarGeracao(idAcordo, parametros);
  const versao = acordo.versao;
  try {
    const produto = produzirDocumentos(acordo);
    return comGravacaoProtegida(['Acordos', 'Arquivos', 'EventosAuditoria'],
      () => registrarVersao(acordo, conta, versao, produto));
  } catch (erro) {
    registrarFalha(idAcordo, conta, versao, erro);
    throw erro;
  } finally {
    liberarGeracao(idAcordo);
  }
}

// `sufixo` (1.0.20) so e usado pela reconstituicao: os arquivos recriados levam
// a marca no nome, para nunca se confundirem com a minuta original.
function produzirDocumentos(acordo, { sufixo = '' } = {}) {
  const idAcordo = acordo.id_acordo;
  const dataAssinatura = dataIso(acordo.data_envio || acordo.data_assinatura);

  const condicoes = lerTodos('Condicoes')
    .filter((c) => String(c.id_acordo) === String(idAcordo))
    .map((c) => ({
      tipo: c.tipo,
      bloco: Number(c.bloco) || undefined,
      meio: c.meio,
      valor: Number(c.valor),
      parcelas: Number(c.parcelas),
      primeiroVencimento: dataIso(c.primeiro_vencimento),
      temEntrada: String(c.tem_entrada).toLowerCase() === 'sim',
      valorEntrada: Number(c.valor_entrada) || 0,
      vencimentoEntrada: c.vencimento_entrada ? dataIso(c.vencimento_entrada) : undefined
    }));
  const exercicios = lerTodos('Exercicios')
    .filter((e) => String(e.id_acordo) === String(idAcordo))
    .map((e) => ({ ano: Number(e.ano), bloco: Number(e.bloco) || 1, rotulo: e.rotulo_bloco }));
  const processos = lerTodos('Processos').filter(
    (p) => String(p.id_acordo) === String(idAcordo)
  );

  const clausulas = montarClausulas({
    nomeExecutado: acordo.nome_executado,
    valorPrincipal: Number(acordo.valor_principal),
    dataAssinatura,
    exercicios,
    condicoes,
    desfecho: acordo.desfecho
  });

  qualificacaoExecutado(acordo); // QUALIFICACAO_INCOMPLETA antes de tocar no Drive (06/11/2026)
  const copia = DriveApp.getFileById(parametro('template_acordo_id')).makeCopy(
    `rascunho ${acordo.id_acordo} v${acordo.versao}${sufixo ? ` (${sufixo})` : ''}`
  );
  Docs.Documents.batchUpdate({ requests: [{ updateDocumentStyle: {
    documentStyle: { useFirstPageHeaderFooter: false, useEvenPageHeaderFooter: false },
    fields: 'useFirstPageHeaderFooter,useEvenPageHeaderFooter'
  } }] }, copia.getId());
  const documento = DocumentApp.openById(copia.getId());
  const corpo = documento.getBody();
  corpo.replaceText(MARCADOR_PRIMEIRA, clausulas.primeira);
  corpo.replaceText(MARCADOR_SEGUNDA, clausulas.segunda);
  corpo.replaceText(MARCADOR_TERCEIRA, clausulas.terceira);
  corpo.replaceText('\\{\\{NOME_EXECUTADO\\}\\}', acordo.nome_executado);
  corpo.replaceText('\\{\\{PROCESSOS\\}\\}', processos.map((p) => p.cnj).join(' e '));
  // A data do documento e a data de envio: o formulario nao pede mais data de
  // assinatura, entao ler acordo.data_assinatura imprimia "undefined".
  corpo.replaceText('\\{\\{DATA_ASSINATURA\\}\\}', formatarDataBr(dataAssinatura));
  const blocos = formatarTermoDocumento(documento, acordo);

  const marca = sufixo ? ` (${sufixo})` : '';
  const nomePdf = nomeDoArquivo(acordo.nome_executado, 'acordo', dataAssinatura).replace(/\.pdf$/, `${marca}.pdf`);
  const nomeDocx = nomeDoArquivo(acordo.nome_executado, 'acordo', dataAssinatura, 'docx')
    .replace(/\.docx$/, `${marca}.docx`);
  const pastaMes = pastaDoAcervo(dataAssinatura);
  const destino = pastaDoCaso(pastaMes, acordo.nome_executado);
  const pdfBlob = copia.getAs(MimeType.PDF).setName(nomePdf);
  const pdfSalvo = destino.createFile(pdfBlob);
  // O Word e gerado na mesma operacao, para o advogado poder ajustar o texto
  // antes de assinar. O PDF e o artefato de envio e de protocolo.
  // O Word usa os mesmos blocos formatados do Google Docs/PDF.
  let docxSalvo = null;
  let erroDocx = '';
  let viaDocx = '';
  try {
    const docxBlob = exportarDocxDoAcordo(blocos, nomeDocx, `Acordo ${acordo.id_acordo}`);
    docxSalvo = destino.createFile(docxBlob);
    viaDocx = 'ooxml_nativo';
  } catch (erro) {
    // O PDF nao pode ser perdido por causa do Word: a falha fica registrada e
    // o fluxo segue.
    erroDocx = type(erro);
  }
  copia.moveTo(destino);
  return { copia, pdfSalvo, docxSalvo, erroDocx, viaDocx, nomePdf, nomeDocx };
}

function registrarVersao(acordo, conta, versao, produto) {
  const idAcordo = acordo.id_acordo;
  const atual = lerTodos('Acordos').find(a => String(a.id_acordo) === String(idAcordo));
  if (!atual || Number(atual.versao) !== Number(versao) ||
      atual.status !== acordo.status || String(atual.arquivado).toLowerCase() === 'sim') {
    throw new Error('VERSAO_DESATUALIZADA: o acordo mudou durante a geracao; gere novamente');
  }
  const { copia, pdfSalvo, docxSalvo, erroDocx, viaDocx, nomePdf, nomeDocx } = produto;
  inserir('Arquivos', {
    id_arquivo: proximoId('Arquivos'),
    id_acordo: idAcordo,
    tipo: 'doc_editavel',
    versao,
    nome: copia.getName(),
    url_drive: copia.getUrl(),
    gerado_em: new Date(),
    gerado_por: conta,
    situacao: 'ativa'
  });
  inserir('Arquivos', {
    id_arquivo: proximoId('Arquivos'),
    id_acordo: idAcordo,
    tipo: 'docx',
    versao,
    nome: docxSalvo ? nomeDocx : `falha ao gerar ${nomeDocx}: ${erroDocx}`,
    url_drive: docxSalvo ? docxSalvo.getUrl() : '',
    gerado_em: new Date(),
    gerado_por: conta,
    situacao: docxSalvo ? 'ativa' : 'erro'
  });
  inserir('Arquivos', {
    id_arquivo: proximoId('Arquivos'),
    id_acordo: idAcordo,
    tipo: 'pdf_minuta',
    versao,
    nome: nomePdf,
    url_drive: pdfSalvo.getUrl(),
    gerado_em: new Date(),
    gerado_por: conta,
    situacao: 'ativa'
  });
  // So depois de a nova versao estar gravada, as anteriores passam a
  // superadas: sobra uma unica versao ativa, e nunca nenhuma.
  marcarArquivosSuperados(idAcordo, versao);
  atualizar('Acordos', 'id_acordo', idAcordo, {
    status: 'minuta_gerada',
    atualizado_em: new Date()
  });
  registrarEvento({
    conta,
    acao: 'gerarDocumento',
    entidade: 'Acordos',
    idEntidade: idAcordo,
    depois: { versao, pdf: nomePdf, docx: nomeDocx },
    justificativa: ''
  });
  return {
    docUrl: copia.getUrl(),
    pdfUrl: pdfSalvo.getUrl(),
    docxUrl: docxSalvo ? docxSalvo.getUrl() : '',
    erroDocx,
    viaDocx,
    nomePdf,
    nomeDocx,
    versao
  };
}

// ---------------------------------------------------------------------------
// 1.0.20 (10/12/2026) — minuta excluida do Drive.
//
// Os arquivos do termo sao criados no Drive de quem gerou (o app roda como
// quem acessa). Quando a dona os exclui, o link do cartao passa a abrir "O
// arquivo solicitado foi excluido" (relato da Edna, 10/12/2026: ACO-00195 e
// ACO-00207 na lixeira da operadora; ACO-00188 excluido em definitivo). O
// Gerador nunca apaga minuta. A abertura agora passa por aqui:
//   1. arquivo existe e esta fora da lixeira -> abre o original;
//   2. esta na lixeira e quem abre e a dona -> restaura (com os irmaos da
//      mesma versao) e abre;
//   3. senao -> reconstitui a versao a partir da Base, sem mudar etapa nem
//      numero de versao; so substitui, na aba Arquivos, o que estiver perdido.
// O texto reconstituido usa o modelo de clausulas vigente; o aviso para
// conferir com o PDF assinado fica na tela (escolha do titular, 10/12/2026).
// ---------------------------------------------------------------------------

export const TIPOS_DO_TERMO = ['doc_editavel', 'docx', 'pdf_minuta'];

export function idDoEndereco(url) {
  const achado = String(url || '').match(/\/d\/([A-Za-z0-9_-]+)/);
  return achado ? achado[1] : '';
}

// estado: 'ok' | 'lixeira' | 'inacessivel' (excluido em definitivo ou sem acesso)
function situacaoNoDrive(url) {
  const id = idDoEndereco(url);
  if (!id) return { estado: 'inacessivel' };
  let arquivo;
  try {
    arquivo = DriveApp.getFileById(id);
  } catch (erro) {
    return { estado: 'inacessivel' };
  }
  // A API e a fonte certa (ver driveEstado.js); o DriveApp so na falta dela.
  const api = estadoPelaApi(id);
  if (api) return { estado: api.estado, dona: api.dona, arquivo, id };
  return { estado: arquivo.isTrashed() ? 'lixeira' : 'ok', dona: null, arquivo, id };
}

// So a dona consegue tirar da lixeira; para as demais contas o Drive recusa e
// a reconstituicao assume. A conferencia depois do pedido usa a mesma fonte.
function tentarRestaurar(situacao) {
  if (situacao.estado !== 'lixeira' || situacao.dona === false) return false;
  try {
    situacao.arquivo.setTrashed(false);
    const depois = estadoPelaApi(situacao.id);
    return depois ? depois.estado === 'ok' : !situacao.arquivo.isTrashed();
  } catch (erro) {
    return false;
  }
}

function registrosDaVersao(idAcordo, versao) {
  return lerTodos('Arquivos').filter((a) =>
    String(a.id_acordo) === String(idAcordo) &&
    Number(a.versao) === Number(versao) &&
    TIPOS_DO_TERMO.includes(String(a.tipo)) &&
    ['', 'ativa'].includes(String(a.situacao || '').toLowerCase()));
}

export const AVISO_RECONSTITUIDO =
  'O arquivo original foi excluído do Drive de quem o gerou. O Gerador recriou esta versão a partir dos ' +
  'dados do acordo, com o modelo de cláusulas atual: confira com o PDF assinado antes de usar.';
export const AVISO_RESTAURADO = 'O arquivo estava na lixeira de quem o gerou e foi restaurado.';
export const AVISO_BACKUP =
  'O arquivo original foi excluído do Drive de quem o gerou. Abrindo a cópia de segurança guardada no Drive do ' +
  'titular (somente leitura): para editar, use Arquivo > Fazer uma cópia.';

export function abrirArquivoDoAcordo(idArquivo, conta) {
  if (!/^ARQ-\d{3,}$/.test(String(idArquivo || ''))) throw new Error('ARQUIVO_INVALIDO');
  const registro = lerTodos('Arquivos').find((a) => String(a.id_arquivo) === String(idArquivo));
  if (!registro || !TIPOS_DO_TERMO.includes(String(registro.tipo))) throw new Error('ARQUIVO_NAO_ENCONTRADO');

  const situacao = situacaoNoDrive(registro.url_drive);
  if (situacao.estado === 'ok') return { url: registro.url_drive, como: 'original' };

  if (tentarRestaurar(situacao)) {
    // Os tres arquivos da versao costumam ir juntos para a lixeira.
    const restaurados = [registro.id_arquivo];
    for (const irmao of registrosDaVersao(registro.id_acordo, registro.versao)) {
      if (String(irmao.id_arquivo) === String(registro.id_arquivo)) continue;
      if (tentarRestaurar(situacaoNoDrive(irmao.url_drive))) restaurados.push(irmao.id_arquivo);
    }
    comTrava(() => registrarEvento({
      conta,
      acao: 'restaurarArquivo',
      entidade: 'Acordos',
      idEntidade: registro.id_acordo,
      depois: { versao: registro.versao, arquivos: restaurados },
      justificativa: ''
    }));
    return { url: registro.url_drive, como: 'restaurado', aviso: AVISO_RESTAURADO };
  }

  // Copia de seguranca na conta do titular (rotina backupArquivos): e o texto
  // exato do original, inclusive com as edicoes da operadora; vem antes da
  // reconstituicao, que usa o modelo atual.
  const copia = copiaDeSeguranca(idDoEndereco(registro.url_drive));
  if (copia) return { url: copia, como: 'backup', aviso: AVISO_BACKUP };

  const urls = reconstituirVersao(registro, conta);
  if (!urls[registro.tipo]) throw new Error('RECONSTITUICAO_SEM_ARQUIVO: ' + registro.tipo);
  return { url: urls[registro.tipo], como: 'reconstituido', aviso: AVISO_RECONSTITUIDO };
}

function reconstituirVersao(registro, conta) {
  const idAcordo = registro.id_acordo;
  const versao = Number(registro.versao) || 1;
  comTrava(() => {
    exigirGeracaoLivre(idAcordo);
    propriedades().setProperty(`${PREFIXO_GERACAO}${idAcordo}`, String(Date.now()));
  });
  try {
    const acordo = lerTodos('Acordos').find((a) => String(a.id_acordo) === String(idAcordo));
    if (!acordo) throw new Error('ACORDO_NAO_ENCONTRADO');
    const hoje = Utilities.formatDate(new Date(), 'America/Fortaleza', 'dd-MM-yyyy');
    const produto = produzirDocumentos({ ...acordo, versao }, { sufixo: `reconstituido ${hoje}` });
    const novos = { doc_editavel: produto.copia, docx: produto.docxSalvo, pdf_minuta: produto.pdfSalvo };
    return comGravacaoProtegida(['Arquivos', 'EventosAuditoria'], () => {
      garantirColuna('Arquivos', 'situacao');
      const daVersao = registrosDaVersao(idAcordo, versao);
      const urls = {};
      const substituidos = [];
      for (const tipo of TIPOS_DO_TERMO) {
        const atual = daVersao.find((a) => String(a.tipo) === tipo);
        const novo = novos[tipo];
        const perdido = !atual || situacaoNoDrive(atual.url_drive).estado !== 'ok';
        if (perdido && novo) {
          if (atual) atualizar('Arquivos', 'id_arquivo', atual.id_arquivo, { situacao: 'excluida' });
          inserir('Arquivos', {
            id_arquivo: proximoId('Arquivos'),
            id_acordo: idAcordo,
            tipo,
            versao,
            nome: novo.getName(),
            url_drive: novo.getUrl(),
            gerado_em: new Date(),
            gerado_por: conta,
            situacao: 'ativa'
          });
          urls[tipo] = novo.getUrl();
          substituidos.push(tipo);
        } else {
          // Original intacto: a copia recem-criada sobraria duplicada no acervo.
          if (novo) {
            try { novo.setTrashed(true); } catch (erro) { /* copia nossa; sobra sem dano */ }
          }
          urls[tipo] = atual ? atual.url_drive : '';
        }
      }
      registrarEvento({
        conta,
        acao: 'reconstituirDocumento',
        entidade: 'Acordos',
        idEntidade: idAcordo,
        depois: { versao, substituidos, origem: registro.id_arquivo },
        justificativa: 'arquivo original excluido do Drive'
      });
      return urls;
    });
  } finally {
    liberarGeracao(idAcordo);
  }
}
