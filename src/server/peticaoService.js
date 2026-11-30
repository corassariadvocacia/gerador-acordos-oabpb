// Peticao pos-acordo pedida na Central (1.0.17, 29/11/2026): abre com o texto redigido pela analise
// e com os dados do acordo gravado; emite Google Docs, PDF e Word no padrao da OAB/PB, na pasta do
// caso. Nada e protocolado aqui: a peca vai para conferencia e protocolo pelo Procurador.
import { lerTodos, parametro } from './Datastore.js';
import { registrarEvento } from './auditoria.js';
import { pedidoDaCentral, registrarNaCentral } from './centralService.js';
import { formatoBloco, segmentosDoBloco, PAGINA_OABPB } from '../lib/modeloTermo.js';
import { montarPartesDocx, largurasDasColunas } from '../lib/docx.js';
import { timbrar, rodapeInstitucional } from './modeloDocumento.js';
import { nomeDoArquivo, pastaDoMes } from './nomeArquivo.js';
import {
  SUBTIPOS_PETICAO, avisosDeCoerencia, conferirEstrutura, estruturarPeticao, lacunasDoTexto
} from '../lib/peticaoCentral.js';

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

function digitos(v) {
  return String(v == null ? '' : v).replace(/\D/g, '');
}

function mesmaInscricao(a, b) {
  const p = (x) => String(x || '').toUpperCase().replace(/[.\s]/g, '').match(/^0*(\d+)-?([A-Z]?)/) || [];
  const x = p(a), y = p(b);
  return x[1] && x[1] === y[1] && (x[2] || '') === (y[2] || '');
}

// Acordo mais recente da inscricao, com o resumo das parcelas confirmadas.
export function acordoDaInscricao(inscricao) {
  const acordos = lerTodos('Acordos')
    .filter((a) => mesmaInscricao(a.oab, inscricao) && String(a.status) !== 'arquivado' &&
      String(a.arquivado || '').toLowerCase() !== 'sim')
    .sort((a, b) => String(b.id_acordo).localeCompare(String(a.id_acordo)));
  const a = acordos[0];
  if (!a) return null;
  const parcelas = lerTodos('Parcelas').filter((p) => String(p.id_acordo) === String(a.id_acordo));
  const principais = parcelas.filter((p) => !/taxa|honor|custa/i.test(String(p.tipo || p.tipo_parcela || p.condicao || '')));
  const base = principais.length ? principais : parcelas;
  const processos = lerTodos('Processos').filter((p) => String(p.id_acordo) === String(a.id_acordo)).map((p) => String(p.cnj));
  return {
    id: String(a.id_acordo), status: String(a.status || ''), nome: String(a.nome_executado || ''),
    desfecho: String(a.desfecho || ''), processos,
    // 30/11/2026: acordo no cartao (qualquer numero de parcelas) -> peticao de extincao (regra do titular)
    cartao: String(a.desfecho || '') === 'adimplemento_cartao' ||
      lerTodos('Condicoes').some((c) => String(c.id_acordo) === String(a.id_acordo) && /cart/i.test(String(c.meio || ''))),
    parcelasTotal: base.length,
    parcelasPagas: base.filter((p) => String(p.situacao).toLowerCase() === 'confirmada').length
  };
}

function textoDaMinuta(pedido) {
  if (!pedido.minuta_id) return '';
  return DriveApp.getFileById(String(pedido.minuta_id)).getBlob().getDataAsString('UTF-8');
}

export function prefillPeticao(id, usuario) {
  const pedido = pedidoDaCentral(id, usuario);
  if (String(pedido.tipo) !== 'peticao') throw new Error('PEDIDO_SEM_PETICAO: este pedido não é de petição');
  const subtipo = String(pedido.subtipo || '');
  const texto = textoDaMinuta(pedido);
  const acordo = acordoDaInscricao(pedido.inscricao);
  const avisos = [];
  if (!texto.trim()) avisos.push('A análise não trouxe o texto da petição: peça um ajuste na Central.');
  avisos.push(...avisosDeCoerencia(subtipo, acordo, texto));
  const lacunas = lacunasDoTexto(texto);
  if (lacunas.length) avisos.push(`O texto tem lacunas a resolver antes de emitir: ${lacunas.join(', ')}.`);
  return {
    tipo: 'peticao', pedido: String(pedido.id), inscricao: String(pedido.inscricao), subtipo,
    subtipoRotulo: SUBTIPOS_PETICAO[subtipo] || subtipo,
    descricao: subtipo === 'personalizada' ? String(pedido.observacao || '') : '',
    texto, acordo, avisos
  };
}

function alinhamento(f) {
  if (f.alinhamento === 'center') return DocumentApp.HorizontalAlignment.CENTER;
  if (f.alinhamento === 'right') return DocumentApp.HorizontalAlignment.RIGHT;
  if (f.alinhamento === 'left') return DocumentApp.HorizontalAlignment.LEFT;
  return DocumentApp.HorizontalAlignment.JUSTIFY;
}

function escreverTabela(corpo, bloco) {
  const linhas = bloco.linhas.filter((l) => l.length);
  const n = Math.max(...linhas.map((l) => l.length));
  const cheias = linhas.map((l) => Array.from({ length: n }, (_, i) => String(l[i] || '')));
  const tabela = corpo.appendTable(cheias);
  const larguras = largurasDasColunas(cheias).map((tw) => tw / 20);
  tabela.setBorderWidth(0.5).setBorderColor('#000000');
  larguras.forEach((pt, i) => tabela.setColumnWidth(i, pt));
  for (let r = 0; r < tabela.getNumRows(); r++) {
    const linha = tabela.getRow(r);
    for (let c = 0; c < linha.getNumCells(); c++) {
      const celula = linha.getCell(c).setPaddingLeft(4.25).setPaddingRight(4.25).setPaddingTop(2).setPaddingBottom(2)
        .setVerticalAlignment(DocumentApp.VerticalAlignment.CENTER);
      for (let k = 0; k < celula.getNumChildren(); k++) {
        const p = celula.getChild(k).asParagraph();
        p.setAlignment(DocumentApp.HorizontalAlignment.CENTER).setLineSpacing(1).setSpacingBefore(0).setSpacingAfter(0);
        p.editAsText().setFontFamily('Work Sans').setFontSize(10).setBold(r === 0);
      }
    }
  }
}

function escreverBlocos(documento, blocos) {
  const corpo = documento.getBody();
  corpo.clear();
  corpo.setPageWidth(PAGINA_OABPB.largura).setPageHeight(PAGINA_OABPB.altura)
    .setMarginTop(PAGINA_OABPB.superior).setMarginBottom(PAGINA_OABPB.inferior)
    .setMarginLeft(PAGINA_OABPB.esquerda).setMarginRight(PAGINA_OABPB.direita);
  let primeiro = true;
  for (const bloco of blocos) {
    if (bloco.tipo === 'tabela') { escreverTabela(corpo, bloco); continue; }
    const p = primeiro ? corpo.getChild(0).asParagraph() : corpo.appendParagraph(bloco.texto);
    if (primeiro) p.setText(bloco.texto);
    primeiro = false;
    const f = formatoBloco(bloco);
    p.setAlignment(alinhamento(f)).setLineSpacing(f.entrelinha).setSpacingBefore(f.antes).setSpacingAfter(f.depois)
      .setIndentStart(f.recuoEsquerdo || 0).setIndentEnd(0).setIndentFirstLine((f.recuoEsquerdo || 0) + f.recuo);
    if (bloco.texto) {
      const t = p.editAsText().setFontFamily('Work Sans').setFontSize(f.tamanho).setBold(f.negrito).setItalic(!!f.italico);
      for (const s of segmentosDoBloco(bloco)) {
        if (s.negrito !== f.negrito) t.setBold(s.inicio, s.fim - 1, s.negrito);
        if (s.tamanho !== f.tamanho) t.setFontSize(s.inicio, s.fim - 1, s.tamanho);
      }
    }
  }
  timbrar(documento.getHeader() || documento.addHeader(), 'logo_oabpb', 202, 105);
  rodapeInstitucional(documento.getFooter() || documento.addFooter());
}

// O DocumentApp nao expoe "manter com o proximo" nem borda de paragrafo: a API Docs aplica depois de
// fechar, casando cada paragrafo do documento com o seu bloco pelo texto (tabelas ficam de fora).
function aplicarRegrasDePagina(idDoc, blocos) {
  const doc = Docs.Documents.get(idDoc);
  const fila = blocos.filter((b) => b.tipo !== 'tabela');
  const borda = { color: { color: { rgbColor: { red: 0, green: 0, blue: 0 } } }, width: { magnitude: 0.5, unit: 'PT' },
    padding: { magnitude: 4, unit: 'PT' }, dashStyle: 'SOLID' };
  const requests = [];
  let k = 0;
  for (const elemento of doc.body.content || []) {
    if (!elemento.paragraph || k >= fila.length) continue;
    const texto = (elemento.paragraph.elements || []).map((e) => (e.textRun && e.textRun.content) || '').join('').replace(/\n$/, '');
    if (texto !== fila[k].texto) continue;
    const f = formatoBloco(fila[k]);
    const estilo = { keepWithNext: !!f.manterProximo, keepLinesTogether: !!f.manterJunto, avoidWidowAndOrphan: true };
    let campos = 'keepWithNext,keepLinesTogether,avoidWidowAndOrphan';
    if (f.borda) {
      Object.assign(estilo, { borderTop: borda, borderBottom: borda, borderLeft: borda, borderRight: borda, borderBetween: { ...borda, width: { magnitude: 0, unit: 'PT' } } });
      campos += ',borderTop,borderBottom,borderLeft,borderRight,borderBetween';
    }
    requests.push({ updateParagraphStyle: { range: { startIndex: elemento.startIndex, endIndex: elemento.endIndex }, paragraphStyle: estilo, fields: campos } });
    k++;
  }
  requests.push({ updateDocumentStyle: { documentStyle: { marginHeader: { magnitude: 22.7, unit: 'PT' }, marginFooter: { magnitude: 14.15, unit: 'PT' },
    useFirstPageHeaderFooter: false, useEvenPageHeaderFooter: false }, fields: 'marginHeader,marginFooter,useFirstPageHeaderFooter,useEvenPageHeaderFooter' } });
  Docs.Documents.batchUpdate({ requests }, idDoc);
  return k;
}

function pastaDestino(acordo, nome, hoje) {
  const raiz = DriveApp.getFolderById(parametro('pasta_acervo_id'));
  const nomeMes = pastaDoMes(hoje);
  const meses = raiz.getFoldersByName(nomeMes);
  const mes = meses.hasNext() ? meses.next() : raiz.createFolder(nomeMes);
  const pastas = mes.getFoldersByName(nome);
  return pastas.hasNext() ? pastas.next() : mes.createFolder(nome);
}

export function emitirPeticao(id, texto, usuario) {
  const pedido = pedidoDaCentral(id, usuario);
  if (String(pedido.tipo) !== 'peticao') throw new Error('PEDIDO_SEM_PETICAO: este pedido não é de petição');
  const conteudo = String(texto || '');
  const lacunas = lacunasDoTexto(conteudo);
  if (lacunas.length) throw new Error(`PECA_COM_LACUNA: resolva antes de emitir — ${lacunas.join(', ')}`);
  const blocos = estruturarPeticao(conteudo);
  const faltas = conferirEstrutura(blocos);
  if (faltas.length) throw new Error(`PECA_INCOMPLETA: falta ${faltas.join('; ')}`);
  const acordo = acordoDaInscricao(pedido.inscricao);
  const executado = blocos.find((b) => b.tipo === 'identificacao' && /^Executad[oa]:/i.test(b.texto));
  const nome = (acordo && acordo.nome) || (executado ? executado.texto.split(':').slice(1).join(':').trim() : `INSCRICAO ${pedido.inscricao}`);
  const hoje = Utilities.formatDate(new Date(), 'America/Fortaleza', 'yyyy-MM-dd');
  const subtipo = String(pedido.subtipo || 'peticao');
  const rotuloArquivo = `peticao ${subtipo}`;
  const destino = pastaDestino(acordo, nome, hoje);
  const documento = DocumentApp.create(nomeDoArquivo(nome, rotuloArquivo, hoje, 'gdoc').replace(/\.gdoc$/, ''));
  escreverBlocos(documento, blocos);
  const idDoc = documento.getId();
  documento.saveAndClose();
  aplicarRegrasDePagina(idDoc, blocos);
  const arquivoDoc = DriveApp.getFileById(idDoc);
  arquivoDoc.moveTo(destino);
  const pdf = destino.createFile(arquivoDoc.getAs(MimeType.PDF).setName(nomeDoArquivo(nome, rotuloArquivo, hoje)));
  let docx = null;
  try {
    const partes = montarPartesDocx({ blocos, titulo: `Petição ${pedido.id}` });
    const blobs = partes.map((parte) => parte.conteudoBase64
      ? Utilities.newBlob(Utilities.base64Decode(parte.conteudoBase64), 'image/png', parte.nome)
      : Utilities.newBlob(parte.conteudo, 'text/xml', parte.nome));
    const nomeDocx = nomeDoArquivo(nome, rotuloArquivo, hoje, 'docx');
    docx = destino.createFile(Utilities.zip(blobs, nomeDocx).setContentType(DOCX_MIME).setName(nomeDocx));
  } catch (erro) {
    docx = null;   // o PDF e o artefato de protocolo; o Word e conveniencia
  }
  const links = { doc: arquivoDoc.getUrl(), pdf: pdf.getUrl(), docx: docx ? docx.getUrl() : '', pasta: destino.getUrl() };
  registrarEvento({ conta: usuario.email, acao: 'peticao_da_central', entidade: 'Acordos', idEntidade: acordo ? acordo.id : `INSC ${pedido.inscricao}`,
    depois: { pedido: pedido.id, subtipo, pdf: pdf.getId() } });
  registrarNaCentral(usuario.email, pedido.id, 'gerador_emitiu_peticao', `${subtipo} · ${pdf.getName()}`);
  return { pedido: String(pedido.id), arquivo: pdf.getName(), links };
}
