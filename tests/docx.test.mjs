import test from 'node:test';
import assert from 'node:assert/strict';
import { montarPartesDocx } from '../src/lib/docx.js';

const amostra = montarPartesDocx({
  titulo: 'Acordo ACO-00026',
  paragrafos: [
    'AO JUIZO FEDERAL DA 10a VARA',
    'CLAUSULA PRIMEIRA: divida de R$ 5.075,77',
    '',
    'Reais & centavos <teste>'
  ]
});

const parte = (nome) => amostra.find((p) => p.nome === nome).conteudo;

test('o pacote tem as partes obrigatorias de um .docx', () => {
  for (const nome of [
      '[Content_Types].xml',
      '_rels/.rels',
      'word/_rels/document.xml.rels',
      'word/styles.xml',
      'word/document.xml',
      'docProps/core.xml'
    ]) assert.ok(amostra.some(p => p.nome === nome));
});

test('o content type declara o documento principal', () => {
  assert.match(parte('[Content_Types].xml'), /wordprocessingml\.document\.main\+xml/);
  assert.match(parte('_rels/.rels'), /officeDocument/);
  assert.match(parte('word/_rels/document.xml.rels'), /relationships\/styles/);
});

test('cada paragrafo do acordo vira um paragrafo do Word', () => {
  const corpo = parte('word/document.xml');
  assert.match(corpo, /AO JUIZO FEDERAL DA 10a VARA/);
  assert.match(corpo, /CLAUSULA PRIMEIRA: divida de R\$ 5\.075,77/);
  assert.equal((corpo.match(/<w:p>/g) || []).length, 3);
  assert.equal((corpo.match(/<w:p\/>/g) || []).length, 1, 'linha vazia vira paragrafo vazio');
});

test('caracteres reservados de XML sao escapados', () => {
  const corpo = parte('word/document.xml');
  assert.match(corpo, /Reais &amp; centavos &lt;teste&gt;/);
  assert.ok(!/<teste>/.test(corpo), 'tag literal nao pode vazar para o XML');
});

test('o documento usa o padrao A4 com margens de peticao', () => {
  const corpo = parte('word/document.xml');
  assert.match(corpo, /<w:pgSz w:w="11906" w:h="16838"\/>/);
  assert.match(corpo, /w:top="2551"/);
  assert.match(corpo, /w:right="1701"/);
});

test('a fonte do acordo e Work Sans 12 com texto justificado', () => {
  const estilos = parte('word/styles.xml');
  assert.match(estilos, /w:ascii="Work Sans"/);
  assert.match(estilos, /<w:sz w:val="24"\/>/);
  assert.match(estilos, /<w:jc w:val="both"\/>/);
});

test('timbre e rodape institucionais sao incorporados e repetidos em todas as paginas', () => {
  for (const nome of ['word/header1.xml', 'word/footer1.xml', 'word/media/logo_oabpb.png']) {
    assert.ok(amostra.some(p => p.nome === nome), nome);
  }
  // Rodapé em texto com a nova sede (06/11/2026): a imagem antiga e a relação dela saíram.
  assert.equal(amostra.some(p => /footer_oabpb/.test(p.nome)), false);
  assert.match(parte('word/footer1.xml'), /Avenida João Cirilo da Silva, 4041/);
  assert.doesNotMatch(parte('word/footer1.xml'), /Rodrigues de Aquino|2107-5200|w:drawing/);
  assert.match(parte('word/document.xml'), /headerReference/);
  assert.match(parte('word/document.xml'), /footerReference/);
  assert.doesNotMatch(parte('word/document.xml'), /titlePg/);
  assert.match(parte('[Content_Types].xml'), /Extension="png"/);
});

test('blocos estruturados preservam hierarquia e assinatura sem achatar a formatacao', () => {
  const partes = montarPartesDocx({ titulo: 'Termo', blocos: [
    { tipo: 'titulo', texto: 'TERMO DE ACORDO' },
    { tipo: 'clausula', texto: 'CLÁUSULA PRIMEIRA: texto integral.', destaque: 'CLÁUSULA PRIMEIRA:' },
    { tipo: 'assinatura', texto: 'NOME DO SIGNATARIO', negrito: true }
  ] });
  const xml = partes.find(p => p.nome === 'word/document.xml').conteudo;
  assert.match(xml, /TERMO DE ACORDO/);
  assert.match(xml, /w:sz w:val="26"/);
  assert.match(xml, /w:keepNext/);
  assert.match(xml, /w:jc w:val="center"/);
  assert.match(xml, /<w:b\/>/);
  assert.match(xml, /texto integral/);
});
