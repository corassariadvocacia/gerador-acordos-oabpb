// Gerador de .docx (OOXML) sem dependencia externa e sem conversao do Google.
//
// Por que existe: neste projeto as tres vias de conversao foram testadas e
// recusadas pelo ambiente (DriveApp.getAs para .docx, API do Drive via
// UrlFetchApp, que exige novo consentimento, e o servico avancado, que nao
// interpreta resposta binaria). Montar o pacote OOXML nos mesmos termos do
// documento do Google entrega o Word pronto, de forma deterministica.
//
// A4 e timbre OAB/PB; os blocos preservam a mesma hierarquia do Google Docs.
const A4_LARGURA = 11906;
const A4_ALTURA = 16838;
import { TIMBRE_OABPB } from './timbreOabpb.js';
import { formatoBloco, segmentosDoBloco, RODAPE_OABPB } from './modeloTermo.js';

const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

function escaparXml(texto) {
  return String(texto)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    // Caracteres de controle nao sao validos em XML e quebrariam o arquivo.
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
}

function run(texto, negrito = false, tamanho = 12, italico = false) {
  return '<w:r><w:rPr><w:rFonts w:ascii="Work Sans" w:hAnsi="Work Sans" w:cs="Work Sans"/>' +
    `<w:sz w:val="${tamanho * 2}"/>${negrito ? '<w:b/>' : ''}${italico ? '<w:i/>' : ''}</w:rPr>` +
    '<w:t xml:space="preserve">' + escaparXml(texto) + '</w:t></w:r>';
}

const BORDA_SIMPLES = '<w:pBdr>' + ['top', 'left', 'bottom', 'right']
  .map((lado) => `<w:${lado} w:val="single" w:sz="4" w:space="4" w:color="000000"/>`).join('') + '</w:pBdr>';

function paragrafo(valor) {
  const bloco = typeof valor === 'string' ? { texto: valor } : valor;
  if (bloco.tipo === 'tabela') return tabela(bloco);
  const conteudo = String(bloco.texto || '');
  if (!conteudo.trim() && !bloco.tipo) return '<w:p/>';
  const f = formatoBloco(bloco);
  const runs = segmentosDoBloco({ ...bloco, texto: conteudo }).map((s) => run(s.texto, s.negrito, s.tamanho, !!f.italico)).join('');
  const esquerda = f.recuoEsquerdo ? ` w:left="${Math.round(f.recuoEsquerdo * 20)}"` : '';
  return '<w:p><w:pPr>' + (f.borda ? BORDA_SIMPLES : '') +
    `<w:jc w:val="${f.alinhamento}"/><w:spacing w:before="${f.antes * 20}" w:after="${f.depois * 20}" w:line="${Math.round(f.entrelinha * 240)}" w:lineRule="auto"/>` +
    `<w:ind${esquerda} w:firstLine="${f.recuo * 20}"/><w:widowControl/>` +
    (f.manterProximo ? '<w:keepNext/>' : '') + (f.manterJunto ? '<w:keepLines/>' : '') +
    '</w:pPr>' + runs + '</w:p>';
}

// Largura util da mancha (A4 menos as margens de 1701 twips) e larguras das colunas calibradas pelo
// conteudo mais longo de cada uma (regra do titular de 11/09/2026), com piso para nao quebrar palavra.
export const MANCHA_TWIPS = A4_LARGURA - 1701 * 2;
// Cada coluna recebe primeiro o minimo para a sua palavra mais longa e o cabecalho caberem numa linha
// (data nunca quebra no meio: correcao do titular de 11/09/2026); o que sobra da mancha vai para as
// colunas de texto, na proporcao do conteudo mais longo de cada uma.
const TWIPS_POR_CARACTERE_10PT = 118;   // Work Sans 10 pt, largura media com folga
const MARGENS_DA_CELULA = 85 * 2 + 60;
export function largurasDasColunas(linhas, total = MANCHA_TWIPS) {
  const n = Math.max(...linhas.map((l) => l.length));
  const coluna = (i) => linhas.map((l) => String(l[i] || ''));
  const minimos = Array.from({ length: n }, (_, i) => {
    const palavras = coluna(i).flatMap((t) => t.split(/\s+/));
    const maiorPalavra = Math.max(4, ...palavras.map((p) => p.length));
    const cabecalho = String(linhas[0][i] || '').length;
    return Math.max(maiorPalavra, cabecalho) * TWIPS_POR_CARACTERE_10PT + MARGENS_DA_CELULA;
  });
  const somaMin = minimos.reduce((s, v) => s + v, 0);
  if (somaMin >= total) return minimos.map((v) => Math.floor(v * total / somaMin));
  const maiores = Array.from({ length: n }, (_, i) => Math.max(...coluna(i).map((t) => t.length)));
  const folga = maiores.map((v, i) => Math.max(0, v * TWIPS_POR_CARACTERE_10PT + MARGENS_DA_CELULA - minimos[i]));
  const somaFolga = folga.reduce((s, v) => s + v, 0) || 1;
  const sobra = total - somaMin;
  return minimos.map((v, i) => Math.floor(v + sobra * folga[i] / somaFolga));
}

// Tabela da peca: 10 pt, todas as celulas centralizadas (horizontal e vertical), cabecalho em negrito,
// margens laterais de celula de 85 twips e a tabela centralizada na mancha.
function tabela(bloco) {
  const linhas = (bloco.linhas || []).filter((l) => l.length);
  if (!linhas.length) return '';
  const larguras = largurasDasColunas(linhas);
  const borda = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV']
    .map((lado) => `<w:${lado} w:val="single" w:sz="4" w:space="0" w:color="000000"/>`).join('');
  const celula = (texto, i, cabecalho) =>
    `<w:tc><w:tcPr><w:tcW w:w="${larguras[i]}" w:type="dxa"/><w:vAlign w:val="center"/></w:tcPr>` +
    '<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/></w:pPr>' +
    run(texto, cabecalho, 10) + '</w:p></w:tc>';
  const linhasXml = linhas.map((l, r) => '<w:tr>' + (r === 0 ? '<w:trPr><w:tblHeader/><w:cantSplit/></w:trPr>' : '<w:trPr><w:cantSplit/></w:trPr>') +
    larguras.map((_, i) => celula(String(l[i] || ''), i, r === 0)).join('') + '</w:tr>').join('');
  return '<w:tbl><w:tblPr><w:jc w:val="center"/><w:tblW w:w="' + larguras.reduce((s, v) => s + v, 0) + '" w:type="dxa"/>' +
    `<w:tblBorders>${borda}</w:tblBorders>` +
    '<w:tblCellMar><w:left w:w="85" w:type="dxa"/><w:right w:w="85" w:type="dxa"/></w:tblCellMar></w:tblPr>' +
    '<w:tblGrid>' + larguras.map((w) => `<w:gridCol w:w="${w}"/>`).join('') + '</w:tblGrid>' + linhasXml + '</w:tbl>' +
    '<w:p><w:pPr><w:spacing w:before="0" w:after="120"/></w:pPr></w:p>';
}

function contentTypes() {
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Default Extension="png" ContentType="image/png"/>' +
    '<Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>' +
    '<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>' +
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
    '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
    '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' +
    '</Types>'
  );
}

function relsRaiz() {
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
    '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>' +
    '</Relationships>'
  );
}

function relsDocumento() {
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
    '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>' +
    '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>' +
    '</Relationships>'
  );
}

function estilos() {
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:styles xmlns:w="' + W_NS + '">' +
    '<w:docDefaults>' +
    '<w:rPrDefault><w:rPr>' +
    '<w:rFonts w:ascii="Work Sans" w:hAnsi="Work Sans" w:cs="Work Sans"/>' +
    '<w:sz w:val="24"/><w:szCs w:val="24"/>' +
    '</w:rPr></w:rPrDefault>' +
    '<w:pPrDefault><w:pPr>' +
    '<w:spacing w:after="120" w:line="360" w:lineRule="auto"/>' +
    '<w:jc w:val="both"/>' +
    '</w:pPr></w:pPrDefault>' +
    '</w:docDefaults>' +
    '<w:style w:type="paragraph" w:default="1" w:styleId="Normal">' +
    '<w:name w:val="Normal"/><w:qFormat/>' +
    '</w:style>' +
    '</w:styles>'
  );
}

function propriedades(titulo) {
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<cp:coreProperties ' +
    'xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" ' +
    'xmlns:dc="http://purl.org/dc/elements/1.1/" ' +
    'xmlns:dcterms="http://purl.org/dc/terms/" ' +
    'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
    '<dc:title>' + escaparXml(titulo) + '</dc:title>' +
    '<cp:lastModifiedBy>Gerador de Acordos OAB/PB</cp:lastModifiedBy>' +
    '</cp:coreProperties>'
  );
}

function secao() {
  return (
    '<w:sectPr>' +
    '<w:headerReference w:type="default" r:id="rId2"/><w:footerReference w:type="default" r:id="rId3"/>' +
    '<w:pgSz w:w="' + A4_LARGURA + '" w:h="' + A4_ALTURA + '"/>' +
    '<w:pgMar w:top="2551" w:right="1701" w:bottom="1417" w:left="1701" ' +
    'w:header="454" w:footer="283" w:gutter="0"/>' +
    '</w:sectPr>'
  );
}

function documento(paragrafos, titulo) {
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:document xmlns:w="' + W_NS + '" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>' +
    paragrafos.map(paragrafo).join('') +
    secao() +
    '</w:body></w:document>'
  );
}

// Devolve as partes do pacote .docx. O servidor apenas compacta; a montagem
// fica pura e testavel fora do Apps Script.
export function montarPartesDocx({ paragrafos, blocos, titulo }) {
  const lista = Array.isArray(blocos) ? blocos : Array.isArray(paragrafos) ? paragrafos : [];
  return [
    { nome: '[Content_Types].xml', conteudo: contentTypes() },
    { nome: '_rels/.rels', conteudo: relsRaiz() },
    { nome: 'word/_rels/document.xml.rels', conteudo: relsDocumento() },
    { nome: 'word/styles.xml', conteudo: estilos() },
    { nome: 'word/document.xml', conteudo: documento(lista, titulo) },
    { nome: 'docProps/core.xml', conteudo: propriedades(titulo) },
    { nome: 'word/header1.xml', conteudo: imagemDaSecao('hdr', 'logo_oabpb', 202, 105, 1) },
    { nome: 'word/footer1.xml', conteudo: rodapeInstitucional() },
    { nome: 'word/_rels/header1.xml.rels', conteudo: relacaoImagem('logo_oabpb') },
    { nome: 'word/media/logo_oabpb.png', conteudoBase64: TIMBRE_OABPB.logo_oabpb }
  ];
}

function relacaoImagem(nome) {
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${nome}.png"/>` +
    '</Relationships>';
}

function imagemDaSecao(tipo, nome, largura, altura, id) {
  const cx = largura * 9525;
  const cy = altura * 9525;
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    `<w:${tipo} xmlns:w="${W_NS}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">` +
    '<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/></w:pPr><w:r><w:drawing>' +
    `<wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${id}" name="${nome}"/>` +
    '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic>' +
    `<pic:nvPicPr><pic:cNvPr id="${id}" name="${nome}"/><pic:cNvPicPr/></pic:nvPicPr>` +
    '<pic:blipFill><a:blip r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>' +
    `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>` +
    `</pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p></w:${tipo}>`;
}

// Rodapé em texto (nova sede), sem imagem: mesmo conteúdo e formatação do Google Docs.
function rodapeInstitucional() {
  const { linhas, fonte, tamanho, cor } = RODAPE_OABPB;
  const paragrafos = linhas.map((linha) =>
    '<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/></w:pPr>' +
    `<w:r><w:rPr><w:rFonts w:ascii="${fonte}" w:hAnsi="${fonte}" w:cs="${fonte}"/>${linha.negrito ? '<w:b/>' : ''}` +
    `<w:color w:val="${cor.replace('#', '')}"/><w:sz w:val="${Math.round(tamanho * 2)}"/></w:rPr>` +
    `<w:t xml:space="preserve">${escaparXml(linha.texto)}</w:t></w:r></w:p>`).join('');
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    `<w:ftr xmlns:w="${W_NS}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${paragrafos}</w:ftr>`;
}

export function escaparTextoXml(texto) {
  return escaparXml(texto);
}
