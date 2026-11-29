// Ponte com a Central de Analise (1.0.17, 29/11/2026): o Gerador abre ja preenchido a partir do
// pedido da Central (?pedido=P-AAAAMMDD-NNN). O link leva so o id; os dados vem do Drive
// (caso.json, opcoes.json e aceite.json da pasta do pedido) e do Cadastro da Advocacia.
// Nada aqui inventa valor: o que falta vira aviso para a operadora completar.
import { anosParaPrefill, montarCamposAcordo, compararComAnalise } from '../lib/prefillCentral.js';
import { registroCadastroPorOab } from './cadastroService.js';

export const REGISTRO_CENTRAL_ID = '1Kz398xWNu96Wkovz3Hm7X7rLwL5AmWafuNJlkfdkzqs';
const PAPEIS_QUE_VEEM_TUDO = ['administrador', 'autorizador'];

function lerPedidos() {
  const aba = SpreadsheetApp.openById(REGISTRO_CENTRAL_ID).getSheetByName('Pedidos');
  if (!aba) throw new Error('CENTRAL_INDISPONIVEL: registro da Central sem a aba Pedidos');
  const valores = aba.getDataRange().getValues();
  const cab = valores[0].map(String);
  return valores.slice(1).map((linha) => Object.fromEntries(cab.map((c, i) => [c, linha[i]])));
}

function jsonDaPasta(pastaId, nome) {
  if (!pastaId) return null;
  const it = DriveApp.getFolderById(String(pastaId)).getFilesByName(nome);
  return it.hasNext() ? JSON.parse(it.next().getBlob().getDataAsString('UTF-8')) : null;
}

export function pedidoDaCentral(id, usuario) {
  const alvo = String(id || '').trim();
  if (!/^P-\d{8}-\d{3}$/.test(alvo)) throw new Error('PEDIDO_INVALIDO: identificador de pedido da Central inválido');
  const pedido = lerPedidos().find((p) => String(p.id) === alvo);
  if (!pedido) throw new Error('PEDIDO_NAO_ENCONTRADO: ' + alvo);
  const ve = PAPEIS_QUE_VEEM_TUDO.includes(usuario.papel);
  if (!ve && String(pedido.solicitante).toLowerCase() !== String(usuario.email).toLowerCase()) {
    throw new Error('PEDIDO_DE_OUTRA_PESSOA: só quem fez o pedido (ou o Procurador) abre este pedido no Gerador');
  }
  if (String(pedido.estado) !== 'PRONTO') throw new Error('PEDIDO_NAO_PRONTO: a análise do pedido ainda não terminou');
  return pedido;
}

// Campos do formulario do acordo, para conferencia. O CPF nao vem para a tela: o servidor o busca no
// Cadastro ao salvar (1.0.16).
export function prefillAcordo(id, usuario) {
  const pedido = pedidoDaCentral(id, usuario);
  if (String(pedido.tipo) !== 'proposta') throw new Error('PEDIDO_SEM_ACORDO: este pedido não é de proposta de acordo');
  const caso = jsonDaPasta(pedido.pasta_id, 'caso.json');
  const aceite = jsonDaPasta(pedido.pasta_id, 'aceite.json');
  if (!caso) throw new Error('PEDIDO_INCOMPLETO: a análise não gravou o caso.json');
  if (!aceite) throw new Error('ACEITE_AUSENTE: registre na Central a opção que o advogado aceitou');
  let cadastro = null;
  const avisos = [];
  try {
    cadastro = registroCadastroPorOab(String(pedido.inscricao));
  } catch (erro) {
    avisos.push('Cadastro da Advocacia indisponível (' + String(erro && erro.message || erro).split(':')[0] + '): confira nome e contatos.');
  }
  const montado = montarCamposAcordo({ pedido: { id: String(pedido.id), inscricao: String(pedido.inscricao) }, caso, aceite, cadastro });
  return { pedido: String(pedido.id), campos: montado.campos, avisos: [...avisos, ...montado.avisos] };
}

// Na gravacao: o servidor refaz o preenchimento e compara. Mudanca sem justificativa nao passa.
export function conferirAlteracoes(dados, usuario) {
  if (!dados || !dados.pedidoCentral) return { alteracoes: [] };
  const base = prefillAcordo(dados.pedidoCentral, usuario);
  const alteracoes = compararComAnalise(base.campos, dados);
  const justificativa = String(dados.justificativaAnalise || '').trim();
  if (alteracoes.length && justificativa.length < 10) {
    throw new Error('JUSTIFICATIVA_OBRIGATORIA: você alterou dados vindos da análise (' + alteracoes.join(', ') +
      '). Explique o motivo no campo de justificativa da análise.');
  }
  return { alteracoes, justificativa, pedido: base.pedido };
}

// Rastro na Central: o pedido mostra que virou acordo, com as alteracoes justificadas.
export function registrarNaCentral(conta, pedido, acao, detalhe) {
  try {
    const aba = SpreadsheetApp.openById(REGISTRO_CENTRAL_ID).getSheetByName('Eventos');
    const texto = String(detalhe || '').slice(0, 500);
    aba.appendRow([new Date(), conta, pedido, acao, /^[=+\-@]/.test(texto) ? "'" + texto : texto]);
  } catch (erro) {
    // O acordo ja foi salvo; falha no rastro da Central nao pode desfazer nada.
  }
}

export { anosParaPrefill };
