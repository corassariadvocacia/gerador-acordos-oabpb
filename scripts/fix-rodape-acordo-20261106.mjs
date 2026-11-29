// Rodapé institucional do acordo com o endereço da NOVA SEDE (06/11/2026): a imagem antiga
// (Rua Rodrigues de Aquino, 37) dá lugar ao mesmo rodapé em texto dos modelos da CDA/petição.
// Uso: node fix-rodape-acordo-20261106.mjs <raiz-do-projeto>
import fs from 'node:fs';
import path from 'node:path';

const raiz = process.argv[2];
let falhas = 0;
const pendentes = [];
function editar(rel, trocas) {
  const arq = path.join(raiz, rel);
  const original = fs.readFileSync(arq, 'utf8');
  const crlf = original.includes('\r\n');
  let s = original.replace(/\r\n/g, '\n');
  for (const [de, para] of trocas) {
    const n = s.split(de).length - 1;
    if (n !== 1) { console.error(`FALHA ${rel}: esperado 1x, achado ${n}x -> ${de.slice(0, 90)}`); falhas++; continue; }
    s = s.replace(de, () => para);
  }
  pendentes.push([arq, crlf ? s.replace(/\n/g, '\r\n') : s, rel]);
}

// ------------------------------------------------------------------ modeloTermo.js (fonte única do texto)
editar('src/lib/modeloTermo.js', [
  [`export const ATO_ACORDO = `,
  `// RODAPÉ INSTITUCIONAL (06/11/2026): nova sede, idêntico ao dos modelos de CDA e petição inicial
// (gerador-cdas-motor, Timbrado.js). Texto, e não imagem: muda-se o endereço aqui, sem redesenhar arte.
export const RODAPE_OABPB = {
  linhas: [
    { texto: 'Ordem dos Advogados do Brasil Seccional Paraíba', negrito: true },
    { texto: 'Avenida João Cirilo da Silva, 4041, Altiplano Cabo Branco – João Pessoa/PB – Brasil – CEP 58046-005', negrito: false },
    { texto: 'Tel: (83) 3340-1000 – Site: www.oabpb.org.br', negrito: false },
  ],
  fonte: 'Work Sans',
  tamanho: 7.5,
  cor: '#404040',
};

export const ATO_ACORDO = `],
]);

// ------------------------------------------------------------------ docx.js (Word)
editar('src/lib/docx.js', [
  [`import { formatoBloco, segmentosDoBloco } from './modeloTermo.js';`,
   `import { formatoBloco, segmentosDoBloco, RODAPE_OABPB } from './modeloTermo.js';`],
  [`export function escaparTextoXml(texto) {`,
  `// Rodapé em texto (nova sede), sem imagem: mesmo conteúdo e formatação do Google Docs.
function rodapeInstitucional() {
  const { linhas, fonte, tamanho, cor } = RODAPE_OABPB;
  const paragrafos = linhas.map((linha) =>
    '<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/></w:pPr>' +
    \`<w:r><w:rPr><w:rFonts w:ascii="\${fonte}" w:hAnsi="\${fonte}" w:cs="\${fonte}"/>\${linha.negrito ? '<w:b/>' : ''}\` +
    \`<w:color w:val="\${cor.replace('#', '')}"/><w:sz w:val="\${Math.round(tamanho * 2)}"/></w:rPr>\` +
    \`<w:t xml:space="preserve">\${escaparXml(linha.texto)}</w:t></w:r></w:p>\`).join('');
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    \`<w:ftr xmlns:w="\${W_NS}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">\${paragrafos}</w:ftr>\`;
}

export function escaparTextoXml(texto) {`],
  [`    { nome: 'word/footer1.xml', conteudo: imagemDaSecao('ftr', 'footer_oabpb', 436, 41, 2) },`,
   `    { nome: 'word/footer1.xml', conteudo: rodapeInstitucional() },`],
  [`    { nome: 'word/_rels/footer1.xml.rels', conteudo: relacaoImagem('footer_oabpb') },\n`, ``],
  [`    { nome: 'word/media/logo_oabpb.png', conteudoBase64: TIMBRE_OABPB.logo_oabpb },
    { nome: 'word/media/footer_oabpb.png', conteudoBase64: TIMBRE_OABPB.footer_oabpb }`,
   `    { nome: 'word/media/logo_oabpb.png', conteudoBase64: TIMBRE_OABPB.logo_oabpb }`],
]);

// ------------------------------------------------------------------ modeloDocumento.js (Google Docs)
editar('src/server/modeloDocumento.js', [
  [`import { estruturarTermo, formatoBloco, PAGINA_OABPB, segmentosDoBloco } from '../lib/modeloTermo.js';`,
   `import { estruturarTermo, formatoBloco, PAGINA_OABPB, segmentosDoBloco, RODAPE_OABPB } from '../lib/modeloTermo.js';`],
  [`export function formatarTermoDocumento(documento, acordo) {`,
  `// Rodapé em texto com a nova sede (06/11/2026); reaproveita o parágrafo que a seção já traz.
function rodapeInstitucional(secao) {
  secao.clear();
  RODAPE_OABPB.linhas.forEach((linha, indice) => {
    const p = indice === 0 ? secao.getChild(0).asParagraph() : secao.appendParagraph('');
    p.setText(linha.texto);
    p.setAlignment(DocumentApp.HorizontalAlignment.CENTER).setLineSpacing(1).setSpacingBefore(0).setSpacingAfter(0);
    p.editAsText().setFontFamily(RODAPE_OABPB.fonte).setFontSize(RODAPE_OABPB.tamanho)
      .setForegroundColor(RODAPE_OABPB.cor).setBold(linha.negrito);
  });
}

export function formatarTermoDocumento(documento, acordo) {`],
  [`  timbrar(documento.getFooter() || documento.addFooter(), 'footer_oabpb', 436, 41);`,
   `  rodapeInstitucional(documento.getFooter() || documento.addFooter());`],
]);

// ------------------------------------------------------------------ testes e conferência
editar('tests/apoio/appsScriptFalso.mjs', [
  [`'setIndentFirstLine', 'setIndentStart', 'setIndentEnd', 'setFontFamily', 'setFontSize', 'setBold']) {`,
   `'setIndentFirstLine', 'setIndentStart', 'setIndentEnd', 'setFontFamily', 'setFontSize', 'setBold',
      'setForegroundColor']) {`],
]);
editar('tests/operacao-segura.test.mjs', [
  [`  assert.equal(doc.rodape.filhos[0].imagens[0].largura, 436);`,
   `  // Rodapé em texto com a nova sede (06/11/2026), sem a imagem antiga.
  assert.equal(doc.rodape.filhos.length, 3);
  assert.match(doc.rodape.filhos[1].texto, /Avenida João Cirilo da Silva, 4041/);
  assert.equal(doc.rodape.filhos.every(p => p.imagens.length === 0), true);`],
]);
editar('tests/docx.test.mjs', [
  [`  for (const nome of ['word/header1.xml', 'word/footer1.xml', 'word/media/logo_oabpb.png', 'word/media/footer_oabpb.png']) {
    assert.ok(amostra.some(p => p.nome === nome), nome);
  }`,
   `  for (const nome of ['word/header1.xml', 'word/footer1.xml', 'word/media/logo_oabpb.png']) {
    assert.ok(amostra.some(p => p.nome === nome), nome);
  }
  // Rodapé em texto com a nova sede (06/11/2026): a imagem antiga e a relação dela saíram.
  assert.equal(amostra.some(p => /footer_oabpb/.test(p.nome)), false);
  assert.match(parte('word/footer1.xml'), /Avenida João Cirilo da Silva, 4041/);
  assert.doesNotMatch(parte('word/footer1.xml'), /Rodrigues de Aquino|2107-5200|w:drawing/);`],
]);
editar('scripts/verificar-docx.mjs', [
  [`  'assert len(secao.header.part.rels) == 1 and len(secao.footer.part.rels) == 1',`,
   `  'assert len(secao.header.part.rels) == 1 and len(secao.footer.part.rels) == 0',
  'rodape = "\\\\n".join(p.text for p in secao.footer.paragraphs)',
  'assert "Cirilo da Silva, 4041" in rodape and "Rodrigues de Aquino" not in rodape, rodape',`],
]);
editar('src/lib/versao.js', [[`'1.0.11'`, `'1.0.12'`]]);

if (falhas) { console.error(`${falhas} troca(s) falharam — NENHUM arquivo alterado`); process.exit(1); }
for (const [arq, conteudo, rel] of pendentes) { fs.writeFileSync(arq, conteudo, 'utf8'); console.log(`ok ${rel}`); }
console.log('TODAS AS TROCAS APLICADAS');
