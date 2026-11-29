const OPERADOR = [
  'salvarAcordo', 'gerarDocumento', 'executarAcao', 'registrarPagamento',
  'registrarAssinatura', 'enviarFinanceiro', 'arquivar', 'reabrir', 'verRelatorio',
  'cobrancaEmitida', 'definirStatusParalelo', 'moverCard',
  // Movimentacao ordinaria do fluxo (secao 9, regra 1, e secao 10): sem elas
  // o operador parava na minuta gerada com PERMISSAO_NEGADA.
  'enviarAssinatura', 'apto_peticionar', 'registrarProtocolo', 'concluir'
];
const SO_AUTORIZADOR = [
  'protocoloAntecipado', 'alteracaoPercentual', 'naoSeAplica', 'alteracaoPosAssinatura', 'excecaoPagamento'
];
const SO_ADMINISTRADOR = [
  'gerirUsuarios',
  'gerirParametros',
  'executarBackup',
  'inicializarAmbiente',
  // Manutencao do acervo: renomear pastas de caso e compartilhar a base. Muda
  // o acervo inteiro, por isso nao fica com o operador.
  'manutencaoAcervo'
];

export function podeExecutar(papel, acao) {
  if (papel === 'administrador') return true;
  if (papel === 'autorizador') return OPERADOR.includes(acao) || SO_AUTORIZADOR.includes(acao);
  if (papel === 'operador') return OPERADOR.includes(acao);
  return false;
}

export const ACOES_QUE_EXIGEM_JUSTIFICATIVA = [
  'protocoloAntecipado', 'alteracaoPercentual', 'naoSeAplica',
  'alteracaoPosAssinatura', 'excecaoPagamento', 'arquivar'
];

export { OPERADOR, SO_AUTORIZADOR, SO_ADMINISTRADOR };
