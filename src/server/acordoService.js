import {
  apagar,
  atualizar,
  comTrava,
  comGravacaoProtegida,
  inserir,
  lerTodos,
  parametro,
  proximoId
} from './Datastore.js';
import { marcarParcelaComoConfirmada, registrarEvento } from './auditoria.js';
import { calcularCustas, calcularHonorarios } from '../lib/financeiro.js';
import { paraCentavos } from '../lib/dinheiro.js';
import { ACOES_QUE_EXIGEM_JUSTIFICATIVA } from './papeis.js';
import { garantirColuna } from './Setup.js';
import { montarPlanoAcordo } from '../lib/planoPagamento.js';
import { validarAcordo } from '../lib/validacao.js';
import { montarClausulas } from '../lib/clausulas.js';
import { montarCondicoesFinanceiras } from '../lib/condicoes.js';
import { exigeGeracaoDeDocumento, exigirVersaoEsperada, colunaDoAcordo, ETAPAS_FLUXO } from '../lib/fluxo.js';
import { ESTADOS_PARALELOS, exigeAutorizacao, proximoEstado } from './transicoes.js';
import { gerarDocumentoAcordo, exigirGeracaoLivre, marcarArquivosSuperados } from './documentoService.js';
import { dataIso } from '../lib/data.js';
import { montarPropostaWhatsapp } from '../lib/proposta.js';
import { salvarPropostaRascunho } from './rascunhoService.js';
import { completarCpfPeloCadastro } from './cadastroService.js';

function numero(valor) {
  if (typeof valor === 'number') return valor;
  return Number(String(valor || '').replace(/\./g, '').replace(',', '.')) || 0;
}

export function completarCondicoes(dados) {
  const principal = dados.principal || {};
  const primeiro = dataIso(principal.primeiroVencimento || dados.dataEnvio || dados.dataAssinatura);
  const comVencimento = (bloco) => ({
    ...bloco,
    primeiroVencimento: dataIso((bloco && bloco.primeiroVencimento) || primeiro)
  });

  // Caminho corrente: tres condicoes fixas (principal, honorarios e custas),
  // com honorarios e custas calculados por percentual sobre o principal.
  if (!dados.condicoes) {
    const calculado = montarCondicoesFinanceiras({
      valorPrincipal: numero(dados.valorPrincipal),
      // Base das custas: a CDA original quando informada (secao 7.1); sem ela,
      // o principal serve de sugestao e o validador alerta para conferencia.
      valorCdaOriginal: numero(dados.valorCdaOriginal),
      percentualHonorarios: Number(dados.percentualHonorarios || parametro('percentual_honorarios') || 10),
      percentualCustas: Number(dados.percentualCustas || parametro('percentual_custas') || 0.5),
      principal: {
        ...principal,
        primeiroVencimento: primeiro,
        valorEntrada: numero(principal.valorEntrada),
        vencimentoEntrada: principal.vencimentoEntrada ? dataIso(principal.vencimentoEntrada) : undefined
      },
      valorHonorariosInformado: dados.valorHonorariosInformado,
      valorCustasInformado: dados.valorCustasInformado,
      taxas: comVencimento(dados.taxas)
    });
    return calculado.condicoes;
  }

  // Caminho legado: condicoes informadas uma a uma.
  const principalTotal = numero(dados.valorPrincipal);
  const percentualHonorarios = Number(
    dados.percentualHonorarios || parametro('percentual_honorarios') || 10
  );
  const percentualCustas = Number(dados.percentualCustas || parametro('percentual_custas') || 0.5);
  const honorarios =
    dados.honorariosInformados !== undefined
      ? numero(dados.honorariosInformados)
      : calcularHonorarios(principalTotal, percentualHonorarios);
  const custas =
    dados.custasInformadas !== undefined
      ? numero(dados.custasInformadas)
      : calcularCustas(numero(dados.valorCdaOriginal), percentualCustas);

  const informadas = (dados.condicoes || []).map((condicao) => ({
    ...condicao,
    valor: numero(condicao.valor),
    parcelas: Number(condicao.parcelas) || 1,
    primeiroVencimento: dataIso(condicao.primeiroVencimento)
  }));

  const extras = [];
  const dataBase = dataIso(dados.dataEnvio || dados.dataAssinatura);
  if (!informadas.some((c) => c.tipo === 'honorarios')) {
    extras.push({
      tipo: 'honorarios',
      meio: dados.meioHonorarios || 'boleto',
      valor: honorarios,
      parcelas: 1,
      primeiroVencimento: dataIso(dados.vencimentoHonorarios || dataBase),
      baseCalculo: 'percentual_principal',
      percentualAplicado: percentualHonorarios
    });
  }
  if (!informadas.some((c) => c.tipo === 'custas')) {
    extras.push({
      tipo: 'custas',
      meio: dados.meioCustas || 'boleto',
      valor: custas,
      parcelas: 1,
      primeiroVencimento: dataIso(dados.vencimentoCustas || dataBase),
      baseCalculo: 'percentual_cda',
      percentualAplicado: percentualCustas
    });
  }
  return [...informadas, ...extras];
}

export function calcularAcordo(dados) {
  const condicoes = completarCondicoes(dados);
  const plano = montarPlanoAcordo(condicoes);
  const validacao = validarAcordo({
    valorPrincipal: numero(dados.valorPrincipal),
    valorCdaOriginal: numero(dados.valorCdaOriginal),
    dataAssinatura: dataIso(dados.dataAssinatura),
    processos: dados.processos || [],
    exercicios: dados.exercicios || [],
    condicoes
  });
  const clausulas = montarClausulas({
    ...dados,
    valorPrincipal: numero(dados.valorPrincipal),
    condicoes
  });
  return { condicoes, plano, validacao, clausulas };
}

// Etapas em que o operador ainda edita os dados: o acordo nao foi assinado.
// Depois delas, alterar valor, parcela, meio ou vencimento e ato do
// autorizador, com justificativa (especificacao, secoes 8 e 10).
const ETAPAS_PRE_ASSINATURA = ['rascunho', 'minuta_gerada', 'enviada_assinatura'];
const PAPEIS_AUTORIZADORES = ['autorizador', 'administrador'];

function normalizarUsuario(usuario) {
  // Compatibilidade: o harness de diagnostico ainda passa so o email.
  if (typeof usuario === 'string') return { email: usuario, papel: '' };
  return { email: usuario && usuario.email, papel: String((usuario && usuario.papel) || '') };
}

function exigirAutorizador(usuario, justificativa, motivo) {
  if (!PAPEIS_AUTORIZADORES.includes(usuario.papel)) {
    throw new Error(`PERMISSAO_NEGADA: ${motivo} exige autorizador`);
  }
  if (!String(justificativa || '').trim()) {
    throw new Error(`JUSTIFICATIVA_OBRIGATORIA: ${motivo}`);
  }
}

// Honorarios do acordo, qualquer que seja o caminho de montagem das condicoes.
function honorariosEfetivos(condicoes) {
  const taxas = condicoes.find((c) => c.tipo === 'taxas');
  if (taxas && taxas.detalhe) return Number(taxas.detalhe.honorarios) || 0;
  const honorarios = condicoes.find((c) => c.tipo === 'honorarios');
  return honorarios ? Number(honorarios.valor) || 0 : null;
}

// Excecoes que so o autorizador libera no cadastro (criterio de aceite 9 e
// validacao de "nao se aplica" da secao 7.6). A comparacao do valor tolera um
// centavo, porque a tela sugere o valor com Math.round e o servidor com
// arredondamento comercial na escala do centavo.
// `anterior` (edicao): o que ja estava gravado e autorizado. Repetir o mesmo
// percentual e o mesmo valor nao e excecao nova — o operador corrige outro
// dado sem precisar do autorizador, e a autorizacao nao se duplica.
export function excecoesDoCadastro(dados, condicoes, anterior = null) {
  const excecoes = [];
  const parametroHonorarios = Number(parametro('percentual_honorarios') || 10);
  const informado =
    dados.percentualHonorarios === undefined || dados.percentualHonorarios === ''
      ? parametroHonorarios
      : Number(dados.percentualHonorarios);
  const esperado = calcularHonorarios(numero(dados.valorPrincipal), parametroHonorarios);
  const efetivo = honorariosEfetivos(condicoes);
  const percentualMudou = Math.abs(informado - parametroHonorarios) > 1e-9;
  const valorMudou =
    efetivo !== null && Math.abs(paraCentavos(efetivo) - paraCentavos(esperado)) > 1;
  const dispensado = Boolean(dados.taxas && dados.taxas.naoSeAplica === true);
  const jaAutorizado =
    anterior &&
    !anterior.dispensado &&
    Math.abs(informado - anterior.percentual) <= 1e-9 &&
    (anterior.honorarios === null ||
      efetivo === null ||
      Math.abs(paraCentavos(efetivo) - paraCentavos(anterior.honorarios)) <= 1);
  if (!dispensado && !jaAutorizado && (percentualMudou || valorMudou)) {
    excecoes.push({
      tipo: 'alteracao_percentual',
      descricao: `honorarios de ${informado}% (R$ ${Number(efetivo).toFixed(2)}) contra parametro de ${parametroHonorarios}% (R$ ${esperado.toFixed(2)})`
    });
  }
  if (dispensado && !(anterior && anterior.dispensado)) {
    excecoes.push({ tipo: 'nao_se_aplica', descricao: 'honorarios e custas marcados como nao se aplica' });
  }
  return excecoes;
}

export function salvarAcordo(dados, usuarioInformado) {
  const usuario = normalizarUsuario(usuarioInformado);
  const calculado = calcularAcordo(dados);
  // Validacao bloqueante barra a gravacao (secao 7.6 e secao 11: falha de
  // calculo aborta por inteiro, sem gravacao parcial). Antes o registro era
  // salvo mesmo reprovado, e corrigir-e-salvar criava um segundo acordo.
  if (calculado.validacao.erros.length) {
    return { salvo: false, id_acordo: dados.idAcordo || null, versao: null, calculado };
  }
  // 1.0.14-1.0.16: CPF em branco e inscricao informada -> busca no Cadastro.
  dados = completarCpfPeloCadastro(dados);
  const excecoes = excecoesDoCadastro(dados, calculado.condicoes, taxasGravadas(dados.idAcordo));
  if (excecoes.length) {
    exigirAutorizador(usuario, dados.justificativa, excecoes.map((e) => e.tipo).join(', '));
  }
  // O calculo fica fora da trava (nao toca a base). A conferencia da versao, a
  // atribuicao do id e as gravacoes formam um ato unico.
  const resposta = comTrava(() => gravarAcordo(dados, usuario, calculado, excecoes));
  resposta.propostaWhatsapp = montarPropostaWhatsapp(dados, calculado.plano);
  // A base ja foi salva: falha no Drive nao deve provocar novo cadastro por repeticao.
  try {
    resposta.arquivoProposta = salvarPropostaRascunho(resposta.id_acordo, resposta.versao,
      dados.nomeExecutado, resposta.propostaWhatsapp);
  } catch (erro) {
    resposta.avisoRascunho = 'Rascunho salvo na base, mas a proposta não foi arquivada na pasta _RASCUNHOS. O texto continua disponível no cartão.';
  }
  return resposta;
}

// Honorarios e percentual ja gravados na condicao de taxas do acordo editado.
function taxasGravadas(idAcordo) {
  if (!idAcordo) return null;
  const condicoes = lerTodos('Condicoes').filter((c) => String(c.id_acordo) === String(idAcordo));
  if (!condicoes.length) return null;
  const taxas = condicoes.find((c) => c.tipo === 'taxas');
  if (!taxas) return { dispensado: true };
  return {
    dispensado: false,
    percentual: Number(taxas.percentual_aplicado),
    honorarios: taxas.valor_honorarios === '' || taxas.valor_honorarios === undefined
      ? null
      : Number(taxas.valor_honorarios)
  };
}

function filhosDoAcordo(idAcordo) {
  const processos = lerTodos('Processos').filter((p) => String(p.id_acordo) === String(idAcordo));
  const exercicios = lerTodos('Exercicios').filter((e) => String(e.id_acordo) === String(idAcordo));
  const condicoes = lerTodos('Condicoes').filter((c) => String(c.id_acordo) === String(idAcordo));
  const ids = new Set(condicoes.map((c) => String(c.id_condicao)));
  const parcelas = lerTodos('Parcelas').filter((p) => ids.has(String(p.id_condicao)));
  return { processos, exercicios, condicoes, parcelas };
}

// Regras da edicao (secoes 8, 10 e 11 da especificacao):
//  - a gravacao confere a versao lida pelo operador; a segunda gravacao
//    concorrente e recusada e pede recarregamento;
//  - depois da assinatura, so o autorizador altera, com justificativa;
//  - parcela ja confirmada impede a regravacao do plano: o comprovante nao pode
//    sumir da base por causa de uma edicao.
function conferirEdicao(existente, dados, usuario, filhos) {
  exigirGeracaoLivre(existente.id_acordo);
  if (String(existente.arquivado).toLowerCase() === 'sim') throw new Error('ACORDO_ARQUIVADO');
  if (Number(dados.versao) !== Number(existente.versao || 1)) {
    throw new Error('VERSAO_DESATUALIZADA: o acordo mudou desde a leitura; recarregue antes de salvar');
  }
  const posAssinatura = !ETAPAS_PRE_ASSINATURA.includes(String(existente.status || 'rascunho'));
  if (posAssinatura) exigirAutorizador(usuario, dados.justificativa, 'alteracao_pos_assinatura');
  if (filhos.parcelas.some((p) => String(p.situacao).toLowerCase() === 'confirmada')) {
    throw new Error('PAGAMENTO_CONFIRMADO_IMPEDE_EDICAO');
  }
  return { posAssinatura };
}

function cnjNormalizado(cnj) {
  return String(cnj || '').replace(/\D/g, '');
}

function gravarAcordo(dados, usuario, calculado, excecoes) {
  let existente = null;
  let filhosAnteriores = null;
  let posAssinatura = false;
  if (dados.idAcordo) {
    // Id informado tem de existir: o cliente nao escolhe identificador novo.
    existente = lerTodos('Acordos').find((a) => String(a.id_acordo) === String(dados.idAcordo));
    if (!existente) throw new Error('ACORDO_NAO_ENCONTRADO');
    filhosAnteriores = filhosDoAcordo(existente.id_acordo);
    ({ posAssinatura } = conferirEdicao(existente, dados, usuario, filhosAnteriores));
  }
  const idAcordo = existente ? existente.id_acordo : proximoId('Acordos');
  const versao = existente ? Number(existente.versao || 1) + 1 : 1;

  return comGravacaoProtegida(
    ['Acordos', 'Processos', 'Exercicios', 'Condicoes', 'Parcelas', 'Arquivos', 'Autorizacoes', 'EventosAuditoria'],
    () => gravarRegistrosAcordo(dados, usuario, calculado, excecoes, {
      existente, filhosAnteriores, posAssinatura, idAcordo, versao
    }),
    existente ? `antes-edicao-${idAcordo}-v${existente.versao}-${Date.now()}` : ''
  );
}

function gravarRegistrosAcordo(dados, usuario, calculado, excecoes, contexto) {
  const { existente, filhosAnteriores, posAssinatura, idAcordo, versao } = contexto;
  const conta = usuario.email;

  const registro = {
    id_acordo: idAcordo,
    nome_executado: dados.nomeExecutado,
    cpf: dados.cpf || '',
    oab: dados.oab || '',
    whatsapp: dados.whatsapp || '',
    endereco_executado: String(dados.enderecoExecutado || '').trim(),
    email_executado: String(dados.emailExecutado || '').trim(),
    vara: dados.vara || '10',
    subsecao: dados.subsecao || 'CG',
    cidade_assinatura: dados.cidadeAssinatura || 'Joao Pessoa',
    data_assinatura: dataIso(dados.dataAssinatura),
    // A data de assinatura e registrada pelo gestor de fluxo, quando a minuta
    // superada retorna. No cadastro guarda-se a data de envio, que e a data do
    // documento e da pasta do acervo.
    data_envio: dataIso(dados.dataEnvio || dados.dataAssinatura),
    valor_principal: numero(dados.valorPrincipal),
    valor_cda_original: numero(dados.valorCdaOriginal),
    desfecho: dados.desfecho,
    // Editar invalida a minuta gerada: o caso volta ao rascunho e a proxima
    // geracao produz nova versao (e, depois da assinatura, nova assinatura).
    status: 'rascunho',
    status_paralelo: existente ? existente.status_paralelo : '',
    versao,
    responsavel: conta,
    arquivado: 'nao',
    motivo_arquivamento: '',
    criado_em: existente ? existente.criado_em : new Date(),
    atualizado_em: new Date()
  };
  if (existente) atualizar('Acordos', 'id_acordo', idAcordo, registro);
  else inserir('Acordos', registro);

  // Edicao substitui os filhos em vez de acrescentar: antes, cada edicao
  // duplicava processos, condicoes e parcelas.
  const protocoloAnterior = new Map();
  if (filhosAnteriores) {
    for (const p of filhosAnteriores.processos) {
      if (String(p.protocolado).toLowerCase() === 'sim') protocoloAnterior.set(cnjNormalizado(p.cnj), p);
    }
    apagar('Parcelas', 'id_condicao', filhosAnteriores.condicoes.map((c) => c.id_condicao));
    apagar('Condicoes', 'id_acordo', [idAcordo]);
    apagar('Exercicios', 'id_acordo', [idAcordo]);
    apagar('Processos', 'id_acordo', [idAcordo]);
    marcarArquivosSuperados(idAcordo);
  }

  for (const processo of dados.processos || []) {
    // CNJ ja protocolado continua protocolado depois da edicao.
    const anterior = protocoloAnterior.get(cnjNormalizado(processo));
    inserir('Processos', {
      id_processo: proximoId('Processos'),
      id_acordo: idAcordo,
      cnj: processo,
      protocolado: anterior ? 'sim' : 'nao',
      data_protocolo: anterior ? anterior.data_protocolo : '',
      referencia_peticao: anterior ? anterior.referencia_peticao : '',
      observacao: anterior ? anterior.observacao : ''
    });
  }
  for (const exercicio of dados.exercicios || []) {
    inserir('Exercicios', {
      id_exercicio: proximoId('Exercicios'),
      id_acordo: idAcordo,
      bloco: exercicio.bloco || 1,
      rotulo_bloco: exercicio.rotulo || '',
      ano: exercicio.ano,
      incluido: 'sim'
    });
  }
  for (const item of calculado.plano.condicoes) {
    const idCondicao = proximoId('Condicoes');
    inserir('Condicoes', {
      id_condicao: idCondicao,
      id_acordo: idAcordo,
      tipo: item.condicao.tipo,
      bloco: item.condicao.bloco || '',
      meio: item.condicao.meio,
      valor: item.condicao.valor,
      parcelas: item.condicao.parcelas,
      primeiro_vencimento: item.condicao.primeiroVencimento,
      tem_entrada: item.condicao.temEntrada ? 'sim' : 'nao',
      valor_entrada: item.condicao.valorEntrada || '',
      vencimento_entrada: item.condicao.vencimentoEntrada || '',
      percentual_aplicado: item.condicao.percentualAplicado || '',
      base_calculo: item.condicao.baseCalculo || (item.condicao.tipo === 'principal' ? 'informado' : ''),
      exigivel_para_protocolo:
        // Retrato do momento da gravacao, usando a data do documento (envio)
        // como referencia. A apuracao que vale para protocolar e dinamica e
        // vive em pendenciasParaProtocolo.
        item.condicao.primeiroVencimento <= dataIso(dados.dataEnvio || dados.dataAssinatura)
          ? 'sim'
          : 'nao',
      ordem: item.condicao.bloco || '',
      valor_honorarios: item.condicao.detalhe ? item.condicao.detalhe.honorarios : '',
      valor_custas: item.condicao.detalhe ? item.condicao.detalhe.custas : '',
      percentual_custas: item.condicao.detalhe ? item.condicao.detalhe.percentualCustas : ''
    });
    for (const parcela of item.parcelas) {
      inserir('Parcelas', {
        id_parcela: proximoId('Parcelas'),
        id_condicao: idCondicao,
        numero: parcela.numero,
        tipo_parcela: parcela.tipoParcela,
        valor: parcela.valor,
        vencimento: parcela.vencimento,
        situacao: 'prevista',
        data_confirmacao: '',
        comprovante_ref: '',
        operador: ''
      });
    }
  }

  const autorizacoes = [...excecoes];
  if (posAssinatura) {
    autorizacoes.push({
      tipo: 'alteracao_pos_assinatura',
      descricao: `alteracao do acordo na etapa ${existente.status}: exige nova geracao e nova assinatura`
    });
  }
  for (const excecao of autorizacoes) {
    inserir('Autorizacoes', {
      id_autorizacao: proximoId('Autorizacoes'),
      id_acordo: idAcordo,
      tipo: excecao.tipo,
      autorizador: conta,
      justificativa: String(dados.justificativa || ''),
      pendencias: excecao.descricao,
      novos_vencimentos: '',
      criado_em: new Date()
    });
  }

  registrarEvento({
    conta,
    acao: existente ? 'editarAcordo' : 'criarAcordo',
    entidade: 'Acordos',
    idEntidade: idAcordo,
    // O historico anterior fica preservado no proprio evento: o registro e os
    // filhos como estavam antes da edicao.
    antes: existente ? { acordo: existente, ...filhosAnteriores } : null,
    depois: registro,
    justificativa: dados.justificativa || ''
  });
  return { salvo: true, id_acordo: idAcordo, versao, status: registro.status, calculado };
}

// Apura o que separa o caso do protocolo, na data de hoje. A regra e dinamica
// de proposito: marcar a exigibilidade na gravacao, como antes, fazia a
// conferencia nascer vazia, porque o formulario nao preenche data de assinatura
// e a comparacao contra campo vazio nunca marcava nada.
//
// Devolve tres listas, porque as duas excecoes da especificacao sao diferentes:
//   - `vencidas`: primeira parcela de condicao ja vencida e nao confirmada.
//     Bloqueia a regra ordinaria; liberar exige autorizacao de excecao de
//     pagamento (regra 4);
//   - `futuras`: primeira parcela ainda por vencer. Nao bloqueia por si, mas
//     enquanto existir o protocolo e antecipado e exige autorizacao (regra 5);
//   - `pendencias`: as duas juntas, que e o que o cartao mostra.
export function analiseDeProtocolo(idAcordo) {
  const hoje = Utilities.formatDate(new Date(), 'America/Fortaleza', 'yyyy-MM-dd');
  const condicoes = lerTodos('Condicoes').filter((c) => String(c.id_acordo) === String(idAcordo));
  const parcelas = lerTodos('Parcelas');
  const vencidas = [];
  const futuras = [];
  for (const condicao of condicoes) {
    const primeira = parcelas
      .filter((p) => String(p.id_condicao) === String(condicao.id_condicao))
      .sort((a, b) => Number(a.numero) - Number(b.numero))[0];
    if (!primeira) continue;
    if (String(primeira.situacao).toLowerCase() === 'confirmada') continue;
    const vencimento = dataIso(primeira.vencimento);
    const rotulo = `${condicao.tipo}:${vencimento}`;
    if (vencimento > hoje) futuras.push(rotulo);
    else vencidas.push(rotulo);
  }
  return { vencidas, futuras, pendencias: [...vencidas, ...futuras] };
}

export function pendenciasParaProtocolo(idAcordo) {
  return analiseDeProtocolo(idAcordo).pendencias;
}

// Situacao do caso para concluir (secao 9, regras 6 e 7): todos os CNJs
// protocolados e nenhuma condicao exigivel pendente de pagamento.
export function pendenciasParaConcluir(idAcordo) {
  const processos = lerTodos('Processos').filter((p) => String(p.id_acordo) === String(idAcordo));
  const cnjsPendentes = processos
    .filter((p) => String(p.protocolado).toLowerCase() !== 'sim')
    .map((p) => String(p.cnj));
  const pagamentos = pendenciasParaProtocolo(idAcordo);
  return { cnjsPendentes, pagamentos, total: cnjsPendentes.length + pagamentos.length };
}

function concluirSePuder(idAcordo, conta, motivo) {
  const acordo = lerTodos('Acordos').find((a) => String(a.id_acordo) === String(idAcordo));
  if (!acordo || acordo.status !== 'protocolado') return acordo ? acordo.status : '';
  if (pendenciasParaConcluir(idAcordo).total) return acordo.status;
  const status = proximoEstado('protocolado', 'concluir', { processosPendentes: 0 });
  atualizar('Acordos', 'id_acordo', idAcordo, { status, atualizado_em: new Date() });
  registrarEvento({
    conta,
    acao: 'concluir',
    entidade: 'Acordos',
    idEntidade: idAcordo,
    antes: { status: 'protocolado' },
    depois: { status },
    justificativa: motivo
  });
  return status;
}

// Confirma uma parcela com o comprovante e reavalia o caso. O pagamento nao
// pode ser beco sem saida: quando nao resta condicao exigivel pendente, o caso
// passa a apto a peticionar (regra 4) ou, se ja protocolado em todos os CNJs,
// conclui (regra 7).
function registrarPagamentoDaParcela(idAcordo, parametros, conta) {
  const idParcela = parametros.idParcela;
  if (!idParcela) throw new Error('PARCELA_OBRIGATORIA');
  const comprovante = String(parametros.comprovanteRef || '').trim();
  if (!comprovante) throw new Error('COMPROVANTE_OBRIGATORIO');

  const parcela = lerTodos('Parcelas').find((p) => String(p.id_parcela) === String(idParcela));
  if (!parcela) throw new Error('PARCELA_NAO_ENCONTRADA');
  if (String(parcela.situacao).toLowerCase() === 'confirmada') throw new Error('PARCELA_JA_CONFIRMADA');
  const condicao = lerTodos('Condicoes').find(
    (c) => String(c.id_condicao) === String(parcela.id_condicao)
  );
  if (!condicao || String(condicao.id_acordo) !== String(idAcordo)) {
    throw new Error('PARCELA_DE_OUTRO_ACORDO');
  }

  marcarParcelaComoConfirmada(idParcela, { conta, comprovanteRef: comprovante });
  registrarEvento({
    conta,
    acao: 'registrarPagamento',
    entidade: 'Acordos',
    idEntidade: idAcordo,
    depois: { id_parcela: idParcela, valor: parcela.valor, vencimento: parcela.vencimento },
    justificativa: comprovante
  });

  const acordo = lerTodos('Acordos').find((a) => String(a.id_acordo) === String(idAcordo));
  const pendencias = pendenciasParaProtocolo(idAcordo);

  if (acordo.status === 'protocolado') {
    const status = concluirSePuder(idAcordo, conta, 'pagamento pendente apos o protocolo confirmado');
    if (status === 'protocolado') atualizar('Acordos', 'id_acordo', idAcordo, { atualizado_em: new Date() });
    return { id_acordo: idAcordo, status, pendencias, id_parcela: idParcela };
  }

  const podeAvancar =
    !pendencias.length &&
    ['enviado_financeiro', 'aguardando_pagamento'].includes(acordo.status);

  if (!podeAvancar) {
    atualizar('Acordos', 'id_acordo', idAcordo, { atualizado_em: new Date() });
    return { id_acordo: idAcordo, status: acordo.status, pendencias, id_parcela: idParcela };
  }

  const status = proximoEstado(acordo.status, 'apto_peticionar', { pendencias: [] });
  atualizar('Acordos', 'id_acordo', idAcordo, { status, atualizado_em: new Date() });
  registrarEvento({
    conta,
    acao: 'apto_peticionar',
    entidade: 'Acordos',
    idEntidade: idAcordo,
    antes: { status: acordo.status },
    depois: { status },
    justificativa: 'pagamento das condicoes exigiveis confirmado'
  });
  return { id_acordo: idAcordo, status, pendencias, id_parcela: idParcela };
}

function arquivarAcordo(acordo, parametros, conta) {
  const justificativa = String(parametros.justificativa || '').trim();
  if (!justificativa) throw new Error('JUSTIFICATIVA_OBRIGATORIA');
  atualizar('Acordos', 'id_acordo', acordo.id_acordo, {
    arquivado: 'sim',
    motivo_arquivamento: justificativa,
    atualizado_em: new Date()
  });
  registrarEvento({
    conta,
    acao: 'arquivar',
    entidade: 'Acordos',
    idEntidade: acordo.id_acordo,
    justificativa
  });
  return { id_acordo: acordo.id_acordo, arquivado: 'sim' };
}

function reabrirAcordo(acordo, conta) {
  atualizar('Acordos', 'id_acordo', acordo.id_acordo, {
    arquivado: 'nao',
    motivo_arquivamento: '',
    atualizado_em: new Date()
  });
  registrarEvento({
    conta,
    acao: 'reabrir',
    entidade: 'Acordos',
    idEntidade: acordo.id_acordo,
    justificativa: ''
  });
  return { id_acordo: acordo.id_acordo, arquivado: 'nao' };
}

function somarDias(iso, dias) {
  const data = new Date(`${iso}T12:00:00Z`);
  data.setUTCDate(data.getUTCDate() + dias);
  return data.toISOString().slice(0, 10);
}

// Status paralelo nao interrompe o fluxo (secao 9): ele convive com a etapa
// atual e fica visivel no cartao. "Suspenso" exige motivo e prazo; sem prazo
// informado vale o parametro prazo_suspensao_padrao_dias.
function definirStatusParalelo(acordo, parametros, conta) {
  const statusParalelo = String(parametros.statusParalelo || '').trim();
  if (statusParalelo && !ESTADOS_PARALELOS.includes(statusParalelo)) {
    throw new Error('STATUS_PARALELO_INVALIDO');
  }
  const justificativa = String(parametros.justificativa || '').trim();
  let prazo = '';
  if (statusParalelo === 'suspenso') {
    if (!justificativa) throw new Error('JUSTIFICATIVA_OBRIGATORIA: motivo da suspensao');
    const hoje = Utilities.formatDate(new Date(), 'America/Fortaleza', 'yyyy-MM-dd');
    if (parametros.prazo) {
      prazo = dataIso(parametros.prazo);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(prazo) || prazo < hoje) throw new Error('PRAZO_INVALIDO');
    } else {
      const dias = Number(parametro('prazo_suspensao_padrao_dias')) || 60;
      prazo = somarDias(hoje, dias);
    }
  }
  garantirColuna('Acordos', 'prazo_status_paralelo');
  atualizar('Acordos', 'id_acordo', acordo.id_acordo, {
    status_paralelo: statusParalelo,
    prazo_status_paralelo: prazo,
    atualizado_em: new Date()
  });
  registrarEvento({
    conta,
    acao: 'definirStatusParalelo',
    entidade: 'Acordos',
    idEntidade: acordo.id_acordo,
    antes: { status_paralelo: acordo.status_paralelo, prazo: acordo.prazo_status_paralelo || '' },
    depois: { status_paralelo: statusParalelo, prazo },
    justificativa
  });
  return { id_acordo: acordo.id_acordo, status_paralelo: statusParalelo, prazo_status_paralelo: prazo };
}

// Protocolo marcado por CNJ (regra 6). Qualquer operador marca; o processo
// precisa ser do proprio acordo e o caso precisa estar apto a peticionar (ou
// ja protocolado em outro CNJ). A conclusao depende tambem do pagamento
// exigivel (regra 7), e nao so dos CNJs.
export function marcarProtocoloCnj(idAcordo, idProcesso, conta, papel) {
  return comTrava(() => {
    exigirGeracaoLivre(idAcordo);
    const acordo = lerTodos('Acordos').find((a) => String(a.id_acordo) === String(idAcordo));
    if (!acordo) throw new Error('ACORDO_NAO_ENCONTRADO');
    const processo = lerTodos('Processos').find((p) => String(p.id_processo) === String(idProcesso));
    if (!processo) throw new Error('PROCESSO_NAO_ENCONTRADO');
    if (String(processo.id_acordo) !== String(idAcordo)) throw new Error('PROCESSO_DE_OUTRO_ACORDO');
    if (!['apto_peticionar', 'protocolado'].includes(acordo.status)) {
      throw new Error(`PROTOCOLO_FORA_DA_ETAPA: ${acordo.status}`);
    }
    if (String(processo.protocolado).toLowerCase() !== 'sim') {
      const hoje = Utilities.formatDate(new Date(), 'America/Fortaleza', 'yyyy-MM-dd');
      atualizar('Processos', 'id_processo', idProcesso, { protocolado: 'sim', data_protocolo: hoje });
      registrarEvento({
        conta,
        acao: 'registrarProtocoloCnj',
        entidade: 'Acordos',
        idEntidade: idAcordo,
        depois: { id_processo: idProcesso, cnj: processo.cnj, data_protocolo: hoje },
        justificativa: ''
      });
    }
    if (acordo.status === 'apto_peticionar') {
      executarAcaoSemTrava(
        { idAcordo, acao: 'registrarProtocolo', parametros: {} },
        conta,
        papel
      );
    }
    const status = concluirSePuder(idAcordo, conta, 'todos os CNJs protocolados e pagamento exigivel confirmado');
    const pendentes = pendenciasParaConcluir(idAcordo);
    return {
      pendentes: pendentes.cnjsPendentes.length,
      pagamentosPendentes: pendentes.pagamentos,
      status
    };
  });
}

export function executarAcao(pedido, conta, papel) {
  // Gerar documento nao segura a trava global: a geracao reserva a versao e
  // registra o resultado sob trava, e faz o trabalho no Drive fora dela.
  if (pedido && exigeGeracaoDeDocumento(pedido.acao)) {
    const documento = gerarDocumentoAcordo(pedido.idAcordo, conta, pedido.parametros);
    const acordo = lerTodos('Acordos').find((a) => String(a.id_acordo) === String(pedido.idAcordo));
    return { ...acordo, documento };
  }
  return comTrava(() => executarAcaoSemTrava(pedido, conta, papel));
}

function executarAcaoSemTrava({ idAcordo, acao, parametros = {} }, conta, papel) {
  exigirGeracaoLivre(idAcordo);
  const acordo = lerTodos('Acordos').find((a) => String(a.id_acordo) === String(idAcordo));
  if (!acordo) throw new Error('ACORDO_NAO_ENCONTRADO');
  exigirVersaoEsperada(acordo, parametros);

  if (acao === 'moverCard') {
    if (String(acordo.arquivado).toLowerCase() === 'sim') throw new Error('ACORDO_ARQUIVADO');
    if (!ETAPAS_FLUXO.some(e => e.id === parametros.destino)) throw new Error('ETAPA_INVALIDA');
    const origem = colunaDoAcordo(acordo);
    if (origem === parametros.destino) return acordo;
    garantirColuna('Acordos', 'etapa_quadro');
    return comGravacaoProtegida(['Acordos', 'EventosAuditoria'], () => {
      const atualizado = atualizar('Acordos', 'id_acordo', idAcordo, {
        etapa_quadro: parametros.destino, atualizado_em: new Date()
      });
      registrarEvento({ conta, acao, entidade: 'Acordos', idEntidade: idAcordo,
        antes: { etapa_quadro: origem }, depois: { etapa_quadro: parametros.destino }, justificativa: '' });
      return atualizado;
    });
  }

  // Acoes que nao sao transicao de etapa: tem efeito proprio no registro.
  if (acao === 'registrarPagamento') return registrarPagamentoDaParcela(idAcordo, parametros, conta);
  if (acao === 'arquivar') return arquivarAcordo(acordo, parametros, conta);
  if (acao === 'reabrir') return reabrirAcordo(acordo, conta);
  if (acao === 'definirStatusParalelo') return definirStatusParalelo(acordo, parametros, conta);

  if (ACOES_QUE_EXIGEM_JUSTIFICATIVA.includes(acao) && !String(parametros.justificativa || '').trim()) {
    throw new Error('JUSTIFICATIVA_OBRIGATORIA');
  }

  // A conclusao e apurada aqui, e nao recebida do cliente: CNJ pendente ou
  // pagamento exigivel em aberto impedem concluir (regras 6 e 7).
  if (acao === 'concluir') {
    const pendentes = pendenciasParaConcluir(idAcordo);
    if (pendentes.total) {
      throw new Error(
        `CONCLUSAO_COM_PENDENCIA: ${[...pendentes.cnjsPendentes, ...pendentes.pagamentos].join(', ')}`
      );
    }
  }

  // A pendencia de pagamento e apurada aqui, e nao recebida do cliente: a
  // conferencia das condicoes exigiveis nao pode depender do que a tela envia.
  const analise =
    acao === 'apto_peticionar'
      ? analiseDeProtocolo(idAcordo)
      : { vencidas: [], futuras: [], pendencias: [] };
  const pendencias = analise.pendencias;
  // A transicao e conferida ANTES de gerar: gerar documento fora da etapa
  // (depois da assinatura, por exemplo) e recusado sem tocar no Drive.
  const novo = proximoEstado(acordo.status, acao, {
    processosPendentes: 0,
    pendencias
  });

  // A autorizacao so e registrada depois de a transicao ser valida: pedido
  // recusado nao deixa linha solta em Autorizacoes.
  if (exigeAutorizacao(acordo.status, acao, { pendencias })) {
    if (!PAPEIS_AUTORIZADORES.includes(papel)) throw new Error('PERMISSAO_NEGADA');
    if (!parametros.justificativa) throw new Error('JUSTIFICATIVA_OBRIGATORIA');
    inserir('Autorizacoes', {
      id_autorizacao: proximoId('Autorizacoes'),
      id_acordo: idAcordo,
      // Pagamento vencido e nao confirmado e excecao de pagamento; vencimento
      // todo no futuro e protocolo antecipado. As duas exigem autorizacao.
      tipo: analise.vencidas.length ? 'excecao_pagamento' : 'protocolo_antecipado',
      autorizador: conta,
      justificativa: parametros.justificativa,
      pendencias: pendencias.join(', '),
      novos_vencimentos: parametros.novosVencimentos || '',
      criado_em: new Date()
    });
  }


  // A acao de gerar documento e a que produz a minuta em Word e PDF. Se a
  // geracao falhar, a excecao sobe e a etapa nao avanca, para o fluxo nunca
  // exibir "Minuta gerada" sem documento no Drive.
  let documento = null;
  if (exigeGeracaoDeDocumento(acao)) {
    documento = gerarDocumentoAcordo(idAcordo, conta);
  }

  if (acao === 'alteracaoPosAssinatura') {
    marcarArquivosSuperados(idAcordo);
    inserir('Autorizacoes', {
      id_autorizacao: proximoId('Autorizacoes'),
      id_acordo: idAcordo,
      tipo: 'alteracao_pos_assinatura',
      autorizador: conta,
      justificativa: parametros.justificativa,
      pendencias: `reaberto na etapa ${acordo.status}`,
      novos_vencimentos: '',
      criado_em: new Date()
    });
  }

  const versaoAtual = documento ? documento.versao : acordo.versao;
  const atualizado = atualizar('Acordos', 'id_acordo', idAcordo, {
    status: novo,
    versao:
      acao === 'alteracaoPosAssinatura' ? Number(versaoAtual || 1) + 1 : versaoAtual,
    atualizado_em: new Date()
  });
  registrarEvento({
    conta,
    acao,
    entidade: 'Acordos',
    idEntidade: idAcordo,
    antes: { status: acordo.status },
    depois: { status: novo },
    justificativa: parametros.justificativa || ''
  });
  return documento ? { ...atualizado, documento } : atualizado;
}
