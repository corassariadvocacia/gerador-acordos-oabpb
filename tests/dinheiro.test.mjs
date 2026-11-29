import test from 'node:test';
import assert from 'node:assert/strict';
import { formatarBRL, paraCentavos, deCentavos, valorPorExtenso } from '../src/lib/dinheiro.js';

test('centavos evitam erro de ponto flutuante', () => {
  assert.equal(paraCentavos(0.1 + 0.2), 30);
  assert.equal(deCentavos(30), 0.3);
});

test('formata em real com separador brasileiro', () => {
  assert.equal(formatarBRL(5990.67), 'R$ 5.990,67');
  assert.equal(formatarBRL(1234567.8), 'R$ 1.234.567,80');
  assert.equal(formatarBRL(0), 'R$ 0,00');
});

test('extenso reproduz o padrao do acervo', () => {
  assert.equal(
    valorPorExtenso(5990.67),
    'cinco mil, novecentos e noventa reais e sessenta e sete centavos'
  );
  assert.equal(
    valorPorExtenso(4172.08),
    'quatro mil, cento e setenta e dois reais e oito centavos'
  );
});

test('extenso trata singular e zero', () => {
  assert.equal(valorPorExtenso(1), 'um real');
  assert.equal(valorPorExtenso(0.01), 'um centavo');
  assert.equal(valorPorExtenso(0), 'zero reais');
});

// Controle negativo obrigatorio: o acervo tem um acordo real em que o numeral
// diz 4.472,08 e o extenso escrito corresponde a 4.172,08. O gerador nao pode
// reproduzir essa divergencia: valores diferentes precisam ter extensos
// diferentes, e o extenso tem de reconstituir o proprio numeral.
test('controle negativo do caso real Ziniot Giduoz Lojiz', () => {
  const numeral = 4472.08;
  const extensoEscritoNoAcervo = valorPorExtenso(4172.08);
  assert.notEqual(valorPorExtenso(numeral), extensoEscritoNoAcervo);
  assert.equal(
    valorPorExtenso(numeral),
    'quatro mil, quatrocentos e setenta e dois reais e oito centavos'
  );
});
