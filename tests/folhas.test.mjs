import test from 'node:test';
import assert from 'node:assert/strict';
import { abasObrigatorias, colunasDaAba, validarCabecalhos } from '../src/server/folhas.js';

test('as abas obrigatorias estao declaradas', () => {
  const abas = abasObrigatorias();
  for (const nome of [
    'Acordos', 'Processos', 'Exercicios', 'Condicoes', 'Parcelas',
    'Autorizacoes', 'EventosAuditoria', 'Arquivos', 'UsuariosAutorizados', 'Parametros'
  ]) {
    assert.ok(abas.includes(nome), `aba ausente: ${nome}`);
  }
});

// A especificacao define chave propria por aba: `id_*` para as abas
// operacionais, `email` para UsuariosAutorizados e `chave` para Parametros.
const COLUNA_CHAVE = {
  UsuariosAutorizados: 'email',
  Parametros: 'chave'
};

test('cada aba tem colunas declaradas e coluna chave', () => {
  for (const aba of abasObrigatorias()) {
    const colunas = colunasDaAba(aba);
    assert.ok(colunas.length >= 3, `aba ${aba} com poucas colunas`);
    const chaveEsperada = COLUNA_CHAVE[aba];
    const temChave = chaveEsperada
      ? colunas.includes(chaveEsperada)
      : colunas.some((c) => c.startsWith('id_'));
    assert.ok(temChave, `aba ${aba} sem coluna chave`);
  }
});

test('validarCabecalhos acusa coluna faltante', () => {
  const resultado = validarCabecalhos('Acordos', ['id_acordo', 'nome_executado']);
  assert.equal(resultado.ok, false);
  assert.ok(resultado.faltantes.includes('status'));

  const completo = validarCabecalhos('Acordos', colunasDaAba('Acordos'));
  assert.equal(completo.ok, true);
});
