// Petição do acordo (06/11/2026): qualificação COMPLETA do advogado executado no preâmbulo,
// ato nomeado em negrito 14 pt, sem título solto; Word e Google Docs com os mesmos destaques.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  estruturarTermo, qualificacaoExecutado, preambuloPeticao, segmentosDoBloco, ATO_ACORDO
} from '../src/lib/modeloTermo.js';
import { montarPartesDocx } from '../src/lib/docx.js';
import { formatarTermoDocumento } from '../src/server/modeloDocumento.js';
import { montarAppsScript } from './apoio/appsScriptFalso.mjs';

const ACORDO = {
  nome_executado: 'Maria de Teste',
  oab: '12.345-B',
  cpf: '12345678909',
  endereco_executado: 'Rua das Acácias, 100, Bairro dos Estados, João Pessoa/PB, CEP 58030-000.',
  email_executado: 'maria@exemplo.com',
  vara: '10', subsecao: 'CG', data_envio: '2026-11-06'
};

// Texto real do modelo configurado (Parametros.template_acordo_id), resumido.
const MODELO = [
  'AO JUIZO FEDERAL DA 10a VARA DA SUBSEÇÃO JUDICIARIA DE CG',
  '0937798-52.2025.4.05.8201',
  'TERMO DE CONFISSAO DE DIVIDA E ACORDO DE PAGAMENTO',
  'A ORDEM DOS ADVOGADOS DO BRASIL, SECCIONAL DA PARAIBA, ja qualificada nos autos, por seus Advogados e ' +
    'bastante Procuradores, e {{NOME_EXECUTADO}}, qualificado nos autos, firmam o presente termo.',
  'CLÁUSULA PRIMEIRA: valor de R$ 100,01.',
  'Termos em que, Pede Deferimento.',
  'Joao Pessoa, 06/11/2026.'
];

test('qualificação completa: nome, nacionalidade, profissão, OAB, CPF formatado, endereço e e-mail', () => {
  const q = qualificacaoExecutado(ACORDO);
  assert.equal(q.nome, 'MARIA DE TESTE');
  assert.equal(q.texto,
    'MARIA DE TESTE, brasileiro(a), advogado(a) inscrito(a) na OAB/PB sob o nº 12.345-B, inscrito(a) no CPF ' +
    'sob o nº 123.456.789-09, com endereço na Rua das Acácias, 100, Bairro dos Estados, João Pessoa/PB, ' +
    'CEP 58030-000, endereço eletrônico maria@exemplo.com');
});

test('e-mail é opcional; sem ele a qualificação termina no endereço', () => {
  const q = qualificacaoExecutado({ ...ACORDO, email_executado: '' });
  assert.ok(q.texto.endsWith('CEP 58030-000'), q.texto);
  assert.doesNotMatch(q.texto, /eletrônico/);
});

test('sem OAB, CPF ou endereço a minuta não é gerada (peça de protocolo não sai com lacuna)', () => {
  for (const [campo, rotulo] of [['oab', 'inscrição na OAB'], ['cpf', 'CPF'], ['endereco_executado', 'endereço']]) {
    assert.throws(() => qualificacaoExecutado({ ...ACORDO, [campo]: '' }),
      (e) => /^QUALIFICACAO_INCOMPLETA/.test(e.message) && e.message.includes(rotulo), campo);
  }
});

test('preâmbulo de petição conjunta, com o ato nomeado e os destaques', () => {
  const p = preambuloPeticao(ACORDO);
  assert.match(p.texto, /^A ORDEM DOS ADVOGADOS DO BRASIL – SECCIONAL DA PARAÍBA, exequente, já qualificada nos autos/);
  assert.ok(p.texto.includes(qualificacaoExecutado(ACORDO).texto + ', executado(a), atuando em causa própria, vêm'));
  assert.ok(p.texto.includes(`apresentar o presente ${ATO_ACORDO}, nos termos das cláusulas a seguir expostas:`));
  const seg = segmentosDoBloco(p);
  const ato = seg.find((s) => s.texto === ATO_ACORDO);
  assert.ok(ato && ato.negrito && ato.tamanho === 14, JSON.stringify(seg));
  assert.ok(seg.some((s) => s.negrito && s.texto.includes('MARIA DE TESTE')));
  assert.ok(seg.some((s) => s.negrito && s.texto === 'ORDEM DOS ADVOGADOS DO BRASIL – SECCIONAL DA PARAÍBA'));
  assert.equal(seg.map((s) => s.texto).join(''), p.texto, 'os segmentos cobrem o texto inteiro, sem perda');
});

test('estrutura: sem título solto e sem "qualificado nos autos" para o executado', () => {
  const blocos = estruturarTermo(MODELO, ACORDO);
  assert.equal(blocos.some((b) => b.tipo === 'titulo'), false);
  assert.equal(blocos.some((b) => /^TERMO DE CONFISS/i.test(b.texto)), false);
  const preambulo = blocos.find((b) => /^A ORDEM DOS ADVOGADOS/.test(b.texto));
  assert.ok(preambulo.texto.includes('123.456.789-09'));
  assert.doesNotMatch(preambulo.texto, /\{\{|qualificado nos autos, firmam/);
  assert.ok(blocos.some((b) => b.texto === 'CLÁUSULA PRIMEIRA: valor de R$ 100,01.'), 'cláusulas preservadas');
});

test('prefixo de cláusula continua em negrito pelo mesmo mecanismo', () => {
  const seg = segmentosDoBloco({ tipo: 'clausula', texto: 'CLÁUSULA PRIMEIRA: valor.', destaque: 'CLÁUSULA PRIMEIRA:' });
  assert.equal(seg[0].texto, 'CLÁUSULA PRIMEIRA:');
  assert.equal(seg[0].negrito, true);
  assert.equal(seg.at(-1).negrito, false);
});

test('Word: ato em negrito 14 pt (w:sz 28) e nome do executado em negrito', () => {
  const blocos = estruturarTermo(MODELO, ACORDO);
  const xml = montarPartesDocx({ blocos, titulo: 'teste' }).find((p) => p.nome === 'word/document.xml').conteudo;
  assert.match(xml, new RegExp(`<w:sz w:val="28"/><w:b/></w:rPr><w:t xml:space="preserve">${ATO_ACORDO}</w:t>`));
  assert.match(xml, /<w:b\/><\/w:rPr><w:t xml:space="preserve">MARIA DE TESTE<\/w:t><\/w:r><w:r><w:rPr>(?:(?!<w:b\/>).)*?<\/w:rPr><w:t xml:space="preserve">, brasileiro/);
  assert.match(xml, /123\.456\.789-09/);
});

test('Google Docs: o preâmbulo recebe negrito e 14 pt nos trechos certos', () => {
  montarAppsScript();
  const doc = DocumentApp.openById('peticao');
  const corpo = doc.corpo;
  corpo.clear();
  corpo.getChild(0).setText(MODELO[0]);
  const anexar = corpo.appendParagraph;
  for (const t of MODELO.slice(1)) anexar(t);
  const chamadas = new Map();
  corpo.appendParagraph = (t) => {
    const p = anexar(t);
    const lista = [];
    chamadas.set(t, lista);
    for (const nome of ['setBold', 'setFontSize']) {
      const original = p[nome];
      p[nome] = (...args) => { lista.push([nome, ...args]); return original(...args); };
    }
    return p;
  };
  formatarTermoDocumento(doc, ACORDO);
  const [texto, lista] = [...chamadas].find(([t]) => /^A ORDEM DOS ADVOGADOS/.test(t));
  const ini = texto.indexOf(ATO_ACORDO);
  assert.ok(lista.some((c) => c[0] === 'setFontSize' && c[1] === ini && c[2] === ini + ATO_ACORDO.length - 1 && c[3] === 14), JSON.stringify(lista));
  const nome = texto.indexOf('MARIA DE TESTE');
  assert.ok(lista.some((c) => c[0] === 'setBold' && c[1] === nome && c[2] === nome + 'MARIA DE TESTE'.length - 1 && c[3] === true), JSON.stringify(lista));
});
