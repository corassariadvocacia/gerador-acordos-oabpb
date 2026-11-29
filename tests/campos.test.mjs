import test from 'node:test';
import assert from 'node:assert/strict';
import {
  converterMoeda,
  exerciciosDisponiveis,
  formatarCnj,
  formatarMoeda,
  formatarWhatsapp,
  validarCnjCampo,
  validarOab,
  validarWhatsapp
} from '../src/lib/campos.js';

test('OAB aceita numero com letra opcional', () => {
  assert.equal(validarOab('32436-B').ok, true);
  assert.equal(validarOab('32.436-B').normalizado, '32436-B');
  assert.equal(validarOab('24410').ok, true);
  assert.equal(validarOab('OAB32436').ok, false);
});

test('WhatsApp normaliza para 55 + DDD + 9 digitos', () => {
  assert.equal(validarWhatsapp('(83) 90000-0012').normalizado, '5583900000012');
  assert.equal(validarWhatsapp('+55 (83) 90000-0012').ok, true);
  assert.equal(validarWhatsapp('83 3000-0016').ok, false);
  assert.equal(formatarWhatsapp('5583900000012'), '+55 (83) 90000-0012');
});

test('WhatsApp aceita numero estrangeiro com + ou 00 e codigo do pais (23/11/2026)', () => {
  assert.equal(validarWhatsapp('+1 (630) 000-0017').ok, true);
  assert.equal(validarWhatsapp('+1 (630) 000-0017').normalizado, '16300000017');
  assert.equal(validarWhatsapp('+1 (630) 000-0017').estrangeiro, true);
  assert.equal(validarWhatsapp('0016300000017').ok, true);
  assert.equal(formatarWhatsapp('+16300000017'), '+1 (630) 000-0017');
  assert.equal(validarWhatsapp('+351 912 345 678').ok, true);
  assert.equal(formatarWhatsapp('+351 912 345 678'), '+351912345678');
  // sem prefixo internacional continua lido como brasileiro
  assert.equal(validarWhatsapp('16300000017').normalizado, '5516300000017');
  assert.equal(validarWhatsapp('16300000017').estrangeiro, false);
  // +55 continua com a regra brasileira, sem marcar como estrangeiro
  assert.equal(validarWhatsapp('+55 (83) 90000-0012').normalizado, '5583900000012');
  assert.equal(validarWhatsapp('+55 (83) 90000-0012').estrangeiro, false);
  // curto demais ou com zero no codigo do pais e recusado
  assert.equal(validarWhatsapp('+1 234').ok, false);
  assert.equal(validarWhatsapp('+0 630 000 0017').ok, false);
  assert.equal(formatarWhatsapp('+1 234'), '+1 234');
});

test('CNJ recebe mascara e exige 20 digitos', () => {
  assert.equal(formatarCnj('09377985220254058201'), '0937798-52.2025.4.05.8201');
  assert.equal(validarCnjCampo('0937798-52.2025.4.05.8201').ok, true);
  assert.equal(validarCnjCampo('0937798-53').ok, false);
});

test('exercicios sao oferecidos do ano corrente para tras', () => {
  const anos = exerciciosDisponiveis(2026);
  assert.equal(anos[0], 2026);
  assert.equal(anos.at(-1), 2013);
  assert.equal(anos.length, 14);
});

test('moeda aceita as duas notacoes e formata em R$', () => {
  assert.equal(converterMoeda('R$ 5.990,67'), 5990.67);
  assert.equal(converterMoeda('5990.67'), 5990.67);
  assert.equal(converterMoeda(''), 0);
  assert.equal(formatarMoeda(5990.67), 'R$ 5.990,67');
  assert.equal(formatarMoeda('1.234,5'), 'R$ 1.234,50');
});
