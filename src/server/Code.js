import {
  consultarCadastroMascarado,
  statusCredencialCadastro,
  definirCredencialCadastro as definirCredencialCadastroInterno
} from './cadastroService.js';
import { VERSAO } from '../lib/versao.js';
import { lerTodos, parametro } from './Datastore.js';
import { exigirPermissao } from './auth.js';
import {
  analiseDeProtocolo,
  pendenciasParaConcluir,
  pendenciasParaProtocolo,
  executarAcao as executarAcaoInterno,
  marcarProtocoloCnj,
  salvarAcordo as salvarAcordoInterno
} from './acordoService.js';
import { exportarRelatorio as exportarRelatorioInterno, montarRelatorio } from './relatorioService.js';
import {
  definirParametrosEditaveis,
  definirUsuario,
  listarParametrosEditaveis,
  listarUsuarios,
  repararCelulasFormula
} from './adminService.js';
import { acordoParaQuadro } from '../lib/quadro.js';
import { montarChecklist } from '../lib/fluxo.js';
import { historicoDoAcordo, registrarEvento } from './auditoria.js';
import { autorizarAmbiente, contaAtiva, garantirGatilhosDoAdministrador } from './ambiente.js';
import { propostaDoRegistro } from '../lib/proposta.js';
import { prefillAcordo, conferirAlteracoes, registrarNaCentral, pedidoDaCentral } from './centralService.js';
import { prefillPeticao, emitirPeticao } from './peticaoService.js';
import { abrirArquivoDoAcordo } from './documentoService.js';


// Unico ponto HTTP do aplicativo. Nao existe rota de diagnostico aqui: os modos
// de teste sairam do caminho de producao em 18/09/2026 e hoje so existem no
// bundle de diagnostico (`npm run build:diagnostico`), publicado em projeto
// Apps Script separado. A autorizacao roda no servidor antes de a interface ser
// devolvida: quem nao esta na lista recebe uma pagina seca, sem codigo do app.
export function doGet(evento) {
  // Fora do catch: consentimento parcial deve abrir a autorizacao do Google,
  // nao ser convertido em uma recusa da lista de usuarios do aplicativo.
  ScriptApp.requireScopes(ScriptApp.AuthMode.FULL, [
    'https://www.googleapis.com/auth/spreadsheets',
    'https://www.googleapis.com/auth/drive',
    'https://www.googleapis.com/auth/documents',
    'https://www.googleapis.com/auth/userinfo.email'
  ]);
  try {
    autorizarAmbiente();
  } catch (erro) {
    return paginaAcessoRestrito(erro);
  }
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle(`Gerador de Acordos OAB/PB ${VERSAO}`)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

// Recusa sem script, sem dado de negocio e sem detalhe sensivel: so o codigo do
// motivo, que e o que o titular precisa para saber o que corrigir.
function paginaAcessoRestrito(erro) {
  const codigo = String(erro && erro.message ? erro.message : erro).slice(0, 200);
  return HtmlService.createHtmlOutput(
    '<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width, initial-scale=1">' +
      '<title>Acesso restrito</title></head>' +
      '<body style="font-family:system-ui,sans-serif;padding:2rem;max-width:40rem">' +
      '<h1>Acesso restrito</h1>' +
      '<p>Esta conta nao esta autorizada a usar o Gerador de Acordos.</p>' +
      '<p>Procure o administrador do sistema para ser incluido na lista.</p>' +
      `<p style="color:#666;font-size:.85rem">Codigo: ${escaparTextoSeguro(codigo)}</p>` +
      '</body></html>'
  ).setTitle('Acesso restrito');
}

function escaparTextoSeguro(texto) {
  return String(texto)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}


// Teto da telemetria gravada no acervo. A mensagem vem do cliente, ou seja, do
// navegador de quem usa: sem teto, uma falha que se repita (ou um texto enorme)
// cresceria sem limite dentro do arquivo unico que a interface consulta. 2000
// caracteres cobrem com folga o relato de uma falha de boot — o caso real de
// 17/09/2026 tinha menos de 300 — e o excedente e descartado, com o
// comprimento original preservado para quem for investigar.
const TETO_TELEMETRIA = 2000;

// Registra no acervo o erro que a interface encontrou. Existe porque falha de
// carregamento nao deixa rastro nenhum: a tela fica vazia e quem desenvolve nao
// tem como ver o console de quem usa. Nao exige autorizacao de proposito — o
// erro pode ser justamente a falta dela — e nunca derruba o app se falhar.
// Exportada de proposito: o wrapper global `registrarErroCliente` chama
// `GeradorAcordosServer.registrarErroCliente` e, sem o export, ele existia mas
// quebrava com TypeError — a interface nao conseguia registrar falha de boot.
export function registrarErroCliente(mensagem) {
  // Telemetria de falha de carregamento: exige conta autenticada (para nao ser
  // escrita anonima no acervo) e nao passa pela lista de autorizados, porque a
  // interface precisa conseguir avisar justamente quando o acesso falha.
  const conta = contaAtiva();
  if (!conta) return { registrado: false, erro: 'ACESSO_RESTRITO' };
  const completo = String(mensagem || '');
  const truncada = completo.length > TETO_TELEMETRIA;
  const texto = completo.slice(0, TETO_TELEMETRIA);
  try {
    const raiz = DriveApp.getFolderById(parametro('pasta_acervo_id'));
    const anteriores = raiz.getFilesByName('ERRO-CLIENTE.json');
    while (anteriores.hasNext()) anteriores.next().setTrashed(true);
    raiz.createFile(
      'ERRO-CLIENTE.json',
      JSON.stringify(
        {
          em: new Date().toISOString(),
          conta,
          mensagem: texto,
          truncada,
          comprimento_original: completo.length,
          teto: TETO_TELEMETRIA
        },
        null,
        2
      ),
      MimeType.PLAIN_TEXT
    );
    // Mensagem curta devolve exatamente o contrato antigo; so o caso truncado
    // acrescenta o aviso, para quem le saber que faltou pedaco.
    return truncada ? { registrado: true, truncado: true } : { registrado: true };
  } catch (erro) {
    return { registrado: false, erro: erro && erro.message ? erro.message : String(erro) };
  }
}

// Registra que a interface carregou e quantos cartoes ela montou. E o que
// permite conferir a tela sem depender de olhar para ela: a evidencia fica no
// acervo, com data e conta.
export function registrarCargaOk(dados) {
  const conta = contaAtiva();
  if (!conta) return { registrado: false, erro: 'ACESSO_RESTRITO' };
  try {
    const raiz = DriveApp.getFolderById(parametro('pasta_acervo_id'));
    const anteriores = raiz.getFilesByName('CARGA-OK.json');
    while (anteriores.hasNext()) anteriores.next().setTrashed(true);
    raiz.createFile(
      'CARGA-OK.json',
      JSON.stringify(
        {
          em: new Date().toISOString(),
          conta,
          acordos_recebidos: Number(dados && dados.acordosRecebidos) || 0,
          colunas_montadas: Number(dados && dados.colunas) || 0,
          cartoes_montados: Number(dados && dados.cartoes) || 0
        },
        null,
        2
      ),
      MimeType.PLAIN_TEXT
    );
    return { registrado: true };
  } catch (erro) {
    return { registrado: false, erro: erro && erro.message ? erro.message : String(erro) };
  }
}

export function getBootstrapData() {
  // Autoconfiguracao do ambiente e autorizacao em uma passada. A autorizacao
  // vem antes de qualquer leitura de dado de negocio: quem nao esta na lista
  // nao recebe payload nenhum.
  const usuario = autorizarAmbiente();
  garantirGatilhosDoAdministrador(usuario);
  return {
    usuario,
    versao: VERSAO,
    parametros: {
      percentualHonorarios: parametro('percentual_honorarios'),
      percentualCustas: parametro('percentual_custas'),
      parcelasPadrao: parametro('parcelas_padrao')
    },
    // Payload plano de proposito: a interface so precisa destes campos, e
    // devolver as linhas cruas da planilha — com datas e colunas que a tela nem
    // usa — era o que impedia o quadro de montar em 17/09/2026. Contrato
    // explicito, so com tipos que atravessam a ponte sem risco.
    acordos: lerTodos('Acordos')
      .filter((a) => String(a.arquivado).toLowerCase() !== 'sim')
      .map(acordoParaQuadro)
  };
}

// Converte Date em texto ISO em qualquer profundidade. A ponte do Apps Script
// recusa Date na resposta (foi o que esvaziou o quadro em 17/09/2026).
function serializavel(valor) {
  return JSON.parse(JSON.stringify(valor === undefined ? null : valor));
}

export function salvarAcordo(dados) {
  const usuario = exigirPermissao('salvarAcordo');
  // 1.0.17: acordo vindo da Central -> o servidor refaz o preenchimento e exige justificativa de cada mudanca.
  const conferencia = conferirAlteracoes(dados, usuario);
  const resposta = salvarAcordoInterno(dados, usuario);
  if (dados && dados.pedidoCentral && resposta && resposta.salvo !== false) {
    const detalhe = `acordo ${resposta.id_acordo} v${resposta.versao}` +
      (conferencia.alteracoes.length ? ` · alterado: ${conferencia.alteracoes.join(', ')} · motivo: ${conferencia.justificativa}` : ' · sem alteração da análise');
    registrarEvento({ conta: usuario.email, acao: 'acordo_da_central', entidade: 'Acordos', idEntidade: resposta.id_acordo,
      depois: { pedido: dados.pedidoCentral, alteracoes: conferencia.alteracoes }, justificativa: conferencia.justificativa || '' });
    registrarNaCentral(usuario.email, dados.pedidoCentral, 'gerador_salvou', detalhe);
  }
  return serializavel(resposta);
}

// 1.0.17: acordo ou peticao preenchidos pela analise da Central (?pedido=P-...).
export function prefillPedidoCentral(id) {
  const usuario = exigirPermissao('salvarAcordo');
  const pedido = pedidoDaCentral(id, usuario);
  if (String(pedido.tipo) === 'peticao') return serializavel(prefillPeticao(id, usuario));
  return serializavel(prefillAcordo(id, usuario));
}

// 1.0.17: emite a peticao conferida (Google Docs, PDF e Word na pasta do caso). Nao protocola.
export function emitirPeticaoCentral(id, texto) {
  const usuario = exigirPermissao('gerarDocumento');
  return serializavel(emitirPeticao(id, texto, usuario));
}

// Gerar passa pelo mesmo fluxo da checklist: a transicao e conferida antes de
// tocar no Drive, e gerar depois da assinatura e recusado.
export function gerarDocumento(idAcordo) {
  const usuario = exigirPermissao('gerarDocumento');
  const resultado = executarAcaoInterno(
    { idAcordo, acao: 'gerarDocumento', parametros: {} },
    usuario.email,
    usuario.papel
  );
  return serializavel(resultado.documento);
}

export function executarAcao(parametros) {
  const usuario = exigirPermissao(parametros && parametros.acao);
  return serializavel(executarAcaoInterno(parametros, usuario.email, usuario.papel));
}

export function relatorio(tipo) {
  exigirPermissao('verRelatorio');
  return serializavel(montarRelatorio(tipo));
}

// Exporta o relatorio em planilha ou PDF para a pasta _RELATORIOS do acervo
// (criterio de aceite 14).
export function exportarRelatorio(tipo, formato) {
  const usuario = exigirPermissao('verRelatorio');
  return serializavel(exportarRelatorioInterno(tipo, formato, usuario.email));
}

// Abre o cartao do acordo: dados, processos, condicoes, parcelas e a lista de
// verificacao do fluxo, que e como o operador movimenta as etapas.
export function getAcordo(idAcordo) {
  exigirPermissao('verRelatorio');
  const acordo = lerTodos('Acordos').find((a) => String(a.id_acordo) === String(idAcordo));
  if (!acordo) throw new Error('ACORDO_NAO_ENCONTRADO');
  const processos = lerTodos('Processos').filter((p) => String(p.id_acordo) === String(idAcordo));
  const exercicios = lerTodos('Exercicios').filter((e) => String(e.id_acordo) === String(idAcordo));
  const condicoes = lerTodos('Condicoes').filter((c) => String(c.id_acordo) === String(idAcordo));
  const ids = new Set(condicoes.map((c) => String(c.id_condicao)));
  const parcelas = lerTodos('Parcelas').filter((p) => ids.has(String(p.id_condicao)));
  const arquivos = lerTodos('Arquivos').filter((a) => String(a.id_acordo) === String(idAcordo));
  return serializavel({
    acordo,
    processos,
    exercicios,
    condicoes,
    parcelas,
    arquivos,
    propostaWhatsapp: acordo.status === 'rascunho'
      ? propostaDoRegistro(acordo, processos, exercicios, condicoes, parcelas) : '',
    checklist: montarChecklist(acordo.status),
    // O cartao precisa saber se ha pendencia de pagamento para oferecer o
    // protocolo antecipado, que e excecao com autorizacao.
    pendencias: pendenciasParaProtocolo(idAcordo),
    analiseProtocolo: analiseDeProtocolo(idAcordo),
    pendenciasConclusao: pendenciasParaConcluir(idAcordo),
    historico: historicoDoAcordo(idAcordo)
  });
}

// 1.0.20: "abrir" do cartao passa por aqui. Arquivo intacto abre direto; na
// lixeira da propria conta, e restaurado; excluido, e reconstituido da Base.
export function abrirArquivoAcordo(idArquivo) {
  const usuario = exigirPermissao('verRelatorio');
  return serializavel(abrirArquivoDoAcordo(idArquivo, usuario.email));
}

// Protocolo marcado por CNJ. Todos os operadores podem marcar; o acordo so
// conclui quando nao resta CNJ nem pagamento exigivel pendente.
export function marcarProtocolo(idAcordo, idProcesso) {
  const usuario = exigirPermissao('registrarProtocolo');
  return serializavel(marcarProtocoloCnj(idAcordo, idProcesso, usuario.email, usuario.papel));
}

export function listarAutorizados() {
  exigirPermissao('gerirUsuarios');
  return listarUsuarios();
}

export function definirAutorizado(usuario) {
  const atual = exigirPermissao('gerirUsuarios');
  return definirUsuario(usuario, atual.email);
}

export function listarParametros() {
  exigirPermissao('gerirParametros');
  return listarParametrosEditaveis();
}

// Manutencao da base (administrador): lista ou repara as celulas que viraram
// formula antes da correcao A13. `aplicar` falso so confere.
export function repararCelulas(aplicar) {
  const atual = exigirPermissao('manutencaoAcervo');
  return serializavel(repararCelulasFormula(atual.email, aplicar === true));
}

// Cadastro da Advocacia (1.0.14-1.0.16): consulta com CPF mascarado e gestao da
// credencial pelo administrador. A senha fica nas propriedades do script.
export function consultarCadastro(oab) {
  exigirPermissao('salvarAcordo');
  return serializavel(consultarCadastroMascarado(oab));
}

export function statusCadastro() {
  exigirPermissao('gerirParametros');
  return statusCredencialCadastro();
}

export function definirCredencialCadastro(usuario, senha) {
  exigirPermissao('gerirParametros');
  return definirCredencialCadastroInterno(usuario, senha);
}

export function definirParametros(mudancas) {
  const atual = exigirPermissao('gerirParametros');
  return definirParametrosEditaveis(mudancas, atual.email);
}

// Entrypoints de bootstrap e configuracao: continuam expostos pelo bundle de
// producao, mas o codigo mora em `ambiente.js`.
export {
  autorizarAmbiente,
  backupDiario,
  backupArquivos,
  configurarAcordos,
  garantirAmbiente,
  inicializarAmbiente,
  instalarGatilhos
} from './ambiente.js';
