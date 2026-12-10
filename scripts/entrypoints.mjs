// Fonte unica dos nomes que viram funcao global no Apps Script.
//
// Antes esta lista vivia solta dentro do build e o verificador conferia apenas
// 5 dos 17 nomes: um entrypoint renomeado passava batido. Agora o build e o
// verificador leem daqui, e o verificador rejeita tanto nome faltante quanto
// nome extra (isto e, codigo que virou global sem passar por decisao).

export const ENTRYPOINTS_PRODUCAO = [
  'doGet',
  'getBootstrapData',
  'salvarAcordo',
  'gerarDocumento',
  'executarAcao',
  'listarAutorizados',
  'definirAutorizado',
  'relatorio',
  'registrarErroCliente',
  'registrarCargaOk',
  'inicializarAmbiente',
  'configurarAcordos',
  'getAcordo',
  'marcarProtocolo',
  'backupDiario',
  'instalarGatilhos',
  // 23/09/2026 (rodada P2): relatorio exportavel (criterio 14) e gestao de
  // parametros pelo administrador (criterio 2).
  'exportarRelatorio',
  'listarParametros',
  'definirParametros',
  // 24/09/2026: reparo das celulas gravadas como formula antes da A13.
  'repararCelulas',
  // 1.0.14-1.0.16 (nov/2026, DESK-JUR04; reconstruido em 29/11/2026): CPF do
  // executado buscado no Cadastro da Advocacia pela inscricao.
  'consultarCadastro',
  'statusCadastro',
  'definirCredencialCadastro',
  // 1.0.17 (29/11/2026): acordo e peticao abertos ja preenchidos pela Central de Analise.
  'prefillPedidoCentral',
  'emitirPeticaoCentral',
  // 1.0.20 (10/12/2026): abrir minuta com restauracao/reconstituicao.
  'abrirArquivoAcordo',
  // 1.0.20: gatilho do titular que copia para o Drive dele o que as operadoras geram.
  'backupArquivos'
];

// O bundle de diagnostico nao vai para producao: ele existe para o projeto
// Apps Script de diagnostico, que reproduz os modos de teste antes acionados
// por ?teste=<modo> na URL do app publicado.
export const ENTRYPOINTS_DIAGNOSTICO = [...ENTRYPOINTS_PRODUCAO, 'executarDiagnostico'];

// O doGet do bundle de diagnostico preserva a rota ?teste=<modo>; em producao o
// doGet e o do proprio modulo, sem rota nenhuma.
export const DOGET_DIAGNOSTICO = `function doGet(evento) {
  const modo = evento && evento.parameter ? evento.parameter.teste : '';
  if (modo) {
    const idInformado = evento && evento.parameter ? evento.parameter.id : '';
    let saida;
    try {
      saida = JSON.stringify(GeradorAcordosServer.executarDiagnostico(modo, idInformado), null, 2);
    } catch (erro) {
      saida = String(erro && erro.message ? erro.message : erro);
    }
    return HtmlService.createHtmlOutput(
      '<pre id="resultado-teste">' + saida.replace(/</g, '&lt;') + '</pre>'
    ).setTitle('Teste: ' + modo);
  }
  return GeradorAcordosServer.doGet.apply(null, arguments);
}`;

export function wrappers(lista, diagnostico) {
  return lista
    .map((nome) =>
      nome === 'doGet' && diagnostico
        ? DOGET_DIAGNOSTICO
        : `function ${nome}() { return GeradorAcordosServer.${nome}.apply(null, arguments); }`
    )
    .join('\n');
}
