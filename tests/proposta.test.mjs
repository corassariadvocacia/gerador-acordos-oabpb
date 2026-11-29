import test from 'node:test';
import assert from 'node:assert/strict';
import { montarAppsScript, dadosDeAcordo } from './apoio/appsScriptFalso.mjs';
import * as servidor from '../src/server/Code.js';

test('rascunho entrega proposta com entrada, parcelas ajustadas e taxas separadas', () => {
  montarAppsScript();
  const salvo = servidor.salvarAcordo(dadosDeAcordo({
    valorPrincipal: 1000.01, valorCdaOriginal: 2000,
    principal: { meio: 'pix', parcelas: 3, primeiroVencimento: '2026-10-31',
      temEntrada: true, valorEntrada: 100, vencimentoEntrada: '2026-10-10' }
  }));
  const texto = servidor.getAcordo(salvo.id_acordo).propostaWhatsapp;
  assert.ok(texto, 'cartão precisa oferecer a proposta');
  assert.match(texto, /\*Proposta de acordo/);
  assert.match(texto, /MARIA DE TESTE/);
  assert.match(texto, /2024, 2025/);
  assert.match(texto, /0800001-02\.2026\.4\.05\.8201/);
  assert.match(texto, /Entrada.*100,00.*10\/10\/2026/);
  assert.match(texto, /Parcela 3.*300,01.*31\/12\/2026/);
  assert.match(texto, /PIX/);
  assert.match(texto, /Honorários.*100,00/);
  assert.match(texto, /Custas.*10,00/);
  assert.match(texto, /1\.110,01/);
  assert.match(texto, /aceitação e formalização/);
});

test('salvar proposta usa apenas _RASCUNHOS; gerar minuta usa pasta definitiva', () => {
  montarAppsScript();
  const criados = [];
  const pasta = caminho => ({
    getFoldersByName: () => ({ hasNext: () => false }),
    createFolder: nome => pasta(`${caminho}/${nome}`),
    createFile: nome => { criados.push({ caminho, nome: typeof nome === 'string' ? nome : nome.nomeBlob }); return { getId: () => 'arquivo', getUrl: () => 'https://drive.google.com/file/d/arquivo/view' }; }
  });
  DriveApp.getFolderById = () => pasta('acervo');
  const salvo = servidor.salvarAcordo(dadosDeAcordo());
  assert.equal(criados.length, 1);
  assert.match(criados[0].caminho, /^acervo\/_RASCUNHOS\//);
  assert.match(criados[0].nome, /proposta.*v1\.txt$/);
  servidor.gerarDocumento(salvo.id_acordo);
  const pdf = criados.find(f => /\.pdf$/.test(f.nome));
  assert.ok(pdf);
  assert.doesNotMatch(pdf.caminho, /_RASCUNHOS/);
});

test('falha no Drive mantém cadastro salvo e proposta acessível sem duplicar acordo', () => {
  const ambiente = montarAppsScript();
  DriveApp.getFolderById = () => { throw new Error('Drive indisponível'); };
  const salvo = servidor.salvarAcordo(dadosDeAcordo());
  assert.equal(salvo.salvo, true);
  assert.match(salvo.avisoRascunho, /não foi arquivada/);
  assert.equal(ambiente.registros('Acordos').length, 1);
  assert.equal(servidor.getAcordo(salvo.id_acordo).propostaWhatsapp, salvo.propostaWhatsapp);
});

test('editar rascunho entrega condições atuais e cria nova versão da proposta', () => {
  montarAppsScript();
  const salvo = servidor.salvarAcordo(dadosDeAcordo());
  const editado = servidor.salvarAcordo(dadosDeAcordo({ idAcordo: salvo.id_acordo,
    versao: salvo.versao, valorPrincipal: 2000 }));
  assert.equal(editado.versao, 2);
  const texto = servidor.getAcordo(salvo.id_acordo).propostaWhatsapp;
  assert.match(texto, /Principal: R\$ 2\.000,00/);
  assert.doesNotMatch(texto, /Parcela 1: R\$ 500,00/);
});

test('busca e criação de pastas usam trava; escrita da proposta libera a trava', () => {
  const ambiente = montarAppsScript();
  const pasta = {
    getFoldersByName: () => {
      assert.equal(ambiente.trava.presa, true, 'evitar pastas duplicadas em cadastros simultâneos');
      return { hasNext: () => false };
    },
    createFolder: () => pasta,
    createFile: () => {
      assert.equal(ambiente.trava.presa, false, 'escrita do arquivo não deve bloquear outros casos');
      return { getId: () => 'txt', getUrl: () => 'https://drive.google.com/file/d/txt/view' };
    }
  };
  DriveApp.getFolderById = () => pasta;
  const salvo = servidor.salvarAcordo(dadosDeAcordo());
  assert.equal(salvo.avisoRascunho, undefined);
  assert.equal(salvo.arquivoProposta.id, 'txt');
});
