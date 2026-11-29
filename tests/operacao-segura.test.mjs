import test from 'node:test';
import assert from 'node:assert/strict';
import { montarAppsScript, dadosDeAcordo } from './apoio/appsScriptFalso.mjs';
import * as servidor from '../src/server/Code.js';
import { montarPlanoCondicao } from '../src/lib/planoPagamento.js';
import { clausulaSegunda } from '../src/lib/clausulas.js';
import { validarCnj } from '../src/lib/validacao.js';
import { exigirVersaoEsperada } from '../src/lib/fluxo.js';

test('mover card livremente preserva documentos, pagamentos e protocolos', () => {
  const ambiente = montarAppsScript();
  const salvo = servidor.salvarAcordo(dadosDeAcordo());
  const antes = Object.fromEntries(['Processos', 'Parcelas', 'Arquivos', 'Autorizacoes'].map(n => [n, ambiente.registros(n)]));
  for (const destino of ['concluido', 'rascunho', 'protocolar', 'assinada_recebida', 'enviado_financeiro']) {
    servidor.executarAcao({ idAcordo: salvo.id_acordo, acao: 'moverCard', parametros: { destino } });
    const acordo = ambiente.registros('Acordos')[0];
    assert.equal(acordo.etapa_quadro, destino);
    assert.equal(acordo.status, 'rascunho');
    assert.equal(acordo.versao, 1);
  }
  for (const n of Object.keys(antes)) assert.deepEqual(ambiente.registros(n), antes[n]);
  assert.equal(servidor.getBootstrapData().acordos[0].etapa_quadro, 'enviado_financeiro');
  for (const parametros of [{ statusEsperado: 'concluido' }, { versaoEsperada: 999 }]) {
    assert.throws(() => servidor.executarAcao({ idAcordo: salvo.id_acordo, acao: 'moverCard',
      parametros: { destino: 'rascunho', ...parametros } }), /VERSAO_DESATUALIZADA/);
  }
  assert.throws(() => servidor.executarAcao({ idAcordo: salvo.id_acordo, acao: 'moverCard', parametros: { destino: 'invalido' } }), /ETAPA_INVALIDA/);
  assert.throws(() => servidor.executarAcao({ idAcordo: salvo.id_acordo, acao: 'moverCard', parametros: {
    destino: 'rascunho', etapaQuadroEsperada: 'protocolar' } }), /VERSAO_DESATUALIZADA/);
});

test('arraste com estado ou versao obsoletos nao grava transicao', () => {
  const ambiente = montarAppsScript();
  const salvo = servidor.salvarAcordo(dadosDeAcordo());
  assert.throws(() => servidor.executarAcao({ idAcordo: salvo.id_acordo, acao: 'gerarDocumento',
    parametros: { statusEsperado: 'rascunho', versaoEsperada: 999 } }), /VERSAO_DESATUALIZADA/);
  assert.equal(ambiente.registros('Acordos')[0].versao, 1);
  assert.equal(ambiente.registros('Arquivos').length, 0);
});

test('versao vazia de acordo legado usa o mesmo padrao 1 do quadro', () => {
  const ambiente = montarAppsScript();
  const salvo = servidor.salvarAcordo(dadosDeAcordo());
  const acordo = ambiente.registros('Acordos')[0];
  acordo.versao = '';
  // A guarda e compartilhada pelas acoes e deve interpretar o payload legado.
  assert.doesNotThrow(() => exigirVersaoEsperada(acordo, { versaoEsperada: 1 }));
  assert.throws(() => exigirVersaoEsperada(acordo, { versaoEsperada: 2 }), /VERSAO_DESATUALIZADA/);
});

test('entrada maior que o principal e recusada sem gravar o acordo', () => {
  const ambiente = montarAppsScript();
  assert.throws(() => servidor.salvarAcordo(dadosDeAcordo({
    principal: { meio: 'boleto', parcelas: 2, primeiroVencimento: '2026-10-10',
      temEntrada: true, valorEntrada: 1500, vencimentoEntrada: '2026-10-01' }
  })), /ENTRADA_INVALIDA/);
  assert.equal(ambiente.registros('Acordos').length, 0);
});

test('entrada que quita o valor nao produz parcelas de valor zero', () => {
  const plano = montarPlanoCondicao({ valor: 100, parcelas: 2, primeiroVencimento: '2026-10-10',
    temEntrada: true, valorEntrada: 100, vencimentoEntrada: '2026-10-01' });
  assert.deepEqual(plano.parcelas, [{ numero: 0, tipoParcela: 'entrada', valor: 100, vencimento: '2026-10-01' }]);
  assert.equal(plano.total, 100);
});

test('parcelas fracionarias e vencimento impossivel sao recusados', () => {
  assert.throws(() => montarPlanoCondicao({ valor: 100, parcelas: 1.5,
    primeiroVencimento: '2026-10-10' }), /PARCELAS_INVALIDAS/);
  assert.throws(() => montarPlanoCondicao({ valor: 100, parcelas: 2,
    primeiroVencimento: '2026-02-31' }), /VENCIMENTO_INVALIDO/);
});

test('clausula discrimina entrada e o ajuste de centavos da ultima parcela', () => {
  const texto = clausulaSegunda({ condicoes: [{ tipo: 'principal', meio: 'boleto', valor: 100,
    parcelas: 3, primeiroVencimento: '2026-10-10', temEntrada: true, valorEntrada: 10,
    vencimentoEntrada: '2026-10-01' }] });
  assert.match(texto, /entrada.*10,00.*01\/10\/2026/);
  assert.match(texto, /30,00/);
  const comResto = clausulaSegunda({ condicoes: [{ tipo: 'principal', meio: 'boleto', valor: 100,
    parcelas: 3, primeiroVencimento: '2026-10-10' }] });
  assert.match(comResto, /33,34/);
});

test('taxas parceladas aparecem como parcelas no documento', () => {
  const texto = clausulaSegunda({ condicoes: [{ tipo: 'taxas', meio: 'boleto', valor: 105,
    parcelas: 2, primeiroVencimento: '2026-10-10' }] });
  assert.match(texto, /2.*parcelas.*52,50/);
  assert.doesNotMatch(texto, /boleto bancário único/);
  assert.match(texto, /2 \(duas\) parcelas/);
});

test('geracao formata Docs com timbre e a falha de paginacao nao publica arquivos', () => {
  const ambiente = montarAppsScript();
  const salvo = servidor.salvarAcordo(dadosDeAcordo());
  let chamadas = 0;
  globalThis.Docs.Documents.batchUpdate = () => { if (++chamadas === 2) throw new Error('FALHA_DOCS_API'); };
  assert.throws(() => servidor.gerarDocumento(salvo.id_acordo), /FALHA_DOCS_API/);
  const doc = ambiente.documentos[0];
  assert.equal(doc.corpo.setMarginTopValor, 127.55);
  assert.equal(doc.cabecalho.filhos[0].imagens[0].largura, 202);
  // Rodapé em texto com a nova sede (06/11/2026), sem a imagem antiga.
  assert.equal(doc.rodape.filhos.length, 3);
  assert.match(doc.rodape.filhos[1].texto, /Avenida João Cirilo da Silva, 4041/);
  assert.equal(doc.rodape.filhos.every(p => p.imagens.length === 0), true);
  assert.equal(doc.corpo.filhos.some(p => p.texto === 'HARRISON TARGINO'), false);
  assert.equal(doc.corpo.filhos.find(p => p.texto === 'Advogado EXECUTADO').formato.setFontFamily[0], 'Work Sans');
  assert.equal(ambiente.registros('Acordos')[0].status, 'rascunho');
  assert.equal(ambiente.registros('Arquivos').filter(a => a.situacao === 'ativa').length, 0);
});

test('termo nao herda cabecalhos exclusivos da primeira pagina ou paginas pares', () => {
  montarAppsScript();
  let requests;
  globalThis.Docs.Documents.batchUpdate = payload => { requests = payload.requests; };
  const salvo = servidor.salvarAcordo(dadosDeAcordo());
  servidor.gerarDocumento(salvo.id_acordo);
  const estilo = requests.find(r => r.updateDocumentStyle).updateDocumentStyle;
  assert.equal(estilo.documentStyle.useFirstPageHeaderFooter, false);
  assert.equal(estilo.documentStyle.useEvenPageHeaderFooter, false);
  assert.match(estilo.fields, /useFirstPageHeaderFooter/);
  assert.match(estilo.fields, /useEvenPageHeaderFooter/);
});

test('geracao desativa cabecalhos exclusivos antes de abrir e salvar o Docs', () => {
  montarAppsScript();
  let formatado = false;
  let sincronizado = false;
  const abrir = globalThis.DocumentApp.openById;
  globalThis.Docs.Documents.batchUpdate = () => { formatado = true; };
  globalThis.DocumentApp.openById = id => {
    const doc = abrir(id);
    if (formatado) doc.saveAndClose = () => { sincronizado = true; };
    return doc;
  };
  const salvo = servidor.salvarAcordo(dadosDeAcordo());
  servidor.gerarDocumento(salvo.id_acordo);
  assert.equal(sincronizado, true);
});

test('edicao durante geracao e recusada sem alterar o cadastro', () => {
  const ambiente = montarAppsScript();
  const salvo = servidor.salvarAcordo(dadosDeAcordo());
  ambiente.props.set(`GERACAO_${salvo.id_acordo}`, String(Date.now()));
  assert.throws(() => servidor.salvarAcordo(dadosDeAcordo({ idAcordo: salvo.id_acordo,
    versao: 1, valorPrincipal: 1200 })), /GERACAO_EM_ANDAMENTO/);
  assert.equal(ambiente.registros('Acordos')[0].valor_principal, 1000);
});

test('mudanca de versao durante geracao nao publica documento obsoleto', () => {
  const ambiente = montarAppsScript();
  const salvo = servidor.salvarAcordo(dadosDeAcordo());
  const abrir = globalThis.DocumentApp.openById;
  let alterado = false;
  globalThis.DocumentApp.openById = (...args) => {
    if (!alterado) {
      alterado = true;
      const aba = ambiente.abas.get('Acordos');
      aba.linhas[0][aba.cabecalho.indexOf('versao')] = 2;
    }
    return abrir(...args);
  };
  assert.throws(() => servidor.gerarDocumento(salvo.id_acordo), /VERSAO_DESATUALIZADA/);
  assert.equal(ambiente.registros('Acordos')[0].status, 'rascunho');
  assert.equal(ambiente.registros('Arquivos').filter(a => a.situacao === 'ativa').length, 0);
});

test('falha ao substituir condicoes restaura cadastro e filhos anteriores', () => {
  const ambiente = montarAppsScript();
  const salvo = servidor.salvarAcordo(dadosDeAcordo());
  const abas = ['Acordos', 'Processos', 'Exercicios', 'Condicoes', 'Parcelas', 'Arquivos',
    'Autorizacoes', 'EventosAuditoria'];
  const antes = Object.fromEntries(abas.map(nome => [nome, ambiente.registros(nome)]));
  const folha = ambiente.abas.get('Condicoes');
  const inserir = folha.appendRow;
  let falhou = false;
  folha.appendRow = linha => {
    if (!falhou) { falhou = true; throw new Error('FALHA_SIMULADA_NA_GRAVACAO'); }
    return inserir(linha);
  };
  assert.throws(() => servidor.salvarAcordo(dadosDeAcordo({ idAcordo: salvo.id_acordo,
    versao: 1, valorPrincipal: 1200 })), /FALHA_SIMULADA_NA_GRAVACAO/);
  for (const nome of abas) assert.deepEqual(ambiente.registros(nome), antes[nome], nome);
  assert.ok(ambiente.drive.criados.some(a => /antes-edicao/.test(a.nome)), 'copia de recuperacao ausente');
});

test('falha no flush final restaura acordo e filhos anteriores', () => {
  const ambiente = montarAppsScript();
  const salvo = servidor.salvarAcordo(dadosDeAcordo());
  const antes = ambiente.registros('Acordos');
  const filhosAntes = ambiente.registros('Condicoes');
  const flush = globalThis.SpreadsheetApp.flush;
  let chamadas = 0;
  globalThis.SpreadsheetApp.flush = () => {
    chamadas += 1;
    if (chamadas === 2) throw new Error('FALHA_FLUSH');
    return flush();
  };
  assert.throws(() => servidor.salvarAcordo(dadosDeAcordo({ idAcordo: salvo.id_acordo,
    versao: 1, valorPrincipal: 1200 })), /FALHA_FLUSH/);
  assert.deepEqual(ambiente.registros('Acordos'), antes);
  assert.deepEqual(ambiente.registros('Condicoes'), filhosAntes);
});

test('valores nao finitos nunca produzem plano financeiro', () => {
  for (const valor of [NaN, Infinity, -Infinity]) {
    assert.throws(() => montarPlanoCondicao({ valor, parcelas: 2,
      primeiroVencimento: '2026-10-10' }), /VALOR_INVALIDO/);
  }
});

test('CNJ valido usa modulo 97 e considera os quatro digitos da origem', () => {
  assert.deepEqual(validarCnj('0937798-52.2025.4.05.8201'), { mascaraOk: true, digitoOk: true });
  assert.deepEqual(validarCnj('0937798-56.2025.4.05.8200'), { mascaraOk: true, digitoOk: false });
});

test('rollback preserva texto de WhatsApp legado guardado como formula', () => {
  const ambiente = montarAppsScript();
  const salvo = servidor.salvarAcordo(dadosDeAcordo());
  const acordos = ambiente.abas.get('Acordos');
  const coluna = acordos.cabecalho.indexOf('whatsapp');
  acordos.linhas[0][coluna] = '#ERROR!';
  acordos.formulas[`2,${coluna + 1}`] = '=+55 (83) 99999-1234';
  const condicoes = ambiente.abas.get('Condicoes');
  const inserir = condicoes.appendRow;
  let falhou = false;
  condicoes.appendRow = linha => {
    if (!falhou) { falhou = true; throw new Error('FALHA_DEPOIS_DA_EDICAO'); }
    return inserir(linha);
  };
  assert.throws(() => servidor.salvarAcordo(dadosDeAcordo({ idAcordo: salvo.id_acordo,
    versao: 1, valorPrincipal: 1200 })), /FALHA_DEPOIS_DA_EDICAO/);
  assert.match(ambiente.registros('Acordos')[0].whatsapp, /\+55 \(83\) 99999-1234/);
});
