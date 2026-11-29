import test from 'node:test';
import assert from 'node:assert/strict';
import { estruturarTermo } from '../src/lib/modeloTermo.js';
test('data Date vinda da planilha e normalizada antes do extenso', () => {
  const blocos = estruturarTermo(['Joao Pessoa, 30/09/2026.'], { data_envio: new Date('2026-09-30T03:00:00Z') });
  assert.equal(blocos[0].texto, 'João Pessoa/PB, 30 de setembro de 2026.');
});
test('termo preserva clausulas e usa data por extenso, identificacao e assinaturas institucionais', () => {
  const blocos = estruturarTermo([
    'AO JUIZO FEDERAL DA 10a VARA DA SUBSEÇÃO JUDICIARIA DE CG',
    '0937798-52.2025.4.05.8201',
    'TERMO DE CONFISSAO DE DIVIDA E ACORDO DE PAGAMENTO',
    'Preambulo personalizado do modelo.',
    'CLÁUSULA PRIMEIRA: valor de R$ 100,01.',
    'CLÁUSULA SEGUNDA: condicao personalizada.',
    'CLÁUSULA TERCEIRA: clausula mantida.',
    'Termos em que, Pede Deferimento.',
    'Joao Pessoa, 30/09/2026.',
    'THIAGO CORASSARI DE LIMA - OAB-PB 32.436-B',
    'FELIPE CORNELIO VIEIRA DA CUNHA FILHO - OAB-PB 35.012'
  ], { vara: '3', subsecao: 'JP', data_envio: '2026-09-30' });
  assert.match(blocos[0].texto, /3ª VARA.*JOÃO PESSOA/);
  assert.ok(blocos.some(b => b.texto === 'Processo: 0937798-52.2025.4.05.8201'));
  assert.ok(blocos.some(b => b.texto === 'CLÁUSULA SEGUNDA: condicao personalizada.'));
  assert.ok(blocos.some(b => b.texto === 'João Pessoa/PB, 30 de setembro de 2026.'));
  assert.equal(blocos.filter(b => b.tipo === 'assinatura' && b.negrito).length, 3);
  assert.equal(blocos.some(b => /HARRISON TARGINO|Presidente do Conselho/.test(b.texto)), false);
  assert.ok(blocos.some(b => b.texto === 'FELIPE CORNÉLIO VIEIRA DA CUNHA FILHO'));
  assert.ok(blocos.some(b => b.texto === 'Preambulo personalizado do modelo.'));
});

test('assinatura do advogado executado encerra o termo com nome e OAB do cadastro', () => {
  const blocos = estruturarTermo([
    'HARRISON TARGINO', 'Presidente do Conselho Seccional da Paraíba', 'OAB/PB nº 5.410'
  ], { nome_executado: 'Maria de Teste', oab: '12345-B' });
  assert.equal(blocos.some(b => /HARRISON|Presidente|5\.410/.test(b.texto)), false);
  assert.deepEqual(blocos.slice(-4).map(b => b.texto), [
    '________________________________', 'MARIA DE TESTE', 'Advogado EXECUTADO', 'OAB/PB nº 12345-B'
  ]);
  assert.equal(blocos.at(-3).negrito, true);
  assert.ok(blocos.slice(-4, -1).every(b => b.manterProximo));
});

test('assinatura do executado sem dados usa campos em branco sem undefined', () => {
  const blocos = estruturarTermo([], {});
  assert.ok(blocos.some(b => b.texto === 'ADVOGADO EXECUTADO'));
  assert.equal(blocos.at(-1).texto, 'OAB/PB nº __________________');
  assert.equal(blocos.some(b => /undefined|null/.test(b.texto)), false);
});
