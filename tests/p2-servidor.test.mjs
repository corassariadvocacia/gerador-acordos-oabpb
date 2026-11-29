// Rodada P2 (23/09/2026): fechamento da especificacao. Cada teste exercita o
// servidor de verdade contra o Apps Script falso de tests/apoio e prova um
// achado da auditoria (A1 a A12), no comportamento, e nao no texto do codigo.
import test from 'node:test';
import assert from 'node:assert/strict';
import { montarAppsScript, dadosDeAcordo } from './apoio/appsScriptFalso.mjs';
import { podeExecutar } from '../src/server/papeis.js';

const servidor = await import('../src/server/Code.js');

function como(conta, opcoes = {}) {
  return montarAppsScript({ conta, ...opcoes });
}

function acordoSalvo(ambiente, extra = {}) {
  const resposta = servidor.salvarAcordo(dadosDeAcordo(extra));
  assert.equal(resposta.salvo, true, JSON.stringify(resposta.calculado && resposta.calculado.validacao));
  return resposta;
}

function acordo(ambiente, id) {
  return ambiente.registros('Acordos').find((a) => a.id_acordo === id);
}

function avancar(id, acao, parametros = {}) {
  return servidor.executarAcao({ idAcordo: id, acao, parametros });
}

// Leva o acordo ate "aguardando pagamento" pelo caminho ordinario.
function ateAguardandoPagamento(ambiente) {
  const { id_acordo: id } = acordoSalvo(ambiente);
  avancar(id, 'gerarDocumento');
  avancar(id, 'enviarAssinatura');
  avancar(id, 'registrarAssinatura');
  avancar(id, 'enviarFinanceiro');
  avancar(id, 'cobrancaEmitida');
  assert.equal(acordo(ambiente, id).status, 'aguardando_pagamento');
  return id;
}

function primeirasParcelas(ambiente, id) {
  const condicoes = ambiente.registros('Condicoes').filter((c) => c.id_acordo === id);
  return condicoes.map((c) =>
    ambiente
      .registros('Parcelas')
      .filter((p) => p.id_condicao === c.id_condicao)
      .sort((a, b) => Number(a.numero) - Number(b.numero))[0]
  );
}

// ------------------------------------------------------------ A1 validacao

test('A1: validacao bloqueante reprovada nao grava nada', () => {
  const ambiente = como('operador@gmail.com');
  const resposta = servidor.salvarAcordo(dadosDeAcordo({ processos: [], exercicios: [] }));
  assert.equal(resposta.salvo, false);
  assert.ok(resposta.calculado.validacao.erros.length >= 2);
  assert.equal(ambiente.registros('Acordos').length, 0);
  assert.equal(ambiente.escritas.some((e) => e.startsWith('appendRow:')), false);
});

test('A1: acordo valido e gravado em rascunho, versao 1', () => {
  const ambiente = como('operador@gmail.com');
  const resposta = acordoSalvo(ambiente);
  const registro = acordo(ambiente, resposta.id_acordo);
  assert.equal(registro.status, 'rascunho');
  assert.equal(Number(registro.versao), 1);
});

// ------------------------------------------------------------ A2 edicao

test('A2: edicao substitui processos, condicoes e parcelas em vez de duplicar', () => {
  const ambiente = como('operador@gmail.com');
  const { id_acordo: id } = acordoSalvo(ambiente);
  const antes = {
    processos: ambiente.registros('Processos').length,
    condicoes: ambiente.registros('Condicoes').length,
    parcelas: ambiente.registros('Parcelas').length
  };
  const editado = servidor.salvarAcordo(dadosDeAcordo({ idAcordo: id, versao: 1, valorPrincipal: 1200 }));
  assert.equal(editado.salvo, true);
  assert.equal(editado.versao, 2);
  assert.equal(ambiente.registros('Acordos').length, 1);
  assert.equal(ambiente.registros('Processos').length, antes.processos);
  assert.equal(ambiente.registros('Condicoes').length, antes.condicoes);
  assert.equal(ambiente.registros('Parcelas').length, antes.parcelas);
  assert.equal(Number(acordo(ambiente, id).valor_principal), 1200);
});

test('A2: gravacao com versao desatualizada e recusada', () => {
  const ambiente = como('operador@gmail.com');
  const { id_acordo: id } = acordoSalvo(ambiente);
  servidor.salvarAcordo(dadosDeAcordo({ idAcordo: id, versao: 1 }));
  assert.throws(
    () => servidor.salvarAcordo(dadosDeAcordo({ idAcordo: id, versao: 1 })),
    /VERSAO_DESATUALIZADA/
  );
});

test('A2: id inexistente nao cria acordo com id escolhido pelo cliente', () => {
  como('operador@gmail.com');
  assert.throws(
    () => servidor.salvarAcordo(dadosDeAcordo({ idAcordo: 'ACO-99999', versao: 1 })),
    /ACORDO_NAO_ENCONTRADO/
  );
});

test('A2: depois da assinatura so o autorizador altera, com justificativa, e o caso volta ao rascunho', () => {
  const ambiente = como('operador@gmail.com');
  const { id_acordo: id } = acordoSalvo(ambiente);
  avancar(id, 'gerarDocumento');
  avancar(id, 'enviarAssinatura');
  avancar(id, 'registrarAssinatura');
  const versao = Number(acordo(ambiente, id).versao);
  assert.throws(
    () => servidor.salvarAcordo(dadosDeAcordo({ idAcordo: id, versao, justificativa: 'x' })),
    /PERMISSAO_NEGADA/
  );
  ambiente.trocarConta('autorizador@gmail.com');
  assert.throws(
    () => servidor.salvarAcordo(dadosDeAcordo({ idAcordo: id, versao })),
    /JUSTIFICATIVA_OBRIGATORIA/
  );
  const editado = servidor.salvarAcordo(
    dadosDeAcordo({ idAcordo: id, versao, justificativa: 'renegociacao pedida pelo executado' })
  );
  assert.equal(editado.status, 'rascunho');
  const autorizacoes = ambiente.registros('Autorizacoes').map((a) => a.tipo);
  assert.deepEqual(autorizacoes, ['alteracao_pos_assinatura']);
  // Historico preservado: o evento da edicao guarda o estado anterior.
  const evento = ambiente.registros('EventosAuditoria').find((e) => e.acao === 'editarAcordo');
  assert.match(evento.estado_anterior, /assinada_recebida/);
  // Documentos da versao assinada ficam superados.
  const ativos = ambiente.registros('Arquivos').filter((a) => a.situacao === 'ativa');
  assert.equal(ativos.length, 0);
});

test('A2: parcela ja confirmada impede regravar o plano', () => {
  const ambiente = como('autorizador@gmail.com');
  const id = ateAguardandoPagamento(ambiente);
  const [primeira] = primeirasParcelas(ambiente, id);
  avancar(id, 'registrarPagamento', { idParcela: primeira.id_parcela, comprovanteRef: 'GRU 1' });
  const versao = Number(acordo(ambiente, id).versao);
  assert.throws(
    () => servidor.salvarAcordo(dadosDeAcordo({ idAcordo: id, versao, justificativa: 'x' })),
    /PAGAMENTO_CONFIRMADO_IMPEDE_EDICAO/
  );
});

// ------------------------------------------------------------ A3 percentual

test('A3: honorarios fora do parametro exigem autorizador e justificativa', () => {
  const ambiente = como('operador@gmail.com');
  assert.throws(() => servidor.salvarAcordo(dadosDeAcordo({ percentualHonorarios: 12 })), /PERMISSAO_NEGADA/);
  assert.equal(ambiente.registros('Acordos').length, 0);
  ambiente.trocarConta('autorizador@gmail.com');
  assert.throws(
    () => servidor.salvarAcordo(dadosDeAcordo({ percentualHonorarios: 12 })),
    /JUSTIFICATIVA_OBRIGATORIA/
  );
  const salvo = servidor.salvarAcordo(
    dadosDeAcordo({ percentualHonorarios: 12, justificativa: 'deliberacao da diretoria' })
  );
  assert.equal(salvo.salvo, true);
  const autorizacao = ambiente.registros('Autorizacoes')[0];
  assert.equal(autorizacao.tipo, 'alteracao_percentual');
  assert.equal(autorizacao.autorizador, 'autorizador@gmail.com');
});

test('A3: valor de honorarios digitado a mao tambem e alteracao; diferenca de um centavo nao e', () => {
  como('operador@gmail.com');
  assert.throws(
    () => servidor.salvarAcordo(dadosDeAcordo({ valorHonorariosInformado: 80 })),
    /PERMISSAO_NEGADA/
  );
  const salvo = servidor.salvarAcordo(dadosDeAcordo({ valorHonorariosInformado: 100.01 }));
  assert.equal(salvo.salvo, true);
});

test('A3: "nao se aplica" nas taxas e ato do autorizador', () => {
  como('operador@gmail.com');
  assert.throws(
    () => servidor.salvarAcordo(dadosDeAcordo({ taxas: { naoSeAplica: true } })),
    /PERMISSAO_NEGADA/
  );
});

// ------------------------------------------------------------ A11 custas

test('A11: custas incidem sobre a CDA original quando informada', () => {
  como('operador@gmail.com');
  const salvo = servidor.salvarAcordo(dadosDeAcordo({ valorCdaOriginal: 2000 }));
  const taxas = salvo.calculado.condicoes.find((c) => c.tipo === 'taxas');
  assert.equal(taxas.detalhe.custas, 10);
  assert.equal(taxas.detalhe.honorarios, 100);
  assert.equal(taxas.valor, 110);
  assert.equal(
    salvo.calculado.validacao.alertas.some((a) => /CDA original ausente/.test(a)),
    false
  );
});

test('A11: sem CDA, o principal e a sugestao e o alerta continua', () => {
  como('operador@gmail.com');
  const salvo = servidor.salvarAcordo(dadosDeAcordo());
  const taxas = salvo.calculado.condicoes.find((c) => c.tipo === 'taxas');
  assert.equal(taxas.detalhe.custas, 5);
  assert.ok(salvo.calculado.validacao.alertas.some((a) => /CDA original ausente/.test(a)));
});

// ------------------------------------------------------------ A12 papeis

test('A12: operador movimenta o fluxo ordinario inteiro', () => {
  for (const acao of ['enviarAssinatura', 'apto_peticionar', 'registrarProtocolo', 'concluir']) {
    assert.equal(podeExecutar('operador', acao), true, acao);
  }
  const ambiente = como('operador@gmail.com');
  const id = ateAguardandoPagamento(ambiente);
  assert.equal(acordo(ambiente, id).status, 'aguardando_pagamento');
});

// ------------------------------------------------------------ A4 geracao

test('A4: gerar depois do envio para assinatura e recusado sem tocar no Drive', () => {
  const ambiente = como('operador@gmail.com');
  const { id_acordo: id } = acordoSalvo(ambiente);
  avancar(id, 'gerarDocumento');
  avancar(id, 'enviarAssinatura');
  const criadosAntes = ambiente.drive.criados.length;
  assert.throws(() => servidor.gerarDocumento(id), /TRANSICAO_INVALIDA|GERACAO_FORA_DA_ETAPA/);
  assert.equal(ambiente.drive.criados.length, criadosAntes);
  assert.equal(acordo(ambiente, id).status, 'enviada_assinatura');
});

test('A4: nova geracao eleva a versao e supera a anterior', () => {
  const ambiente = como('operador@gmail.com');
  const { id_acordo: id } = acordoSalvo(ambiente);
  const primeira = servidor.gerarDocumento(id);
  const segunda = servidor.gerarDocumento(id);
  assert.equal(primeira.versao, 1);
  assert.equal(segunda.versao, 2);
  const arquivos = ambiente.registros('Arquivos');
  assert.ok(arquivos.filter((a) => Number(a.versao) === 1).every((a) => a.situacao === 'superada'));
  assert.ok(arquivos.filter((a) => Number(a.versao) === 2).every((a) => a.situacao === 'ativa'));
  assert.equal(acordo(ambiente, id).status, 'minuta_gerada');
});

test('A4: falha na geracao marca a versao como erro, nao avanca e nao reutiliza o numero', () => {
  const ambiente = como('operador@gmail.com', { falharGeracao: true });
  const { id_acordo: id } = acordoSalvo(ambiente);
  assert.throws(() => avancar(id, 'gerarDocumento'), /FALHA_SIMULADA_NO_DRIVE/);
  assert.equal(acordo(ambiente, id).status, 'rascunho');
  const erro = ambiente.registros('Arquivos').find((a) => a.situacao === 'erro');
  assert.equal(Number(erro.versao), 1);
  // A proxima tentativa usa versao nova.
  const reservada = Number(acordo(ambiente, id).versao);
  assert.equal(reservada, 1);
  assert.throws(() => avancar(id, 'gerarDocumento'), /FALHA_SIMULADA/);
  const erros = ambiente.registros('Arquivos').filter((a) => a.situacao === 'erro').map((a) => Number(a.versao));
  assert.deepEqual(erros, [1, 2]);
});

// ------------------------------------------------------------ A5 protocolo

test('A5: processo de outro acordo e protocolo fora da etapa sao recusados', () => {
  const ambiente = como('operador@gmail.com');
  const a = acordoSalvo(ambiente).id_acordo;
  const b = acordoSalvo(ambiente).id_acordo;
  const processoDeB = ambiente.registros('Processos').find((p) => p.id_acordo === b);
  assert.throws(() => servidor.marcarProtocolo(a, processoDeB.id_processo), /PROCESSO_DE_OUTRO_ACORDO/);
  const processoDeA = ambiente.registros('Processos').find((p) => p.id_acordo === a);
  assert.throws(() => servidor.marcarProtocolo(a, processoDeA.id_processo), /PROTOCOLO_FORA_DA_ETAPA/);
  assert.equal(ambiente.registros('Processos').every((p) => p.protocolado === 'nao'), true);
});

test('A5: protocolo antecipado nao conclui com pagamento pendente; o pagamento conclui depois', () => {
  const ambiente = como('autorizador@gmail.com');
  const id = ateAguardandoPagamento(ambiente);
  avancar(id, 'apto_peticionar', { justificativa: 'vencimento posterior ao protocolo' });
  assert.equal(ambiente.registros('Autorizacoes')[0].tipo, 'protocolo_antecipado');
  const processo = ambiente.registros('Processos').find((p) => p.id_acordo === id);
  const marcado = servidor.marcarProtocolo(id, processo.id_processo);
  assert.equal(marcado.status, 'protocolado');
  assert.equal(marcado.pendentes, 0);
  assert.ok(marcado.pagamentosPendentes.length > 0);
  assert.throws(() => avancar(id, 'concluir'), /CONCLUSAO_COM_PENDENCIA/);
  // Auditoria do protocolo por CNJ.
  assert.ok(ambiente.registros('EventosAuditoria').some((e) => e.acao === 'registrarProtocoloCnj'));
  for (const parcela of primeirasParcelas(ambiente, id)) {
    avancar(id, 'registrarPagamento', { idParcela: parcela.id_parcela, comprovanteRef: 'comprovante' });
  }
  assert.equal(acordo(ambiente, id).status, 'concluido');
});

test('A5: caminho ordinario pago conclui ao protocolar o unico CNJ', () => {
  const ambiente = como('operador@gmail.com');
  const id = ateAguardandoPagamento(ambiente);
  for (const parcela of primeirasParcelas(ambiente, id)) {
    avancar(id, 'registrarPagamento', { idParcela: parcela.id_parcela, comprovanteRef: 'GRU' });
  }
  assert.equal(acordo(ambiente, id).status, 'apto_peticionar');
  const processo = ambiente.registros('Processos').find((p) => p.id_acordo === id);
  assert.equal(servidor.marcarProtocolo(id, processo.id_processo).status, 'concluido');
});

test('A5: parcela confirmada duas vezes e recusada', () => {
  const ambiente = como('operador@gmail.com');
  const id = ateAguardandoPagamento(ambiente);
  const [primeira] = primeirasParcelas(ambiente, id);
  avancar(id, 'registrarPagamento', { idParcela: primeira.id_parcela, comprovanteRef: 'GRU' });
  assert.throws(
    () => avancar(id, 'registrarPagamento', { idParcela: primeira.id_parcela, comprovanteRef: 'GRU' }),
    /PARCELA_JA_CONFIRMADA/
  );
});

// ------------------------------------------------------------ A9 suspensao

test('A9: suspensao exige motivo e grava prazo (padrao do parametro)', () => {
  const ambiente = como('operador@gmail.com');
  const { id_acordo: id } = acordoSalvo(ambiente);
  assert.throws(() => avancar(id, 'definirStatusParalelo', { statusParalelo: 'suspenso' }), /JUSTIFICATIVA/);
  const r = avancar(id, 'definirStatusParalelo', { statusParalelo: 'suspenso', justificativa: 'pedido de isencao' });
  assert.equal(r.prazo_status_paralelo, '2026-11-22');
  assert.equal(acordo(ambiente, id).prazo_status_paralelo, '2026-11-22');
  const limpo = avancar(id, 'definirStatusParalelo', { statusParalelo: '' });
  assert.equal(limpo.prazo_status_paralelo, '');
});

test('A9: status paralelo nao entra de carona em outra acao', () => {
  const ambiente = como('operador@gmail.com');
  const { id_acordo: id } = acordoSalvo(ambiente);
  avancar(id, 'gerarDocumento', { statusParalelo: 'quebrado' });
  assert.equal(acordo(ambiente, id).status_paralelo, '');
});

// ------------------------------------------------------------ A6 relatorios

test('A6: relatorio por etapa tem colunas e linhas, sem Date', () => {
  const ambiente = como('operador@gmail.com');
  acordoSalvo(ambiente);
  const r = servidor.relatorio('etapas');
  assert.deepEqual(r.colunas, ['etapa', 'quantidade']);
  assert.deepEqual(r.linhas, [{ etapa: 'Rascunho', quantidade: 1 }]);
  assert.equal(typeof r.geradoEm, 'string');
});

test('A6: exportacao em planilha e em PDF vai para _RELATORIOS e fica auditada', () => {
  const ambiente = como('operador@gmail.com');
  acordoSalvo(ambiente);
  const planilha = servidor.exportarRelatorio('etapas', 'planilha');
  assert.match(planilha.url, /^https:\/\/docs\.google\.com\/spreadsheets\//);
  assert.deepEqual(ambiente.planilhasCriadas[0].nova.valores, [['etapa', 'quantidade'], ['Rascunho', 1]]);
  const pdf = servidor.exportarRelatorio('concluidos', 'pdf');
  assert.match(pdf.nome, /\.pdf$/);
  assert.ok(ambiente.drive.lixeira.length >= 1, 'a planilha intermediaria do PDF vai para a lixeira');
  assert.throws(() => servidor.exportarRelatorio('etapas', 'xls'), /FORMATO_INVALIDO/);
  assert.equal(ambiente.registros('EventosAuditoria').filter((e) => e.acao === 'exportarRelatorio').length, 2);
});

// ------------------------------------------------------------ A7 administracao

test('A7: so o administrador altera parametros, dentro da faixa, com auditoria', () => {
  const ambiente = como('operador@gmail.com');
  assert.throws(() => servidor.definirParametros({ parcelas_padrao: 8 }), /PERMISSAO_NEGADA/);
  ambiente.trocarConta('titular@gmail.com');
  const lista = servidor.definirParametros({ parcelas_padrao: '8', percentual_custas: '0,5' });
  assert.equal(lista.find((p) => p.chave === 'parcelas_padrao').valor, '8');
  assert.throws(() => servidor.definirParametros({ percentual_honorarios: 150 }), /PARAMETRO_FORA_DA_FAIXA/);
  assert.throws(() => servidor.definirParametros({ pasta_acervo_id: 'outra' }), /PARAMETRO_PROTEGIDO/);
  assert.throws(() => servidor.definirParametros({ parcelas_padrao: 2.5 }), /PARAMETRO_INVALIDO/);
  const eventos = ambiente.registros('EventosAuditoria').filter((e) => e.acao === 'definirParametro');
  assert.equal(eventos.length, 1, 'so a mudanca efetiva gera evento');
});

test('A7: gestao de usuarios valida papel e email, audita e protege o ultimo administrador', () => {
  const ambiente = como('titular@gmail.com');
  assert.throws(() => servidor.definirAutorizado({ email: 'x@y.com', papel: 'dono' }), /PAPEL_INVALIDO/);
  assert.throws(() => servidor.definirAutorizado({ email: 'sem-arroba', papel: 'operador' }), /EMAIL_INVALIDO/);
  const lista = servidor.definirAutorizado({ email: 'Novo@Gmail.com', nome: 'Novo', papel: 'operador' });
  assert.ok(lista.some((u) => u.email === 'novo@gmail.com' && u.papel === 'operador'));
  assert.throws(
    () => servidor.definirAutorizado({ email: 'titular@gmail.com', papel: 'operador' }),
    /ULTIMO_ADMINISTRADOR/
  );
  assert.ok(ambiente.registros('EventosAuditoria').some((e) => e.acao === 'incluirUsuario'));
  assert.ok(lista.every((u) => typeof u.incluido_em === 'string'));
});

// ------------------------------------------------------------ ponte

test('getAcordo devolve so tipos que atravessam a ponte (sem Date)', () => {
  const ambiente = como('operador@gmail.com');
  const { id_acordo: id } = acordoSalvo(ambiente);
  const dados = servidor.getAcordo(id);
  const temDate = (v) =>
    v instanceof Date || (v && typeof v === 'object' && Object.values(v).some(temDate));
  assert.equal(temDate(dados), false);
  assert.equal(dados.exercicios.length, 2);
  assert.equal(Number(dados.acordo.versao), 1);
});

// ------------------------------------------------------------ revisao independente (R1-R8)

test('R3: operador edita acordo com excecao ja autorizada sem mudar o percentual', () => {
  const ambiente = como('autorizador@gmail.com');
  const { id_acordo: id } = servidor.salvarAcordo(
    dadosDeAcordo({ percentualHonorarios: 5, justificativa: 'deliberacao' })
  );
  ambiente.trocarConta('operador@gmail.com');
  const editado = servidor.salvarAcordo(
    dadosDeAcordo({ idAcordo: id, versao: 1, percentualHonorarios: 5, whatsapp: '+55 (83) 99999-0000' })
  );
  assert.equal(editado.salvo, true);
  assert.equal(ambiente.registros('Autorizacoes').length, 1, 'nao duplica autorizacao');
  assert.throws(
    () => servidor.salvarAcordo(dadosDeAcordo({ idAcordo: id, versao: 2, percentualHonorarios: 6 })),
    /PERMISSAO_NEGADA/
  );
});

test('R2: honorarios, custas e percentual de custas ficam gravados separados na condicao de taxas', () => {
  const ambiente = como('operador@gmail.com');
  acordoSalvo(ambiente, { valorCdaOriginal: 2000, valorCustasInformado: 51.77 });
  const taxas = ambiente.registros('Condicoes').find((c) => c.tipo === 'taxas');
  assert.equal(Number(taxas.valor_honorarios), 100);
  assert.equal(Number(taxas.valor_custas), 51.77);
  assert.equal(Number(taxas.percentual_custas), 0.5);
  assert.equal(Number(taxas.valor), 151.77);
});

test('R4: autorizacao nao e gravada quando a transicao e invalida', () => {
  const ambiente = como('autorizador@gmail.com');
  const { id_acordo: id } = acordoSalvo(ambiente);
  assert.throws(() => avancar(id, 'apto_peticionar', { justificativa: 'x' }), /TRANSICAO_INVALIDA/);
  assert.equal(ambiente.registros('Autorizacoes').length, 0);
});

test('R5: a trava descarrega a planilha (flush) antes de ser solta', () => {
  const ambiente = como('operador@gmail.com');
  acordoSalvo(ambiente);
  assert.ok(ambiente.trava.solturas > 0);
  assert.ok(ambiente.trava.flushAntesDeSoltar >= ambiente.trava.solturas);
});

test('R6: o trabalho no Drive da geracao roda fora da trava global', () => {
  const ambiente = como('operador@gmail.com');
  const { id_acordo: id } = acordoSalvo(ambiente);
  avancar(id, 'gerarDocumento');
  assert.equal(ambiente.drive.comTravaPresa, 0);
  assert.equal(acordo(ambiente, id).status, 'minuta_gerada');
});

test('R6: geracao concorrente do mesmo acordo e recusada', () => {
  const ambiente = como('operador@gmail.com');
  const { id_acordo: id } = acordoSalvo(ambiente);
  ambiente.props.set(`GERACAO_${id}`, String(Date.now()));
  assert.throws(() => avancar(id, 'gerarDocumento'), /GERACAO_EM_ANDAMENTO/);
  // Marca antiga (execucao morta) nao bloqueia para sempre.
  ambiente.props.set(`GERACAO_${id}`, String(Date.now() - 10 * 60 * 1000));
  avancar(id, 'gerarDocumento');
  assert.equal(ambiente.props.has(`GERACAO_${id}`) ? ambiente.props.get(`GERACAO_${id}`) : '', '');
});

test('R7: falha na nova geracao mantem ativa a versao anterior', () => {
  const ambiente = como('operador@gmail.com');
  const { id_acordo: id } = acordoSalvo(ambiente);
  servidor.gerarDocumento(id);
  const falho = montarAppsScript({ conta: 'operador@gmail.com', falharPdf: true, abas: {
    Acordos: ambiente.registros('Acordos'),
    Condicoes: ambiente.registros('Condicoes'),
    Parcelas: ambiente.registros('Parcelas'),
    Processos: ambiente.registros('Processos'),
    Exercicios: ambiente.registros('Exercicios'),
    Arquivos: ambiente.registros('Arquivos')
  } });
  assert.throws(() => servidor.gerarDocumento(id), /FALHA_SIMULADA_NO_PDF/);
  const arquivos = falho.registros('Arquivos');
  assert.ok(arquivos.filter((a) => Number(a.versao) === 1).every((a) => a.situacao === 'ativa'));
  assert.ok(arquivos.filter((a) => Number(a.versao) === 2).every((a) => a.situacao === 'erro'));
});

test('R8: parametro e gravado na linha certa mesmo com linha em branco na aba', () => {
  const ambiente = como('titular@gmail.com');
  const aba = ambiente.abas.get('Parametros');
  aba.linhas.splice(1, 0, aba.cabecalho.map(() => ''));
  servidor.definirParametros({ retencao_backup_dias: '45' });
  const registros = ambiente.registros('Parametros');
  assert.equal(registros.find((r) => r.chave === 'retencao_backup_dias').valor, '45');
  assert.equal(registros.find((r) => r.chave === 'percentual_custas').valor, '0.5');
  assert.equal(registros.find((r) => r.chave === 'parcelas_padrao').valor, '6');
});

// ------------------------------------------------------------ achados em producao (A13)

test('A13: texto iniciado por + = - @ vai para a planilha como texto literal, nao formula', async () => {
  const { valorParaCelula } = await import('../src/server/Datastore.js');
  assert.equal(valorParaCelula('+55 (83) 90000-0010'), "'+55 (83) 90000-0010");
  assert.equal(valorParaCelula('=IMPORTXML("http://x","//a")'), '\'=IMPORTXML("http://x","//a")');
  assert.equal(valorParaCelula('-1'), "'-1");
  assert.equal(valorParaCelula('@x'), "'@x");
  assert.equal(valorParaCelula('MARIA'), 'MARIA');
  assert.equal(valorParaCelula(-12.5), -12.5, 'numero continua numero');
  const ambiente = como('operador@gmail.com');
  const { id_acordo: id } = acordoSalvo(ambiente, { whatsapp: '+55 (83) 90000-0010' });
  const linha = ambiente.abas.get('Acordos').linhas[0];
  const coluna = ambiente.abas.get('Acordos').cabecalho.indexOf('whatsapp');
  assert.equal(linha[coluna], "'+55 (83) 90000-0010");
  // Atualizacao regrava a linha inteira sem reabrir a formula.
  avancar(id, 'definirStatusParalelo', { statusParalelo: 'quebrado' });
  assert.equal(ambiente.abas.get('Acordos').linhas[0][coluna], "'+55 (83) 90000-0010");
});

test('A13b: reparo recupera o texto guardado como formula, so pelo administrador, com auditoria', () => {
  const ambiente = como('operador@gmail.com');
  const { id_acordo: id } = acordoSalvo(ambiente);
  const aba = ambiente.abas.get('Acordos');
  const coluna = aba.cabecalho.indexOf('whatsapp');
  // Estado de producao antes da A13: valor lido #ERROR!, formula guardada.
  aba.linhas[0][coluna] = '#ERROR!';
  aba.formulas[`2,${coluna + 1}`] = '=+55 (83) 90000-0010';
  assert.throws(() => servidor.repararCelulas(false), /PERMISSAO_NEGADA/);
  ambiente.trocarConta('titular@gmail.com');
  const conferencia = servidor.repararCelulas(false);
  assert.equal(conferencia.aplicado, false);
  assert.deepEqual(
    conferencia.celulas.map((c) => [c.aba, c.id, c.coluna, c.texto_original]),
    [['Acordos', id, 'whatsapp', '+55 (83) 90000-0010']]
  );
  assert.equal(aba.linhas[0][coluna], '#ERROR!', 'conferencia nao grava');
  const reparo = servidor.repararCelulas(true);
  assert.equal(reparo.aplicado, true);
  assert.equal(aba.linhas[0][coluna], "'+55 (83) 90000-0010");
  const evento = ambiente.registros('EventosAuditoria').find((e) => e.acao === 'repararCelulaFormula');
  assert.match(evento.estado_anterior, /#ERROR!/);
  assert.match(evento.estado_posterior, /90000-0010/);
  // Idempotente: nada mais a reparar.
  assert.equal(servidor.repararCelulas(false).celulas.length, 0);
});

test('A13b: erro sem formula de texto nao e tocado', async () => {
  const { textoOriginalDaFormula } = await import('../src/server/adminService.js');
  assert.equal(textoOriginalDaFormula('=+55 (83) 1'), '+55 (83) 1');
  assert.equal(textoOriginalDaFormula('=SUM(A1:A2)'), null);
  assert.equal(textoOriginalDaFormula(''), null);
});

test('A13c: atualizar a linha nao apaga o texto guardado como formula (auto-reparo)', () => {
  const ambiente = como('operador@gmail.com');
  const { id_acordo: id } = acordoSalvo(ambiente);
  const aba = ambiente.abas.get('Acordos');
  const coluna = aba.cabecalho.indexOf('whatsapp');
  aba.linhas[0][coluna] = '#ERROR!';
  aba.formulas[`2,${coluna + 1}`] = '=+55 (83) 90000-0010';
  avancar(id, 'arquivar', { justificativa: 'teste' });
  assert.equal(aba.linhas[0][coluna], "'+55 (83) 90000-0010");
});

test('A13c: erro ja regravado como texto e recuperado da auditoria', () => {
  const ambiente = como('operador@gmail.com');
  const { id_acordo: id } = acordoSalvo(ambiente, { whatsapp: '+55 (83) 91111-2222' });
  const aba = ambiente.abas.get('Acordos');
  const coluna = aba.cabecalho.indexOf('whatsapp');
  aba.linhas[0][coluna] = '#ERROR!';
  ambiente.trocarConta('titular@gmail.com');
  const conferencia = servidor.repararCelulas(false);
  assert.deepEqual(
    conferencia.celulas.map((c) => [c.id, c.texto_original, c.fonte]),
    [[id, '+55 (83) 91111-2222', 'auditoria']]
  );
  servidor.repararCelulas(true);
  assert.equal(aba.linhas[0][coluna], "'+55 (83) 91111-2222");
});
