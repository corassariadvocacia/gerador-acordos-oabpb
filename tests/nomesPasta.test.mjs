import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ehCandidataARenomeacao,
  ehPastaDeMes,
  marcadorConclusao,
  nomeSemStatus
} from '../src/lib/nomesPasta.js';

test('remove o sufixo de caso concluido', () => {
  assert.deepEqual(nomeSemStatus('KZEWA XITVOUZI VIUI - OK'), {
    nome: 'KZEWA XITVOUZI VIUI',
    renomeavel: true,
    motivo: ''
  });
});

// Caso real do acervo: dois marcadores no mesmo nome, em 06. JUNHO.
test('remove o segundo marcador quando o nome traz dois', () => {
  assert.deepEqual(nomeSemStatus('ITEUBUA MO LIZDITQA WOCA - SÓ FELIPE E THIAGO - OK'), {
    nome: 'ITEUBUA MO LIZDITQA WOCA',
    renomeavel: true,
    motivo: ''
  });
});

test('caso em andamento fica intacto', () => {
  assert.equal(ehCandidataARenomeacao('ABVIZ POZAWUVA KOJOZZI - HONORÁRIOS NO FINAL DO MÊS'), false);
  assert.deepEqual(nomeSemStatus('ABVIZ POZAWUVA KOJOZZI - HONORÁRIOS NO FINAL DO MÊS'), {
    nome: 'ABVIZ POZAWUVA KOJOZZI - HONORÁRIOS NO FINAL DO MÊS',
    renomeavel: false,
    motivo: 'SEM_MARCADOR_DE_CONCLUSAO'
  });
});

// O marcador de roteamento diz quem cuida do caso, nao que ele terminou.
// Sozinho, nao autoriza renomear.
test('marcador de roteamento, sozinho, nao autoriza renomear', () => {
  assert.equal(ehCandidataARenomeacao('MARIA DA SILVA - SÓ FELIPE E THIAGO'), false);
  assert.equal(nomeSemStatus('MARIA DA SILVA - SÓ FELIPE E THIAGO').renomeavel, false);
});

// Salvaguarda: a regra nao adivinha marcador que nao conhece.
test('nao renomeia quando sobra marcador desconhecido', () => {
  const resultado = nomeSemStatus('MARIA DA SILVA - VERIFICAR - OK');
  assert.equal(resultado.renomeavel, false);
  assert.equal(resultado.motivo, 'AINDA_TEM_MARCADOR');
  assert.equal(resultado.nome, 'MARIA DA SILVA - VERIFICAR');
});

// Com a regra tolerante o marcador e reconhecido mesmo sem a pessoa antes, e o
// nome resultante ficaria vazio — o Drive recusa renomear para vazio.
test('nome composto so do marcador nao vira nome vazio', () => {
  assert.equal(ehCandidataARenomeacao(' - OK'), true);
  assert.deepEqual(nomeSemStatus(' - OK'), {
    // O nome de trabalho e sempre aparado; o espaco a esquerda do traco e o
    // proprio inicio do marcador.
    nome: '- OK',
    renomeavel: false,
    motivo: 'NOME_VAZIO'
  });
});

// Quatro pastas reais do acervo escrevem o marcador fora da forma canonica.
test('aceita o marcador em minusculo', () => {
  assert.deepEqual(nomeSemStatus('CIZBUA TOUCIA VIZCUWB CAZZOB - ok'), {
    nome: 'CIZBUA TOUCIA VIZCUWB CAZZOB',
    renomeavel: true,
    motivo: ''
  });
  assert.deepEqual(nomeSemStatus('BODOZUWA PEOMOB MI BUTDI - ok').nome, 'BODOZUWA PEOMOB MI BUTDI');
});

test('aceita o marcador sem espaco antes do traco', () => {
  assert.equal(marcadorConclusao('Leilah- OK'), '- OK');
  assert.deepEqual(nomeSemStatus('Leilah- OK').nome, 'Leilah');
  assert.deepEqual(nomeSemStatus('CIUZHB LIBIMA BUTD- OK').nome, 'CIUZHB LIBIMA BUTD');
});

test('aceita o marcador colado no nome, sem espaco nenhum', () => {
  assert.equal(marcadorConclusao('TELUIWA QAWAZUA MO LIZDITQA-OK'), '-OK');
  assert.deepEqual(nomeSemStatus('TELUIWA QAWAZUA MO LIZDITQA-OK').nome, 'TELUIWA QAWAZUA MO LIZDITQA');
});

test('marcador no meio do nome nao conta', () => {
  assert.equal(ehCandidataARenomeacao('MARIA OK SILVA'), false);
  assert.equal(marcadorConclusao('MARIA OK SILVA'), '');
});

test('reconhece as pastas de mes', () => {
  assert.equal(ehPastaDeMes('04. ABRIL'), true);
  assert.equal(ehPastaDeMes('_BACKUPS'), false);
  assert.equal(ehPastaDeMes('12. DEZEMBRO'), true);
  assert.equal(ehPastaDeMes('PETIÇÕES'), false);
});
