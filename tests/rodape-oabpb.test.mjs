// Rodapé institucional do acordo com a nova sede (06/11/2026): texto, não imagem; Word e Docs iguais.
import test from 'node:test';
import assert from 'node:assert/strict';
import { RODAPE_OABPB } from '../src/lib/modeloTermo.js';
import { montarPartesDocx } from '../src/lib/docx.js';
import { formatarTermoDocumento } from '../src/server/modeloDocumento.js';
import { montarAppsScript } from './apoio/appsScriptFalso.mjs';

const ACORDO = {
  nome_executado: 'Maria de Teste', oab: '12345', cpf: '12345678909',
  endereco_executado: 'Rua X, 1, João Pessoa/PB', vara: '10', subsecao: 'CG', data_envio: '2026-11-06'
};

test('texto do rodapé é o da nova sede, igual ao dos modelos de CDA e petição inicial', () => {
  assert.deepEqual(RODAPE_OABPB.linhas.map((l) => l.texto), [
    'Ordem dos Advogados do Brasil Seccional Paraíba',
    'Avenida João Cirilo da Silva, 4041, Altiplano Cabo Branco – João Pessoa/PB – Brasil – CEP 58046-005',
    'Tel: (83) 3340-1000 – Site: www.oabpb.org.br'
  ]);
  assert.deepEqual(RODAPE_OABPB.linhas.map((l) => l.negrito), [true, false, false]);
});

test('Word: três linhas centralizadas, Work Sans 7,5 pt (w:sz 15), cinza, só a primeira em negrito', () => {
  const xml = montarPartesDocx({ blocos: [{ tipo: 'corpo', texto: 'x' }], titulo: 't' })
    .find((p) => p.nome === 'word/footer1.xml').conteudo;
  assert.equal((xml.match(/<w:p>/g) || []).length, 3);
  assert.equal((xml.match(/<w:jc w:val="center"\/>/g) || []).length, 3);
  assert.equal((xml.match(/<w:sz w:val="15"\/>/g) || []).length, 3);
  assert.equal((xml.match(/<w:color w:val="404040"\/>/g) || []).length, 3);
  assert.equal((xml.match(/<w:b\/>/g) || []).length, 1);
  assert.match(xml, /<w:b\/>.*Ordem dos Advogados do Brasil Seccional Paraíba/);
  assert.match(xml, /Tel: \(83\) 3340-1000/);
});

test('Google Docs: o rodapé é reescrito em texto, sem imagem, com a mesma formatação', () => {
  montarAppsScript();
  const doc = DocumentApp.openById('rodape');
  doc.rodape.getChild(0).appendInlineImage({}); // rodapé antigo, com a imagem da sede anterior
  formatarTermoDocumento(doc, ACORDO);
  const linhas = doc.rodape.filhos;
  assert.deepEqual(linhas.map((p) => p.texto), RODAPE_OABPB.linhas.map((l) => l.texto));
  assert.equal(linhas.every((p) => p.imagens.length === 0), true);
  assert.deepEqual(linhas.map((p) => p.formato.setBold[0]), [true, false, false]);
  assert.equal(linhas.every((p) => p.formato.setFontSize[0] === 7.5 && p.formato.setFontFamily[0] === 'Work Sans'), true);
  assert.equal(linhas.every((p) => p.formato.setForegroundColor[0] === '#404040'), true);
  assert.equal(linhas.every((p) => p.formato.setAlignment[0] === 'CENTER'), true);
});
