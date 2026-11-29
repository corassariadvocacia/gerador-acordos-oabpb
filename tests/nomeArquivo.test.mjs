import test from 'node:test';
import assert from 'node:assert/strict';
import { nomeDoArquivo, pastaDoMes } from '../src/server/nomeArquivo.js';

test('monta o nome padronizado do PDF', () => {
  assert.equal(
    nomeDoArquivo('Maria Exemplo da Silva', 'acordo', '2026-04-06'),
    'MARIA EXEMPLO DA SILVA - acordo - 2026-04-06.pdf'
  );
  assert.equal(
    nomeDoArquivo('Maria Exemplo da Silva', 'acordo assinado', '2026-04-06'),
    'MARIA EXEMPLO DA SILVA - acordo assinado - 2026-04-06.pdf'
  );
});

test('remove acento e caractere invalido do nome', () => {
  assert.equal(
    nomeDoArquivo('José D`Ávila / Filho', 'acordo', '2026-09-16'),
    'JOSE D AVILA FILHO - acordo - 2026-09-16.pdf'
  );
});

test('pasta do mes segue o padrao do acervo', () => {
  assert.equal(pastaDoMes('2026-04-06'), '04. ABRIL');
  assert.equal(pastaDoMes('2026-01-31'), '01. JANEIRO');
});

test('a extensao acompanha o formato gerado', () => {
  assert.equal(
    nomeDoArquivo('Maria Exemplo da Silva', 'acordo', '2026-04-06', 'docx'),
    'MARIA EXEMPLO DA SILVA - acordo - 2026-04-06.docx'
  );
  assert.equal(
    nomeDoArquivo('Maria Exemplo da Silva', 'acordo', '2026-04-06'),
    'MARIA EXEMPLO DA SILVA - acordo - 2026-04-06.pdf'
  );
});
