import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizarCnj, validarCnj, validarAcordo } from '../src/lib/validacao.js';

test('normaliza o CNJ para 20 digitos', () => {
  assert.equal(normalizarCnj('0937798-52.2025.4.05.8201'), '09377985220254058201');
  assert.equal(normalizarCnj('09377985220254058201'), '09377985220254058201');
});

test('acusa mascara invalida', () => {
  assert.equal(validarCnj('123').mascaraOk, false);
  assert.equal(validarCnj('0937798-52.2025.4.05.8201').mascaraOk, true);
});

// Um digito divergente alimenta o alerta sem bloquear o cadastro.
test('digito verificador e informativo e nao bloqueia o cadastro', () => {
  const acordo = {
    valorPrincipal: 5990.67,
    valorCdaOriginal: 5990.67,
    dataAssinatura: '2026-01-22',
    processos: ['0937798-53.2025.4.05.8201'],
    exercicios: [{ ano: 2020 }],
    condicoes: [
      { tipo: 'principal', meio: 'boleto', valor: 5990.67, parcelas: 6, primeiroVencimento: '2026-01-22' }
    ]
  };
  const resultado = validarAcordo(acordo);
  assert.deepEqual(resultado.erros, []);
  assert.ok(resultado.alertas.some((a) => a.includes('digito verificador')));
});

test('bloqueia soma de condicoes diferente do principal', () => {
  const acordo = {
    valorPrincipal: 3000,
    dataAssinatura: '2026-01-22',
    processos: ['0937798-52.2025.4.05.8201'],
    exercicios: [{ ano: 2020 }],
    condicoes: [
      { tipo: 'principal', meio: 'boleto', valor: 2000, parcelas: 6, primeiroVencimento: '2026-01-22' }
    ]
  };
  const resultado = validarAcordo(acordo);
  assert.ok(resultado.erros.some((e) => e.includes('soma das condicoes')));
});

test('bloqueia vencimento anterior a assinatura e ausencia de exercicio', () => {
  const acordo = {
    valorPrincipal: 1000,
    dataAssinatura: '2026-05-10',
    processos: [],
    exercicios: [],
    condicoes: [
      { tipo: 'principal', meio: 'boleto', valor: 1000, parcelas: 2, primeiroVencimento: '2026-05-01' }
    ]
  };
  const resultado = validarAcordo(acordo);
  assert.ok(resultado.erros.some((e) => e.includes('primeiro vencimento')));
  assert.ok(resultado.erros.some((e) => e.includes('exercicio')));
});
