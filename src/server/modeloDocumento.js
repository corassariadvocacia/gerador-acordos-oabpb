import { estruturarTermo, formatoBloco, PAGINA_OABPB, segmentosDoBloco, RODAPE_OABPB } from '../lib/modeloTermo.js';
import { TIMBRE_OABPB } from '../lib/timbreOabpb.js';

export function timbrar(secao, nome, largura, altura) {
  secao.clear();
  const p = secao.getChild(0).asParagraph();
  p.setAlignment(DocumentApp.HorizontalAlignment.CENTER).setSpacingBefore(0).setSpacingAfter(0);
  p.appendInlineImage(Utilities.newBlob(Utilities.base64Decode(TIMBRE_OABPB[nome]), 'image/png', `${nome}.png`))
    .setWidth(largura).setHeight(altura);
}

// Rodapé em texto com a nova sede (06/11/2026); reaproveita o parágrafo que a seção já traz.
export function rodapeInstitucional(secao) {
  secao.clear();
  RODAPE_OABPB.linhas.forEach((linha, indice) => {
    const p = indice === 0 ? secao.getChild(0).asParagraph() : secao.appendParagraph('');
    p.setText(linha.texto);
    p.setAlignment(DocumentApp.HorizontalAlignment.CENTER).setLineSpacing(1).setSpacingBefore(0).setSpacingAfter(0);
    p.editAsText().setFontFamily(RODAPE_OABPB.fonte).setFontSize(RODAPE_OABPB.tamanho)
      .setForegroundColor(RODAPE_OABPB.cor).setBold(linha.negrito);
  });
}

export function formatarTermoDocumento(documento, acordo) {
  const corpo = documento.getBody();
  const textos = [];
  for (let i = 0; i < corpo.getNumChildren(); i++) {
    const elemento = corpo.getChild(i);
    if (elemento.getType() !== DocumentApp.ElementType.PARAGRAPH && elemento.getType() !== DocumentApp.ElementType.LIST_ITEM) {
      throw new Error('MODELO_INCOMPATIVEL: o termo deve conter paragrafos, sem tabelas no corpo');
    }
    textos.push(elemento.getText());
  }
  const blocos = estruturarTermo(textos, acordo);
  corpo.clear();
  corpo.setPageWidth(PAGINA_OABPB.largura).setPageHeight(PAGINA_OABPB.altura)
    .setMarginTop(PAGINA_OABPB.superior).setMarginBottom(PAGINA_OABPB.inferior)
    .setMarginLeft(PAGINA_OABPB.esquerda).setMarginRight(PAGINA_OABPB.direita);
  blocos.forEach((bloco, indice) => {
    const p = indice === 0 ? corpo.getChild(0).asParagraph() : corpo.appendParagraph(bloco.texto);
    if (indice === 0) p.setText(bloco.texto);
    const f = formatoBloco(bloco);
    p.setAlignment(f.alinhamento === 'center' ? DocumentApp.HorizontalAlignment.CENTER : DocumentApp.HorizontalAlignment.JUSTIFY)
      .setLineSpacing(f.entrelinha).setSpacingBefore(f.antes).setSpacingAfter(f.depois)
      .setIndentStart(0).setIndentEnd(0).setIndentFirstLine(f.recuo);
    if (bloco.texto) {
      const texto = p.editAsText().setFontFamily('Work Sans').setFontSize(f.tamanho).setBold(f.negrito);
      // Trechos com negrito/tamanho próprios (prefixo da cláusula, OAB, nome, ato em 14 pt).
      for (const s of segmentosDoBloco(bloco)) {
        if (s.negrito !== f.negrito) texto.setBold(s.inicio, s.fim - 1, s.negrito);
        if (s.tamanho !== f.tamanho) texto.setFontSize(s.inicio, s.fim - 1, s.tamanho);
      }
    }
  });
  timbrar(documento.getHeader() || documento.addHeader(), 'logo_oabpb', 202, 105);
  rodapeInstitucional(documento.getFooter() || documento.addFooter());
  const id = documento.getId();
  documento.saveAndClose();
  // O DocumentApp nao expoe as regras de quebra de paragrafo ou a distancia
  // do cabeçalho. A API Docs aplica esses detalhes apos o fechamento.
  let inicio = 1;
  const requests = blocos.map(bloco => {
    const f = formatoBloco(bloco);
    const fim = inicio + bloco.texto.length + 1;
    const request = { updateParagraphStyle: {
      range: { startIndex: inicio, endIndex: fim },
      paragraphStyle: { keepWithNext: f.manterProximo, keepLinesTogether: f.manterJunto, avoidWidowAndOrphan: true },
      fields: 'keepWithNext,keepLinesTogether,avoidWidowAndOrphan'
    } };
    inicio = fim;
    return request;
  });
  requests.push({ updateDocumentStyle: {
    documentStyle: { marginHeader: { magnitude: 22.7, unit: 'PT' }, marginFooter: { magnitude: 14.15, unit: 'PT' },
      useFirstPageHeaderFooter: false, useEvenPageHeaderFooter: false },
    fields: 'marginHeader,marginFooter,useFirstPageHeaderFooter,useEvenPageHeaderFooter'
  } });
  Docs.Documents.batchUpdate({ requests }, id);
  return blocos;
}
