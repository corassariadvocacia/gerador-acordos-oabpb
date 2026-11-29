// Etapas do fluxo do acordo, do rascunho ao protocolo em todos os CNJs.
// O avanco e por check-box: marcar a etapa corrente avanca para a proxima.
export const ETAPAS_FLUXO = [
  { id: 'rascunho', titulo: 'Rascunho', acao: 'gerarDocumento', descricao: 'Confira e envie a proposta. Após a aceitação, marque para gerar a minuta.' },
  { id: 'minuta_gerada', titulo: 'Minuta gerada', acao: 'enviarAssinatura', descricao: 'Documento gerado no Drive, pronto para envio.' },
  { id: 'enviada_assinatura', titulo: 'Enviada para assinatura', acao: 'registrarAssinatura', descricao: 'Acordo enviado ao advogado.' },
  { id: 'assinada_recebida', titulo: 'Acordo assinado', acao: 'enviarFinanceiro', descricao: 'Minuta superada: assinatura recebida.' },
  { id: 'enviado_financeiro', titulo: 'Enviado ao financeiro', acao: 'cobrancaEmitida', descricao: 'Marque quando a tesouraria emitir o boleto ou o link.' },
  // Etapa sem check-box: o pagamento se confirma parcela a parcela, no painel do
  // cartao, e o caso avanca sozinho quando nao resta condicao exigivel pendente.
  // Protocolar antes disso e excecao, com autorizacao e justificativa.
  { id: 'aguardando_pagamento', titulo: 'Aguardando pagamento', acao: '', descricao: 'Avanca quando o pagamento das condicoes exigiveis for confirmado.' },
  { id: 'protocolar', titulo: 'Protocolar', acao: '', descricao: 'Registrar o protocolo em cada processo.' },
  { id: 'concluido', titulo: 'Concluido', acao: '', descricao: 'Todos os CNJs protocolados.' }
];

export function indicesDasEtapas() {
  return Object.fromEntries(ETAPAS_FLUXO.map((etapa, indice) => [etapa.id, indice]));
}

export function posicaoDaEtapa(status) {
  const indice = indicesDasEtapas()[etapaVisivel(status)];
  return indice === undefined ? 0 : indice;
}

// Os estados persistidos distinguem protocolo parcial de liberacao para
// protocolo. A interface os agrega sem migrar ou perder o historico.
export function etapaVisivel(status) {
  return ['apto_peticionar', 'protocolado'].includes(status) ? 'protocolar' : status;
}

export function avaliarMovimento(status, destino) {
  const origem = etapaVisivel(status || 'rascunho');
  if (!ETAPAS_FLUXO.some(e => e.id === destino)) return { erro: 'ETAPA_INVALIDA' };
  if (origem === destino) return { semAlteracao: true };
  return { acao: 'moverCard' };
}

export function colunaDoAcordo(acordo) {
  return ETAPAS_FLUXO.some(e => e.id === acordo.etapa_quadro)
    ? acordo.etapa_quadro : etapaVisivel(acordo.status || 'rascunho');
}

export function exigirVersaoEsperada(acordo, parametros = {}) {
  if ((parametros.statusEsperado !== undefined && acordo.status !== parametros.statusEsperado) ||
      (parametros.versaoEsperada !== undefined && Number(acordo.versao || 1) !== Number(parametros.versaoEsperada)) ||
      (parametros.etapaQuadroEsperada !== undefined && colunaDoAcordo(acordo) !== parametros.etapaQuadroEsperada)) {
    throw new Error('VERSAO_DESATUALIZADA: o acordo mudou; abra o cartao novamente');
  }
}

// Lista de verificacao exibida no cartao do acordo.
export function montarChecklist(status) {
  const atual = posicaoDaEtapa(status);
  return ETAPAS_FLUXO.map((etapa, indice) => ({
    ...etapa,
    concluida: indice < atual,
    atual: indice === atual
  }));
}

// Marcar uma etapa so faz sentido para a etapa corrente; etapas anteriores
// ficam marcadas e a seguinte ainda nao. Reabrir etapa anterior e uma correcao,
// permitida a qualquer operador, com justificativa.
export function acaoDaEtapa(status) {
  return ETAPAS_FLUXO[posicaoDaEtapa(status)].acao;
}

// Gerar a minuta e a unica acao do fluxo que produz documento. Fica em funcao
// propria para o servico decidir pela mesma regra que a checklist exibe, em vez
// de repetir o nome da acao.
export function exigeGeracaoDeDocumento(acao) {
  return acao === 'gerarDocumento';
}

export function proximaEtapa(status) {
  const atual = posicaoDaEtapa(status);
  return ETAPAS_FLUXO[Math.min(atual + 1, ETAPAS_FLUXO.length - 1)].id;
}
