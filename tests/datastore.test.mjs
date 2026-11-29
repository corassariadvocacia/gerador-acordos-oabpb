// Testa a exclusao de linhas e a trava com dupes das APIs do Apps Script: o
// codigo de verdade roda contra uma planilha e um LockService simulados.
import test from 'node:test';
import assert from 'node:assert/strict';
import { apagar, comTrava, proximoId } from '../src/server/Datastore.js';
import { colunasDaAba } from '../src/server/folhas.js';

function linha(nome, valores) {
  const colunas = colunasDaAba(nome);
  return colunas.map((coluna) => (valores[coluna] === undefined ? '' : valores[coluna]));
}

function folhaFalsa(nome, registros) {
  const linhas = registros.map((registro) => linha(nome, registro));
  const apagadas = [];
  const limpas = [];
  return {
    apagadas,
    limpas,
    getLastRow: () => linhas.length + 1,
    getRange: (primeira, _coluna, quantidade = 1) => ({
      getValues: () => linhas.map((copia) => [...copia]),
      clearContent: () => {
        for (let i = 0; i < quantidade; i += 1) {
          const posicao = primeira - 2 + i;
          if (linhas[posicao]) linhas[posicao] = linhas[posicao].map(() => '');
        }
        limpas.push(primeira);
      }
    }),
    deleteRow: (numero) => {
      apagadas.push(numero);
      // numero e 1-based com cabecalho na linha 1.
      linhas.splice(numero - 2, 1);
    },
    idsRestantes: (indice) => linhas.map((linhaAtual) => String(linhaAtual[indice]))
  };
}

// Ambiente simulado: planilha, Script Properties de verdade (mapa mutavel) e
// LockService. E o que permite exercitar o codigo real fora do Apps Script.
function instalarAmbiente(nome, folha, opcoes = {}) {
  const armazem = new Map([['PLANILHA_ID', 'planilha-de-teste']]);
  const contagem = { travas: 0 };
  const trava = opcoes.trava || {
    tryLock: () => {
      contagem.travas += 1;
      return true;
    },
    releaseLock: () => {}
  };
  globalThis.PropertiesService = {
    getScriptProperties: () => ({
      getProperty: (chave) => (armazem.has(chave) ? armazem.get(chave) : null),
      setProperty: (chave, valor) => armazem.set(chave, valor)
    })
  };
  globalThis.SpreadsheetApp = {
    openById: () => ({ getSheetByName: (pedida) => (pedida === nome ? folha : null) })
  };
  globalThis.LockService = { getScriptLock: () => trava };
  return { armazem, contagem };
}

test('apagar remove as linhas do campo indicado, de baixo para cima', () => {
  const folha = folhaFalsa('Parcelas', [
    { id_parcela: 'PAR-00001', id_condicao: 'CON-00001' },
    { id_parcela: 'PAR-00002', id_condicao: 'CON-00002' },
    { id_parcela: 'PAR-00003', id_condicao: 'CON-00001' },
    { id_parcela: 'PAR-00004', id_condicao: 'CON-00003' },
    { id_parcela: 'PAR-00005', id_condicao: 'CON-00001' }
  ]);
  instalarAmbiente('Parcelas', folha);

  const removidas = apagar('Parcelas', 'id_condicao', ['CON-00001']);

  assert.equal(removidas, 3);
  // De baixo para cima: 5, 3 e 1 (linhas da planilha 6, 4 e 2).
  assert.deepEqual(folha.apagadas, [6, 4, 2]);
  const colunaCondicao = colunasDaAba('Parcelas').indexOf('id_condicao');
  assert.deepEqual(folha.idsRestantes(colunaCondicao), ['CON-00002', 'CON-00003']);
});

test('apagar sem alvo nao toca na planilha', () => {
  const folha = folhaFalsa('Parcelas', [{ id_parcela: 'PAR-00001', id_condicao: 'CON-00001' }]);
  instalarAmbiente('Parcelas', folha);
  assert.equal(apagar('Parcelas', 'id_condicao', []), 0);
  assert.deepEqual(folha.apagadas, []);
});

// Defeito real de 17/09/2026: apagar todas as linhas de uma aba faz o Sheets
// recusar ("Nao e possivel excluir todas as linhas nao congeladas") e aborta a
// limpeza no meio. A ultima linha passa a ser limpa, nao apagada.
test('esvaziar a aba limpa a ultima linha em vez de apagar', () => {
  const folha = folhaFalsa('Parcelas', [
    { id_parcela: 'PAR-00001', id_condicao: 'CON-00001' },
    { id_parcela: 'PAR-00002', id_condicao: 'CON-00001' }
  ]);
  instalarAmbiente('Parcelas', folha);

  const removidas = apagar('Parcelas', 'id_condicao', ['CON-00001']);

  assert.equal(removidas, 2, 'as duas linhas deixam de existir para a leitura');
  assert.deepEqual(folha.apagadas, [2], 'apaga so o que nao esvazia a aba');
  // A linha preservada sobe junto com a remocao das linhas de cima.
  assert.deepEqual(folha.limpas, [2], 'a ultima linha e limpa, nao apagada');
  const colunaCondicao = colunasDaAba('Parcelas').indexOf('id_condicao');
  assert.deepEqual(folha.idsRestantes(colunaCondicao), ['']);
});

test('comTrava libera a trava mesmo quando o trecho falha', () => {
  let liberada = false;
  globalThis.LockService = {
    getScriptLock: () => ({ tryLock: () => true, releaseLock: () => { liberada = true; } })
  };
  assert.throws(() => comTrava(() => { throw new Error('falha proposital'); }), /falha proposital/);
  assert.equal(liberada, true, 'a trava precisa ser liberada no finally');
});

test('comTrava recusa em vez de gravar sem exclusao mutua', () => {
  globalThis.LockService = {
    getScriptLock: () => ({ tryLock: () => false, releaseLock: () => {} })
  };
  let executou = false;
  assert.throws(
    () => comTrava(() => { executou = true; }),
    /SISTEMA_OCUPADO/
  );
  assert.equal(executou, false, 'sem a trava o trecho critico nao roda');
});

test('comTrava permite aninhamento dentro da mesma execucao', () => {
  const folha = folhaFalsa('Parcelas', []);
  const ambiente = instalarAmbiente('Parcelas', folha);
  assert.equal(
    comTrava(() => comTrava(() => 'ok')),
    'ok'
  );
  assert.equal(ambiente.contagem.travas, 1, 'a trava nao pode ser pedida duas vezes na mesma execucao');
});

// O defeito medido em 16/09/2026: o identificador vinha da leitura da planilha,
// e a leitura chegou defasada mesmo com a trava em vigor — duas execucoes
// gravaram o mesmo ACO-00034. Agora o contador vive em Script Properties.
test('o identificador vem do contador, nao da leitura da planilha', () => {
  const folha = folhaFalsa('Acordos', [{ id_acordo: 'ACO-00033' }]);
  const ambiente = instalarAmbiente('Acordos', folha);
  assert.equal(proximoId('Acordos'), 'ACO-00034', 'primeiro id nasce do maior da aba');
  assert.equal(ambiente.armazem.get('CONTADOR_ACO'), '34');
  assert.equal(proximoId('Acordos'), 'ACO-00035', 'depois so o contador decide');
  assert.equal(proximoId('Acordos'), 'ACO-00036');
});

test('contador defasado avanca em vez de repetir identificador', () => {
  const folha = folhaFalsa('Acordos', [{ id_acordo: 'ACO-00040' }]);
  const ambiente = instalarAmbiente('Acordos', folha);
  ambiente.armazem.set('CONTADOR_ACO', '39');
  assert.equal(proximoId('Acordos'), 'ACO-00041');
  assert.equal(ambiente.armazem.get('CONTADOR_ACO'), '41');
});
