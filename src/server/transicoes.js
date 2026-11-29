const GRAFO = {
  rascunho: { gerarDocumento: 'minuta_gerada' },
  minuta_gerada: { enviarAssinatura: 'enviada_assinatura', gerarDocumento: 'minuta_gerada' },
  enviada_assinatura: { registrarAssinatura: 'assinada_recebida' },
  assinada_recebida: {
    enviarFinanceiro: 'enviado_financeiro',
    apto_peticionar: 'apto_peticionar',
    alteracaoPosAssinatura: 'rascunho'
  },
  enviado_financeiro: {
    // "Cobranca emitida" e o ato de marcar a etapa: a tesouraria emitiu o boleto
    // ou o link. `registrarPagamento` continua aceito no mesmo ponto para nao
    // travar caso que ja estava nesse estado quando a regra mudou.
    cobrancaEmitida: 'aguardando_pagamento',
    registrarPagamento: 'aguardando_pagamento',
    apto_peticionar: 'apto_peticionar'
  },
  aguardando_pagamento: {
    registrarPagamento: 'aguardando_pagamento',
    apto_peticionar: 'apto_peticionar'
  },
  apto_peticionar: { registrarProtocolo: 'protocolado', registrarPagamento: 'apto_peticionar' },
  protocolado: { registrarPagamento: 'protocolado', concluir: 'concluido' },
  concluido: { reabrir: 'apto_peticionar' }
};

export function proximoEstado(estadoAtual, evento, contexto = {}) {
  if (evento === 'concluir') {
    return (contexto.processosPendentes || 0) === 0
      ? (estadoAtual === 'protocolado' ? 'concluido' : estadoAtual)
      : estadoAtual;
  }
  const destino = GRAFO[estadoAtual] && GRAFO[estadoAtual][evento];
  if (!destino) throw new Error(`TRANSICAO_INVALIDA: ${estadoAtual} -> ${evento}`);
  return destino;
}

export function exigeAutorizacao(_estadoAtual, evento, contexto = {}) {
  if (evento !== 'apto_peticionar') return false;
  return (contexto.pendencias || []).length > 0;
}

export const ESTADOS_PARALELOS = ['suspenso', 'adjudicacao', 'quebrado', 'arquivado'];

export { GRAFO };
