import {
  converterMoeda,
  exerciciosDisponiveis,
  formatarCnj,
  formatarMoeda,
  formatarWhatsapp,
  validarCnjCampo,
  validarOab,
  validarWhatsapp
} from '../lib/campos.js';
import { escaparHtml, urlSegura } from '../lib/segurancaHtml.js';
import { ETAPAS_FLUXO, colunaDoAcordo, avaliarMovimento } from '../lib/fluxo.js';
import { compararComAnalise } from '../lib/prefillCentral.js';

// 1.0.17: preenchimento vindo da Central de Analise (?pedido=P-...). Guarda a base para conferir mudancas.
let baseCentral = null;

const ETAPAS = ETAPAS_FLUXO.map(e => ({ id: e.id, nome: e.titulo === 'Concluido' ? 'Concluído' : e.titulo }));
let arrasteAtual = null;
let movimentoPendente = false;
let acordosQuadro = [];
let revisaoQuadro = 0;
const filaMovimentos = new Map();
let gravandoMovimento = false;

const CORES_ETAPA = {
  rascunho: '#dfe1e6',
  minuta_gerada: '#579dbf',
  enviada_assinatura: '#f2d600',
  assinada_recebida: '#61bd4f',
  enviado_financeiro: '#ff9f1a',
  aguardando_pagamento: '#ffab4a',
  apto_peticionar: '#00c2e0',
  protocolado: '#c377e0',
  protocolar: '#00a5ad',
  concluido: '#b3bac5'
};

const ANO_CORRENTE = new Date().getFullYear();

// Data vinda da planilha chega como texto ISO ("2026-09-01T03:00:00.000Z":
// meia-noite de Fortaleza em UTC). Mostra dd/mm/aaaa; o que nao for data passa.
function dataLegivel(valor) {
  const texto = String(valor || '');
  const achado = /^(\d{4})-(\d{2})-(\d{2})/.exec(texto);
  return achado ? `${achado[3]}/${achado[2]}/${achado[1]}` : texto;
}

function hojeIso() {
  const agora = new Date();
  const mes = String(agora.getMonth() + 1).padStart(2, '0');
  const dia = String(agora.getDate()).padStart(2, '0');
  return `${agora.getFullYear()}-${mes}-${dia}`;
}

// --------------------------------------------------------------- board Trello

function montarCartao(acordo) {
  const cartao = document.createElement('article');
  cartao.className = 'cartao';
  const etapa = colunaDoAcordo(acordo);
  cartao.innerHTML = `
    <div class="cartao-etiqueta" style="background:${CORES_ETAPA[etapa] || '#dfe1e6'}"></div>
    <p class="cartao-titulo"></p>
    <div class="cartao-meta">
      <span class="cartao-processo"></span>
      <span class="cartao-valor"></span>
    </div>`;
  cartao.querySelector('.cartao-titulo').textContent = acordo.nome_executado || '(sem nome)';
  if (acordo.etapa_quadro) {
    const registro = document.createElement('div');
    registro.className = 'cartao-meta';
    registro.textContent = `Registro: ${ETAPAS.find(e => e.id === colunaDoAcordo({ status: acordo.status }))?.nome || acordo.status}`;
    cartao.appendChild(registro);
  }
  cartao.querySelector('.cartao-processo').textContent = acordo.processos || '';
  cartao.querySelector('.cartao-valor').textContent =
    acordo.valor_principal !== '' && acordo.valor_principal !== undefined
      ? formatarMoeda(acordo.valor_principal)
      : '';
  cartao.dataset.id = acordo.id_acordo;
  if (filaMovimentos.has(acordo.id_acordo)) {
    cartao.classList.add('salvando');
    cartao.setAttribute('aria-busy', 'true');
    cartao.title = 'Salvando movimentacao';
  }
  cartao.draggable = true;
  cartao.tabIndex = 0;
  cartao.setAttribute('role', 'button');
  cartao.setAttribute('aria-label', acordo.nome_executado || 'Abrir acordo');
  let ignorarClique = false;
  cartao.addEventListener('dragstart', evento => {
    if (movimentoPendente) { evento.preventDefault(); return; }
    arrasteAtual = acordo;
    ignorarClique = true;
    evento.dataTransfer.setData('text/plain', acordo.id_acordo);
    evento.dataTransfer.effectAllowed = 'move';
    cartao.classList.add('arrastando');
  });
  cartao.addEventListener('dragend', () => {
    arrasteAtual = null;
    cartao.classList.remove('arrastando');
    document.querySelectorAll('.coluna-alvo').forEach(c => c.classList.remove('coluna-alvo'));
    setTimeout(() => { ignorarClique = false; }, 0);
  });
  cartao.addEventListener('click', () => { if (!ignorarClique) abrirCartao(acordo.id_acordo); });
  cartao.addEventListener('keydown', evento => {
    if (['Enter', ' '].includes(evento.key)) { evento.preventDefault(); abrirCartao(acordo.id_acordo); }
  });
  return cartao;
}

function montarBoard(acordos) {
  acordosQuadro = acordos.map(a => filaMovimentos.has(a.id_acordo)
    ? { ...filaMovimentos.get(a.id_acordo).confirmado, etapa_quadro: filaMovimentos.get(a.id_acordo).destino } : a);
  acordos = acordosQuadro;
  const board = document.getElementById('board');
  board.innerHTML = '';
  const falhas = [];
  for (const etapa of ETAPAS) {
    const daEtapa = acordos.filter((a) => a && colunaDoAcordo(a) === etapa.id);
    const coluna = document.createElement('section');
    coluna.className = 'coluna';
    coluna.dataset.etapa = etapa.id;
    coluna.addEventListener('dragover', evento => {
      if (!arrasteAtual || movimentoPendente) return;
      evento.preventDefault();
      evento.dataTransfer.dropEffect = 'move';
      coluna.classList.add('coluna-alvo');
    });
    coluna.addEventListener('dragleave', evento => {
      if (!coluna.contains(evento.relatedTarget)) coluna.classList.remove('coluna-alvo');
    });
    coluna.addEventListener('drop', evento => {
      evento.preventDefault();
      coluna.classList.remove('coluna-alvo');
      if (!arrasteAtual || movimentoPendente) return;
      solicitarMovimento(arrasteAtual, etapa.id);
      arrasteAtual = null;
    });
    const titulo = document.createElement('h2');
  titulo.innerHTML = `${escaparHtml(etapa.nome)} <span></span>`;
    titulo.querySelector('span').textContent = daEtapa.length ? daEtapa.length : '';
    coluna.appendChild(titulo);
    if (!daEtapa.length) {
      const vazio = document.createElement('p');
      vazio.className = 'cartao-vazio';
      vazio.textContent = 'Nenhum acordo nesta etapa.';
      coluna.appendChild(vazio);
    }
    // Um acordo com dado estranho nao pode apagar o quadro inteiro: o cartao
    // problematico e isolado e o resto continua aparecendo.
    for (const acordo of daEtapa) {
      try {
        coluna.appendChild(montarCartao(acordo));
      } catch (erro) {
        falhas.push(`${acordo && acordo.id_acordo}: ${erro && erro.message ? erro.message : erro}`);
      }
    }
    board.appendChild(coluna);
  }
  if (falhas.length) {
    const aviso = document.getElementById('mensagem');
    aviso.textContent = `Não consegui montar ${falhas.length} cartão(ões). Primeiro erro: ${falhas[0]}`;
    registrarErroNaBase(`cartoes: ${falhas.join(' | ')}`);
  }
}

function solicitarMovimento(acordo, destino) {
  const origem = colunaDoAcordo(acordo);
  const movimento = avaliarMovimento(origem, destino);
  if (movimento.semAlteracao) return;
  if (movimento.erro) { document.getElementById('mensagem').textContent = movimento.erro; return; }
  if (!filaMovimentos.has(acordo.id_acordo)) {
    filaMovimentos.set(acordo.id_acordo, { confirmado: { ...acordo }, destino });
  } else {
    filaMovimentos.get(acordo.id_acordo).destino = destino;
  }
  revisaoQuadro += 1;
  document.getElementById('mensagem').textContent = '';
  montarBoard(acordosQuadro);
  const card = document.querySelector(`[data-id="${acordo.id_acordo}"]`);
  if (card && typeof card.animate === 'function' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    card.animate([{ transform: 'translateY(6px)', opacity: .65 }, { transform: 'translateY(0)', opacity: 1 }], { duration: 140 });
  }
  gravarProximoMovimento();
}

// Uma gravacao por vez; arrastes intermediarios do mesmo card convergem para
// o ultimo destino sem usar a posicao otimista como estado esperado no servidor.
function gravarProximoMovimento() {
  if (gravandoMovimento || movimentoPendente || !filaMovimentos.size) return;
  const [id, entrada] = filaMovimentos.entries().next().value;
  const { confirmado, destino } = entrada;
  const origem = colunaDoAcordo(confirmado);
  if (origem === destino) {
    filaMovimentos.delete(id);
    montarBoard(acordosQuadro.map(a => a.id_acordo === id ? confirmado : a));
    gravarProximoMovimento();
    return;
  }
  gravandoMovimento = true;
  google.script.run
    .withSuccessHandler(resultado => {
      entrada.confirmado = { ...confirmado, ...resultado, etapa_quadro: destino };
      if (entrada.destino === destino) filaMovimentos.delete(id);
      revisaoQuadro += 1;
      montarBoard(acordosQuadro.map(a => a.id_acordo === id ? entrada.confirmado : a));
      gravandoMovimento = false;
      gravarProximoMovimento();
    })
    .withFailureHandler(erro => {
      filaMovimentos.delete(id);
      montarBoard(acordosQuadro.map(a => a.id_acordo === id ? confirmado : a));
      gravandoMovimento = false;
      const mensagem = document.getElementById('mensagem');
      mensagem.textContent = `Movimento nao salvo. ${erro && erro.message ? erro.message : String(erro)}`;
      if (mensagem.textContent.includes('VERSAO_DESATUALIZADA')) {
        movimentoPendente = true;
        recarregarBoard(() => {
          movimentoPendente = false;
          mensagem.textContent = 'Quadro atualizado. Arraste novamente para a tarefa desejada.';
          gravarProximoMovimento();
        }, () => { movimentoPendente = false; gravarProximoMovimento(); });
      } else gravarProximoMovimento();
    })
    .executarAcao({ idAcordo: id, acao: 'moverCard', parametros: {
      destino, etapaQuadroEsperada: origem, statusEsperado: confirmado.status,
      versaoEsperada: Number(confirmado.versao)
    } });
}

window.addEventListener('beforeunload', evento => {
  if (!filaMovimentos.size) return;
  evento.preventDefault();
  evento.returnValue = '';
});

// ------------------------------------------------------------------ formulario

function montarExercicios() {
  const container = document.getElementById('lista-exercicios');
  container.innerHTML = '';
  for (const ano of exerciciosDisponiveis(ANO_CORRENTE)) {
    const rotulo = document.createElement('label');
    rotulo.className = 'chip';
    rotulo.innerHTML = `<input type="checkbox" value="${ano}">${ano}`;
    container.appendChild(rotulo);
  }
}

function campo(rotulo, classe, elemento) {
  const label = document.createElement('label');
  label.className = 'campo';
  label.textContent = rotulo;
  label.appendChild(elemento);
  return label;
}

// As tres verbas de todo acordo. Principal define o meio e a data base; as
// demais acompanham e podem ser ajustadas ou marcadas como nao aplicaveis.
const VERBAS = [
  { chave: 'principal', titulo: 'Principal', editavel: false, parcelasPadrao: 6 },
  { chave: 'taxas', titulo: 'Honorários e custas', editavel: true, parcelasPadrao: 1 }
];

function blocoCondicao(verba) {
  const card = document.createElement('article');
  card.className = `cond cond-${verba.chave}`;

  const topo = document.createElement('div');
  topo.className = 'cond-topo';
  topo.innerHTML = `<span class="cond-titulo">${escaparHtml(verba.titulo)}</span>`;
  if (verba.editavel) {
    const alternar = document.createElement('label');
    alternar.className = 'switch';
    const naoSeAplica = document.createElement('input');
    naoSeAplica.type = 'checkbox';
    naoSeAplica.className = 'naoSeAplica';
    naoSeAplica.addEventListener('change', () => {
      card.classList.toggle('dispensada', naoSeAplica.checked);
    });
    alternar.append(naoSeAplica, document.createTextNode(' Não se aplica'));
    topo.appendChild(alternar);
  }

  const meio = document.createElement('select');
  meio.className = 'meio';
  meio.innerHTML =
    '<option value="boleto">Boleto</option><option value="cartao">Cartão</option><option value="pix">PIX</option>';

  const parcelas = document.createElement('input');
  parcelas.className = 'parcelas';
  parcelas.type = 'number';
  parcelas.min = '1';
  parcelas.value = String(verba.parcelasPadrao);

  const primeiroVencimento = document.createElement('input');
  primeiroVencimento.className = 'primeiroVencimento';
  primeiroVencimento.type = 'date';

  const grade = document.createElement('div');
  grade.className = 'cond-grade';
  grade.append(
    campo('Meio de pagamento', 'meio', meio),
    campo('Nº de parcelas', 'parcelas', parcelas),
    campo('Primeiro vencimento', 'primeiroVencimento', primeiroVencimento)
  );

  const valor = document.createElement('p');
  valor.className = 'cond-valor';
  card.append(topo, grade, valor);

  if (verba.chave === 'principal') {
    const alternarEntrada = document.createElement('label');
    alternarEntrada.className = 'switch';
    const temEntrada = document.createElement('input');
    temEntrada.type = 'checkbox';
    temEntrada.className = 'temEntrada';
    temEntrada.addEventListener('change', () => card.classList.toggle('tem-entrada', temEntrada.checked));
    alternarEntrada.append(temEntrada, document.createTextNode(' Tem entrada'));

    const valorEntrada = document.createElement('input');
    valorEntrada.className = 'valorEntrada moeda';
    valorEntrada.placeholder = 'R$ 0,00';
    const vencimentoEntrada = document.createElement('input');
    vencimentoEntrada.className = 'vencimentoEntrada';
    vencimentoEntrada.type = 'date';
    const linhaEntrada = document.createElement('div');
    linhaEntrada.className = 'cond-entrada-linha cond-entrada';
    linhaEntrada.append(
      campo('Valor da entrada', 'valorEntrada', valorEntrada),
      campo('Vencimento da entrada', 'vencimentoEntrada', vencimentoEntrada)
    );
    card.append(alternarEntrada, linhaEntrada);
  }

  return card;
}

function montarCondicoes() {
  const container = document.getElementById('linhas-condicao');
  container.innerHTML = '';
  for (const verba of VERBAS) container.appendChild(blocoCondicao(verba));
  // Os ouvintes nascem com os blocos: o formulario e remontado a cada abertura
  // (novo acordo ou edicao), e ouvinte ligado ao bloco antigo se perderia.
  document.querySelector('.cond-principal .meio').addEventListener('change', propagarPrincipal);
  document
    .querySelector('.cond-principal .primeiroVencimento')
    .addEventListener('change', propagarPrincipal);
  for (const chave of ['taxas']) {
    const bloco = document.querySelector(`.cond-${chave}`);
    for (const campo of ['meio', 'primeiroVencimento']) {
      bloco.querySelector(`.${campo}`).addEventListener('change', () => {
        bloco.dataset.ajustado = '1';
      });
    }
  }
}

// Propaga meio e vencimento do principal para honorarios e custas enquanto o
// operador nao personalizar cada verba.
function propagarPrincipal() {
  const principal = document.querySelector('.cond-principal');
  const meio = principal.querySelector('.meio').value;
  const vencimento = principal.querySelector('.primeiroVencimento').value;
  for (const chave of ['taxas']) {
    const bloco = document.querySelector(`.cond-${chave}`);
    if (!bloco.dataset.ajustado) {
      bloco.querySelector('.meio').value = meio;
      bloco.querySelector('.primeiroVencimento').value = vencimento;
    }
  }
}

function atualizarResumo() {
  const principal = converterMoeda(document.querySelector('[name=valorPrincipal]').value);
  const cda = converterMoeda(document.querySelector('[name=valorCdaOriginal]').value);
  // Custas sobre a CDA original (especificacao 7.1); sem ela, sobre o principal.
  const baseCustas = cda > 0 ? cda : principal;
  const ph = converterMoeda(document.querySelector('[name=percentualHonorarios]').value);
  const pc = converterMoeda(document.querySelector('[name=percentualCustas]').value);
  const phTexto = String(ph).replace('.', ',');
  const pcTexto = String(pc).replace('.', ',');
  const campoH = document.querySelector('[name=valorHonorarios]');
  const campoC = document.querySelector('[name=valorCustas]');
  // O valor e calculado pelo percentual, mas pode ser sobrescrito pelo operador.
  if (!campoH.dataset.manual) campoH.value = formatarMoeda(Math.round(principal * ph) / 100);
  if (!campoC.dataset.manual) campoC.value = formatarMoeda(Math.round(baseCustas * pc) / 100);
  const honorarios = converterMoeda(campoH.value);
  const custas = converterMoeda(campoC.value);
  const taxas = honorarios + custas;
  document.getElementById('resumo-verbas').textContent =
    `Principal ${formatarMoeda(principal)} · Honorários ${phTexto}% = ${formatarMoeda(honorarios)} · ` +
    `Custas ${pcTexto}% ${cda > 0 ? 'da CDA' : 'do principal'} = ${formatarMoeda(custas)} · ` +
    `Total das taxas ${formatarMoeda(taxas)}`;
  const bloco = document.querySelector('.cond-taxas .cond-valor');
  if (bloco) bloco.textContent = `Honorários + custas: ${formatarMoeda(taxas)}`;
}

function lerCondicoes() {
  const ler = (chave) => {
    const bloco = document.querySelector(`.cond-${chave}`);
    const naoSeAplica = bloco.querySelector('.naoSeAplica');
    return {
      meio: bloco.querySelector('.meio').value,
      parcelas: Number(bloco.querySelector('.parcelas').value) || 1,
      primeiroVencimento: bloco.querySelector('.primeiroVencimento').value,
      naoSeAplica: naoSeAplica ? naoSeAplica.checked : false,
      temEntrada: bloco.querySelector('.temEntrada') ? bloco.querySelector('.temEntrada').checked : false,
      valorEntrada: bloco.querySelector('.valorEntrada')
        ? converterMoeda(bloco.querySelector('.valorEntrada').value)
        : 0,
      vencimentoEntrada: bloco.querySelector('.vencimentoEntrada')
        ? bloco.querySelector('.vencimentoEntrada').value
        : ''
    };
  };
  return { principal: ler('principal'), taxas: ler('taxas') };
}

function lerFormulario() {
  const dados = Object.fromEntries(new FormData(document.getElementById('acordo')).entries());
  const processos = [dados.processo1, dados.processo2].filter(Boolean);
  const exercicios = [...document.querySelectorAll('#lista-exercicios input:checked')].map((i) => Number(i.value));
  const edicao = dados.idAcordo ? { idAcordo: dados.idAcordo, versao: Number(dados.versao) } : {};
  delete dados.idAcordo;
  delete dados.versao;
  return {
    ...dados,
    ...edicao,
    processos,
    exercicios: exercicios.map((ano) => ({ ano })),
    valorPrincipal: converterMoeda(dados.valorPrincipal),
    valorCdaOriginal: converterMoeda(dados.valorCdaOriginal),
    percentualHonorarios: converterMoeda(dados.percentualHonorarios),
    percentualCustas: converterMoeda(dados.percentualCustas),
    valorHonorariosInformado: converterMoeda(dados.valorHonorarios),
    valorCustasInformado: converterMoeda(dados.valorCustas),
    ...lerCondicoes()
  };
}

function validarFormulario() {
  const erro = document.getElementById('erro-form');
  const problemas = [];
  const oab = document.querySelector('[name=oab]');
  const whats = document.querySelector('[name=whatsapp]');
  oab.classList.toggle('invalido', Boolean(oab.value) && !validarOab(oab.value).ok);
  whats.classList.toggle('invalido', Boolean(whats.value) && !validarWhatsapp(whats.value).ok);
  if (oab.classList.contains('invalido')) problemas.push('OAB inválida: use número e, se houver, letra (32436-B).');
  if (whats.classList.contains('invalido')) problemas.push('WhatsApp inválido: use +55 (XX) XXXXX-XXXX ou, se for do exterior, + código do país e número (ex.: +1 (630) 000-0017).');
  // Qualificação completa do executado na petição do acordo (06/11/2026).
  const cpfExecutado = document.querySelector('[name=cpf]');
  if (!String(cpfExecutado.value || '').replace(/\D/g, '') && !(oab.value && validarOab(oab.value).ok)) problemas.push('Informe o CPF ou a inscrição na OAB do executado (o CPF é buscado no Cadastro da Advocacia).');
  const enderecoExecutado = document.querySelector('[name=enderecoExecutado]');
  if (!String(enderecoExecutado.value || '').trim()) problemas.push('Informe o endereço completo do executado (qualificação na petição).');
  for (const input of document.querySelectorAll('.cnj')) {
    const invalido = Boolean(input.value) && !validarCnjCampo(input.value).ok;
    input.classList.toggle('invalido', invalido);
  }
  if (document.querySelector('.cnj.invalido')) problemas.push('Processo incompleto: são 20 dígitos.');
  if (!document.querySelectorAll('#lista-exercicios input:checked').length) problemas.push('Selecione ao menos um exercício.');
  if (!document.querySelectorAll('#linhas-condicao .cond').length) problemas.push('Adicione ao menos uma condição de pagamento.');
  if (baseCentral && document.querySelector('[name=pedidoCentral]').value) {
    const alteracoes = compararComAnalise(baseCentral, lerFormulario());
    const justificativa = document.querySelector('[name=justificativaAnalise]').value.trim();
    document.getElementById('central-alteracoes').textContent = alteracoes.length
      ? `Alterado em relação à análise: ${alteracoes.join(', ')}.` : '';
    if (alteracoes.length && justificativa.length < 10) {
      problemas.push(`Você alterou dados da análise (${alteracoes.join(', ')}): explique na justificativa das alterações.`);
    }
  }
  erro.textContent = problemas.join(' ');
  return problemas.length === 0;
}

function mostrarPlano(plano) {
  const linhas = [];
  for (const item of plano.condicoes) {
    for (const parcela of item.parcelas) {
      linhas.push(
        `${item.condicao.tipo} / ${item.condicao.meio} | ${parcela.tipoParcela} ${parcela.numero} | ` +
          `R$ ${parcela.valor.toFixed(2)} | ${parcela.vencimento}`
      );
    }
  }
  document.getElementById('previa-plano').textContent =
    `${linhas.join('\n')}\n\nTOTAL: R$ ${plano.totalGeral.toFixed(2)}`;
}

function abrirModal() {
  // Novo acordo: formulario limpo, sem id nem versao.
  const formulario = document.getElementById('acordo');
  formulario.reset();
  formulario.querySelector('[name=idAcordo]').value = '';
  formulario.querySelector('[name=versao]').value = '';
  for (const nome of ['valorHonorarios', 'valorCustas']) {
    delete formulario.querySelector(`[name=${nome}]`).dataset.manual;
  }
  montarExercicios();
  montarCondicoes();
  aplicarParametrosAoFormulario();
  document.querySelector('[name=dataEnvio]').value = hojeIso();
  document.getElementById('titulo-form').textContent = 'Novo acordo';
  document.getElementById('aviso-edicao').hidden = true;
  baseCentral = null;
  formulario.querySelector('[name=pedidoCentral]').value = '';
  document.getElementById('bloco-central').hidden = true;
  document.getElementById('central-alteracoes').textContent = '';
  atualizarResumo();
  document.getElementById('modal').hidden = false;
}

// Abre o novo acordo com os campos que a analise da Central montou. Valores de honorarios e custas
// entram como manuais (custas = valor exato pago na distribuicao, nao percentual).
function abrirDaCentral(resposta) {
  abrirModal();
  const { campos, avisos = [], pedido } = resposta;
  const formulario = document.getElementById('acordo');
  const definir = (nome, valor) => {
    const campoForm = formulario.querySelector(`[name=${nome}]`);
    if (campoForm) campoForm.value = valor === undefined || valor === null ? '' : String(valor);
  };
  definir('pedidoCentral', pedido);
  definir('nomeExecutado', campos.nomeExecutado);
  definir('oab', campos.oab);
  definir('whatsapp', campos.whatsapp ? formatarWhatsapp(campos.whatsapp) : '');
  definir('enderecoExecutado', campos.enderecoExecutado);
  definir('emailExecutado', campos.emailExecutado);
  definir('processo1', campos.processo1);
  definir('processo2', campos.processo2);
  if (campos.vara) definir('vara', campos.vara);
  if (campos.subsecao) definir('subsecao', campos.subsecao);
  definir('valorPrincipal', formatarMoeda(campos.valorPrincipal));
  definir('percentualHonorarios', comVirgula(campos.percentualHonorarios));
  for (const [nome, valor] of [['valorHonorarios', campos.valorHonorarios], ['valorCustas', campos.valorCustas]]) {
    const campoValor = formulario.querySelector(`[name=${nome}]`);
    campoValor.value = formatarMoeda(valor);
    campoValor.dataset.manual = '1';
  }
  definir('desfecho', campos.desfecho);
  const anos = new Set(campos.exercicios.map(String));
  for (const caixa of document.querySelectorAll('#lista-exercicios input')) caixa.checked = anos.has(caixa.value);
  preencherBloco('principal', { meio: campos.principal.meio, parcelas: campos.principal.parcelas, primeiro_vencimento: campos.principal.primeiroVencimento });
  preencherBloco('taxas', { meio: campos.taxas.meio, parcelas: campos.taxas.parcelas, primeiro_vencimento: campos.taxas.primeiroVencimento });
  atualizarResumo();
  baseCentral = campos;
  document.getElementById('central-pedido').textContent = `(${pedido})`;
  document.getElementById('central-aceite').textContent = campos.resumoAceite ? `Aceite registrado: ${campos.resumoAceite}` : '';
  const lista = document.getElementById('central-avisos');
  lista.innerHTML = '';
  for (const aviso of avisos) {
    const item = document.createElement('li');
    item.textContent = aviso;
    lista.appendChild(item);
  }
  document.getElementById('bloco-central').hidden = false;
  document.getElementById('titulo-form').textContent = `Novo acordo — pedido ${pedido}`;
}

// Peticao pedida na Central: texto da analise + resumo do acordo gravado, para conferir e emitir.
let peticaoAberta = null;
function abrirPeticaoDaCentral(resposta) {
  peticaoAberta = resposta.pedido;
  const rotulo = resposta.subtipo === 'personalizada' ? 'Petição personalizada' : `Petição de ${resposta.subtipoRotulo}`;
  document.getElementById('titulo-peticao').textContent = `${rotulo} — pedido ${resposta.pedido} (inscrição ${resposta.inscricao})`;
  const a = resposta.acordo;
  document.getElementById('peticao-acordo').textContent = a
    ? `${a.id} · ${a.nome} · etapa ${a.status} · processos ${a.processos.join(', ') || '—'} · parcelas confirmadas ${a.parcelasPagas} de ${a.parcelasTotal}`
    : 'Nenhum acordo gravado no Gerador para esta inscrição.';
  document.getElementById('peticao-descricao').textContent = resposta.descricao ? `Pedido da estagiária: ${resposta.descricao}` : '';
  const lista = document.getElementById('peticao-avisos');
  lista.innerHTML = '';
  for (const aviso of resposta.avisos || []) {
    const item = document.createElement('li');
    item.textContent = aviso;
    lista.appendChild(item);
  }
  document.getElementById('peticao-texto').value = resposta.texto || '';
  document.getElementById('peticao-resultado').textContent = '';
  document.getElementById('erro-peticao').textContent = '';
  document.getElementById('emitir-peticao').disabled = false;
  document.getElementById('modal-peticao').hidden = false;
}

function emitirPeticaoAberta() {
  const botao = document.getElementById('emitir-peticao');
  const erro = document.getElementById('erro-peticao');
  if (!peticaoAberta || botao.disabled) return;
  botao.disabled = true;
  erro.textContent = '';
  document.getElementById('peticao-resultado').textContent = 'Emitindo no padrão da OAB/PB…';
  google.script.run
    .withSuccessHandler((r) => {
      const alvo = document.getElementById('peticao-resultado');
      alvo.textContent = `Emitida: ${r.arquivo}. `;
      for (const [rotulo, url] of [['Abrir PDF', r.links.pdf], ['Abrir no Google Docs', r.links.doc], ['Word', r.links.docx], ['Pasta do caso', r.links.pasta]]) {
        if (!url) continue;
        const link = document.createElement('a');
        link.href = urlSegura(url);
        link.target = '_blank';
        link.rel = 'noopener';
        link.textContent = rotulo;
        alvo.append(link, document.createTextNode(' · '));
      }
    })
    .withFailureHandler((e) => {
      botao.disabled = false;
      document.getElementById('peticao-resultado').textContent = '';
      erro.textContent = e && e.message ? e.message : String(e);
    })
    .emitirPeticaoCentral(peticaoAberta, document.getElementById('peticao-texto').value);
}

// Le ?pedido=P-AAAAMMDD-NNN da URL do app (o link da Central leva so o id).
function abrirPedidoDaUrl() {
  if (!(google.script && google.script.url)) return;
  google.script.url.getLocation((local) => {
    const id = local && local.parameter ? String(local.parameter.pedido || '') : '';
    if (!/^P-\d{8}-\d{3}$/.test(id)) return;
    document.getElementById('mensagem').textContent = `Carregando o pedido ${id} da Central de Análise…`;
    google.script.run
      .withSuccessHandler((resposta) => {
        document.getElementById('mensagem').textContent = '';
        if (resposta && resposta.tipo === 'peticao') abrirPeticaoDaCentral(resposta);
        else abrirDaCentral(resposta);
      })
      .withFailureHandler((erro) => {
        document.getElementById('mensagem').textContent =
          `Pedido ${id}: ${erro && erro.message ? erro.message : String(erro)}`;
      })
      .prefillPedidoCentral(id);
  });
}

function comVirgula(valor) {
  return String(valor).replace('.', ',');
}

function aplicarParametrosAoFormulario() {
  const formulario = document.getElementById('acordo');
  if (parametrosSistema.percentualHonorarios !== undefined && parametrosSistema.percentualHonorarios !== '') {
    formulario.querySelector('[name=percentualHonorarios]').value = comVirgula(parametrosSistema.percentualHonorarios);
  }
  if (parametrosSistema.percentualCustas !== undefined && parametrosSistema.percentualCustas !== '') {
    formulario.querySelector('[name=percentualCustas]').value = comVirgula(parametrosSistema.percentualCustas);
  }
  const parcelas = Number(parametrosSistema.parcelasPadrao);
  const campoParcelas = formulario.querySelector('.cond-principal .parcelas');
  if (parcelas > 0 && campoParcelas) campoParcelas.value = String(parcelas);
}

const ETAPAS_PRE_ASSINATURA = ['rascunho', 'minuta_gerada', 'enviada_assinatura'];

function iso10(valor) {
  return valor ? String(valor).slice(0, 10) : '';
}

function preencherBloco(chave, condicao) {
  const bloco = document.querySelector(`.cond-${chave}`);
  if (!bloco) return;
  const naoSeAplica = bloco.querySelector('.naoSeAplica');
  if (!condicao) {
    if (naoSeAplica) {
      naoSeAplica.checked = true;
      bloco.classList.add('dispensada');
    }
    return;
  }
  bloco.dataset.ajustado = '1';
  bloco.querySelector('.meio').value = condicao.meio || 'boleto';
  bloco.querySelector('.parcelas').value = String(Number(condicao.parcelas) || 1);
  bloco.querySelector('.primeiroVencimento').value = iso10(condicao.primeiro_vencimento);
  const temEntrada = bloco.querySelector('.temEntrada');
  if (temEntrada && String(condicao.tem_entrada).toLowerCase() === 'sim') {
    temEntrada.checked = true;
    bloco.classList.add('tem-entrada');
    bloco.querySelector('.valorEntrada').value = formatarMoeda(Number(condicao.valor_entrada) || 0);
    bloco.querySelector('.vencimentoEntrada').value = iso10(condicao.vencimento_entrada);
  }
}

// Abre o formulario com os dados gravados. A versao lida vai junto: se outro
// operador salvar antes, o servidor recusa com VERSAO_DESATUALIZADA.
export function abrirEdicao(dados) {
  abrirModal();
  const { acordo, processos = [], exercicios = [], condicoes = [] } = dados;
  const formulario = document.getElementById('acordo');
  const definir = (nome, valor) => {
    const campoForm = formulario.querySelector(`[name=${nome}]`);
    if (campoForm) campoForm.value = valor === undefined || valor === null ? '' : String(valor);
  };
  definir('idAcordo', acordo.id_acordo);
  definir('versao', acordo.versao);
  definir('nomeExecutado', acordo.nome_executado);
  definir('cpf', acordo.cpf);
  definir('oab', acordo.oab);
  definir('whatsapp', acordo.whatsapp);
  definir('enderecoExecutado', acordo.endereco_executado);
  definir('emailExecutado', acordo.email_executado);
  definir('vara', acordo.vara);
  definir('subsecao', acordo.subsecao);
  definir('processo1', processos[0] ? formatarCnj(processos[0].cnj) : '');
  definir('processo2', processos[1] ? formatarCnj(processos[1].cnj) : '');
  definir('valorPrincipal', formatarMoeda(Number(acordo.valor_principal) || 0));
  definir('valorCdaOriginal', Number(acordo.valor_cda_original) ? formatarMoeda(Number(acordo.valor_cda_original)) : '');
  definir('desfecho', acordo.desfecho || 'parcelamento_boletos');
  definir('dataEnvio', iso10(acordo.data_envio) || hojeIso());
  const anos = new Set(exercicios.map((e) => String(Number(e.ano))));
  for (const caixa of document.querySelectorAll('#lista-exercicios input')) caixa.checked = anos.has(caixa.value);
  const principal = condicoes.find((c) => c.tipo === 'principal');
  const taxas = condicoes.find((c) => c.tipo === 'taxas');
  if (taxas && taxas.percentual_aplicado !== '' && taxas.percentual_aplicado !== undefined) {
    definir('percentualHonorarios', comVirgula(taxas.percentual_aplicado));
  }
  if (taxas && taxas.percentual_custas !== '' && taxas.percentual_custas !== undefined) {
    definir('percentualCustas', comVirgula(taxas.percentual_custas));
  }
  // Valores gravados voltam como estavam (inclusive os digitados a mao e ja
  // autorizados): marcados como manuais, o recalculo nao os sobrescreve.
  for (const [nome, coluna] of [['valorHonorarios', 'valor_honorarios'], ['valorCustas', 'valor_custas']]) {
    if (taxas && taxas[coluna] !== '' && taxas[coluna] !== undefined && taxas[coluna] !== null) {
      const campoValor = formulario.querySelector(`[name=${nome}]`);
      campoValor.value = formatarMoeda(Number(taxas[coluna]) || 0);
      campoValor.dataset.manual = '1';
    }
  }
  preencherBloco('principal', principal);
  preencherBloco('taxas', taxas);
  atualizarResumo();
  const posAssinatura = !ETAPAS_PRE_ASSINATURA.includes(acordo.status || 'rascunho');
  const aviso = document.getElementById('aviso-edicao');
  aviso.hidden = false;
  aviso.textContent = posAssinatura
    ? 'Acordo já assinado: a alteração é ato do autorizador, exige justificativa e volta o caso ao rascunho para nova geração e nova assinatura.'
    : 'Editar volta o caso ao rascunho: a minuta gerada fica superada e é preciso gerar de novo.';
  document.getElementById('titulo-form').textContent = `Editar acordo ${acordo.id_acordo}`;
}

function fecharModal() {
  document.getElementById('modal').hidden = true;
}

// ------------------------------------------------------------------- cartao

function renderizarCartao(dados) {
  const { acordo, processos, condicoes, checklist, parcelas, arquivos, analiseProtocolo } = dados;
  const conclusao = dados.pendenciasConclusao || { cnjsPendentes: [], pagamentos: [] };
  const conclusaoPendente = [...(conclusao.cnjsPendentes || []), ...(conclusao.pagamentos || [])];
  cartaoAtual = dados;
  const conteudo = document.getElementById('cartao-conteudo');
  document.getElementById('titulo-cartao').textContent = acordo.nome_executado || 'Acordo';
  const total = parcelas.reduce((soma, p) => soma + Number(p.valor || 0), 0);
  const linhas = checklist
    .map((etapa) => {
      // Etapa sem acao avanca por fato, nao por check-box: e o caso de
      // "Aguardando pagamento", que fecha quando as parcelas exigiveis entram.
      if (etapa.atual && !etapa.acao) {
        return `<label class="etapa etapa-atual">
          <span class="marcador">…</span>
          <span><strong>${escaparHtml(etapa.titulo)}</strong><small>${escaparHtml(etapa.descricao)}</small></span>
        </label>`;
      }
      const atributos = etapa.atual
        ? `data-acao="${etapa.acao}"`
        : etapa.concluida
          ? 'checked disabled'
          : 'disabled';
      return `<label class="etapa${etapa.atual ? ' etapa-atual' : ''}">
        <input type="checkbox" ${atributos}>
        <span><strong>${escaparHtml(etapa.titulo)}</strong><small>${escaparHtml(etapa.descricao)}</small></span>
      </label>`;
    })
    .join('');

  const processosHtml = processos
    .map(
      (p) => `<label class="etapa">
        <input type="checkbox" class="processo" data-id="${escaparHtml(p.id_processo)}"
          ${String(p.protocolado).toLowerCase() === 'sim' ? 'checked disabled' :
            ['apto_peticionar', 'protocolado'].includes(acordo.status) && String(acordo.arquivado).toLowerCase() !== 'sim' ? '' : 'disabled'}>
        <span><strong>Protocolo</strong><small>${escaparHtml(p.cnj)}</small></span>
      </label>`
    )
    .join('');

  const verbas = condicoes
    .map(
      (c) =>
        `<li><span>${escaparHtml(c.tipo)} / ${escaparHtml(c.meio)}</span>` +
        `<span>${formatarMoeda(c.valor)}</span></li>`
    )
    .join('');

  const rotuloArquivo = { pdf_minuta: 'PDF', docx: 'Word (DOCX)', doc_editavel: 'Google Docs' };
  const listaArquivos = (arquivos || [])
    // So a versao ativa: superadas e falhas ficam na base, fora do cartao.
    .filter((a) => rotuloArquivo[a.tipo] && ['', 'ativa'].includes(String(a.situacao || '')))
    .map((a) => {
      // O endereco vem da planilha: se nao for HTTPS em host do Google, vira
      // texto, nunca link clicavel.
      const endereco = urlSegura(a.url_drive);
      // 1.0.20: o clique passa pelo servidor, que confere se o arquivo ainda
      // existe e, se foi excluido, restaura ou reconstitui antes de abrir.
      const conteudo = endereco
        ? `<a href="${escaparHtml(endereco)}" target="_blank" rel="noopener"
            data-arquivo="${escaparHtml(a.id_arquivo)}">abrir</a>`
        : '<span class="ajuda">link indisponível</span>';
      return `<li><span>${rotuloArquivo[a.tipo]}</span>${conteudo}</li>`;
    })
    .join('');

  const parcelasHtml = [...parcelas]
    .sort((a, b) => String(a.vencimento).localeCompare(String(b.vencimento)))
    .map((p) => {
      const confirmada = String(p.situacao).toLowerCase() === 'confirmada';
      const rotulo =
        `${escaparHtml(dataLegivel(p.vencimento))} · ${formatarMoeda(p.valor)} · parcela ${escaparHtml(p.numero)}`;
      return confirmada
        ? `<li><span>${rotulo}</span><span class="confirmado">confirmada</span></li>`
        : `<li><span>${rotulo}</span>` +
            `<button type="button" class="btn-mini" data-pagar="${escaparHtml(p.id_parcela)}">confirmar</button></li>`;
    })
    .join('');

  const vencidas = (analiseProtocolo && analiseProtocolo.vencidas) || [];
  const pendencias = (analiseProtocolo && analiseProtocolo.pendencias) || [];
  const autorizacoesHtml = pendencias.length
    ? `<p class="ajuda">Pendências para protocolo: ${escaparHtml(pendencias.join(', '))}</p>` +
      `<button type="button" class="btn-secundario" data-acao-autorizada="apto_peticionar">${
        vencidas.length
          ? 'Liberar pagamento vencido (autorizador)'
          : 'Protocolar antecipado (autorizador)'
      }</button>`
    : '<p class="ajuda">Sem pendência: a etapa avança sozinha quando o pagamento das condições exigíveis for confirmado.</p>';

  conteudo.innerHTML = `
    <p class="cartao-meta">Tarefa: <strong>${escaparHtml(ETAPAS.find(e => e.id === colunaDoAcordo(acordo))?.nome || '')}</strong></p>
    <p class="cartao-meta">Registro do acordo: <strong>${escaparHtml((checklist.find((e) => e.atual) || {}).titulo || acordo.status || '')}</strong>${
      acordo.status_paralelo
        ? ` · ${escaparHtml(acordo.status_paralelo)}${
            acordo.prazo_status_paralelo ? ` até ${escaparHtml(dataLegivel(acordo.prazo_status_paralelo))}` : ''
          }`
        : ''
    } · versão ${escaparHtml(acordo.versao || 1)}</p>
    ${
      conclusaoPendente.length && acordo.status === 'protocolado'
        ? `<p class="ajuda">Conclusão depende de: ${escaparHtml(conclusaoPendente.join(', '))}</p>`
        : ''
    }
    <div class="bloco"><h3>Verbas</h3><ul class="lista-verbas">${verbas}</ul>
      <p class="ajuda">Total previsto ${formatarMoeda(total)}</p></div>
    <div class="bloco"><h3>Pagamentos</h3><ul class="lista-verbas">${parcelasHtml}</ul></div>
    <div class="bloco"><h3>Documentos do acordo</h3>
      ${
        listaArquivos
          ? `<ul class="lista-verbas">${listaArquivos}</ul>`
          : '<p class="ajuda">Ainda nao gerados. Marque a primeira etapa do fluxo para gerar o Word e o PDF.</p>'
      }
      <p class="ajuda" id="aviso-arquivos" role="status"></p>
    </div>
    ${acordo.status === 'rascunho' && dados.propostaWhatsapp ? `<div class="bloco">
      <h3>Proposta para WhatsApp</h3>
      <p class="ajuda">Confira as condições e envie a proposta para aceitação antes de gerar a minuta.</p>
      <textarea id="proposta-whatsapp" rows="14" readonly style="width:100%;box-sizing:border-box">${escaparHtml(dados.propostaWhatsapp)}</textarea>
      <button type="button" class="btn-secundario" data-copiar-proposta>Copiar proposta</button>
      <span data-status-copia role="status"></span>
    </div>` : ''}
    <div class="bloco"><h3>Fluxo</h3><div class="checklist">${linhas}</div></div>
    <div class="bloco"><h3>Protocolo por processo</h3><div class="checklist">${processosHtml}</div></div>
    <div class="bloco"><h3>Autorizações</h3>${autorizacoesHtml}</div>
    <div class="bloco"><h3>Gestão do caso</h3>
      <div class="acoes-cartao">
        <button type="button" class="btn-secundario" data-relatorio>Relatório</button>
        ${
          String(acordo.arquivado).toLowerCase() === 'sim'
            ? ''
            : '<button type="button" class="btn-secundario" data-editar>Editar dados</button>'
        }
        ${
          String(acordo.arquivado).toLowerCase() === 'sim'
            ? '<button type="button" class="btn-secundario" data-reabrir>Reabrir</button>'
            : '<button type="button" class="btn-secundario" data-arquivar>Arquivar</button>'
        }
        <label class="campo-inline"><span>Status paralelo</span>
          <select id="status-paralelo">
            <option value="">Nenhum</option>
            <option value="suspenso">Suspenso</option>
            <option value="adjudicacao">Adjudicação</option>
            <option value="quebrado">Quebrado</option>
            <option value="arquivado">Arquivado</option>
          </select>
        </label>
      </div>
    </div>`;

  document.getElementById('status-paralelo').value = acordo.status_paralelo || '';
  const copiarProposta = conteudo.querySelector('[data-copiar-proposta]');
  if (copiarProposta) copiarProposta.addEventListener('click', async () => {
    const campo = conteudo.querySelector('#proposta-whatsapp');
    const status = conteudo.querySelector('[data-status-copia]');
    try {
      await navigator.clipboard.writeText(campo.value);
      status.textContent = 'Proposta copiada.';
    } catch {
      campo.focus();
      campo.select();
      let copiado = false;
      try { copiado = Boolean(document.execCommand && document.execCommand('copy')); } catch { /* copia manual */ }
      status.textContent = copiado ? 'Proposta copiada.' : 'Texto selecionado. Pressione Ctrl+C para copiar.';
    }
  });

  conteudo.querySelectorAll('input[type=checkbox]:not([disabled])').forEach((input) => {
    input.addEventListener('change', () => {
      const linha = input.closest('label');
      if (input.dataset.acao) {
        avancar(acordo.id_acordo, input.dataset.acao);
      } else if (input.classList.contains('processo')) {
        marcarProtocolo(acordo.id_acordo, input.dataset.id);
      }
      void linha;
    });
  });
  conteudo.querySelectorAll('[data-pagar]').forEach((botao) => {
    botao.addEventListener('click', () => confirmarPagamento(acordo.id_acordo, botao.dataset.pagar));
  });
  conteudo.querySelectorAll('[data-arquivo]').forEach((link) => {
    link.addEventListener('click', (evento) => abrirArquivoConferido(evento, link, acordo.id_acordo));
  });
  const autorizada = conteudo.querySelector('[data-acao-autorizada]');
  if (autorizada) {
    autorizada.addEventListener('click', () =>
      abrirEntrada('Autorização', 'Justificativa do autorizador', (texto) =>
        avancar(acordo.id_acordo, autorizada.dataset.acaoAutorizada, { justificativa: texto })
      )
    );
  }
  const arquivar = conteudo.querySelector('[data-arquivar]');
  if (arquivar) {
    arquivar.addEventListener('click', () =>
      abrirEntrada('Arquivar acordo', 'Motivo do arquivamento', (texto) =>
        avancar(acordo.id_acordo, 'arquivar', { justificativa: texto })
      )
    );
  }
  const reabrir = conteudo.querySelector('[data-reabrir]');
  if (reabrir) reabrir.addEventListener('click', () => avancar(acordo.id_acordo, 'reabrir'));
  conteudo.querySelector('#status-paralelo').addEventListener('change', (evento) => {
    const statusParalelo = evento.target.value;
    // Suspensao exige motivo; o prazo padrao vem do parametro do sistema.
    if (statusParalelo === 'suspenso') {
      abrirEntrada('Suspender acordo', 'Motivo da suspensão', (texto) =>
        avancar(acordo.id_acordo, 'definirStatusParalelo', { statusParalelo, justificativa: texto })
      );
      return;
    }
    avancar(acordo.id_acordo, 'definirStatusParalelo', { statusParalelo });
  });
  const editar = conteudo.querySelector('[data-editar]');
  if (editar) {
    editar.addEventListener('click', () => {
      document.getElementById('modal-cartao').hidden = true;
      abrirEdicao(cartaoAtual);
    });
  }
  conteudo
    .querySelector('[data-relatorio]')
    .addEventListener('click', () => abrirRelatorio());
}

// O comprovante e a justificativa sao texto livre: o modal evita `prompt()`, que
// o navegador bloqueia dentro do iframe do Apps Script.
let aoConfirmarEntrada = null;
// Parametros do sistema vindos do servidor (Administracao). O formulario nasce
// com eles: o valor fixo do HTML so vale enquanto o bootstrap nao responde.
let parametrosSistema = {};
let cartaoAtual = null;

function abrirEntrada(titulo, rotulo, aoConfirmar) {
  document.getElementById('titulo-entrada').textContent = titulo;
  document.getElementById('rotulo-entrada').textContent = rotulo;
  document.getElementById('valor-entrada').value = '';
  document.getElementById('erro-entrada').textContent = '';
  document.getElementById('modal-entrada').hidden = false;
  aoConfirmarEntrada = aoConfirmar;
}

function fecharEntrada() {
  document.getElementById('modal-entrada').hidden = true;
  aoConfirmarEntrada = null;
}

function confirmarPagamento(idAcordo, idParcela) {
  abrirEntrada('Confirmar pagamento', 'Referência do comprovante', (texto) =>
    avancar(idAcordo, 'registrarPagamento', { idParcela, comprovanteRef: texto })
  );
}

function renderizarRelatorio(dados) {
  const conteudo = document.getElementById('relatorio-conteudo');
  const colunas = (dados && dados.colunas) || [];
  const linhas = (dados && dados.linhas) || [];
  if (!linhas.length) {
    conteudo.textContent = 'Nenhum registro.';
    return;
  }
  const cabecalho = colunas.map((c) => `<th>${escaparHtml(c)}</th>`).join('');
  const corpo = linhas
    .map((linha) => `<tr>${colunas.map((c) => `<td>${escaparHtml(linha[c])}</td>`).join('')}</tr>`)
    .join('');
  conteudo.innerHTML = `<table class="tabela"><thead><tr>${cabecalho}</tr></thead><tbody>${corpo}</tbody></table>`;
}

function carregarRelatorio() {
  const tipo = document.getElementById('relatorio-tipo').value;
  document.getElementById('relatorio-conteudo').textContent = 'Carregando…';
  document.getElementById('relatorio-exportado').textContent = '';
  google.script.run
    .withSuccessHandler(renderizarRelatorio)
    .withFailureHandler((erro) => {
      document.getElementById('relatorio-conteudo').textContent =
        erro && erro.message ? erro.message : String(erro);
    })
    .relatorio(tipo);
}

function abrirRelatorio() {
  document.getElementById('modal-relatorio').hidden = false;
  carregarRelatorio();
}

function exportarRelatorio(formato) {
  const tipo = document.getElementById('relatorio-tipo').value;
  const alvo = document.getElementById('relatorio-exportado');
  alvo.textContent = 'Exportando…';
  google.script.run
    .withSuccessHandler((resposta) => {
      const endereco = urlSegura(resposta && resposta.url);
      alvo.innerHTML = endereco
        ? `Exportado: <a href="${escaparHtml(endereco)}" target="_blank" rel="noopener">${escaparHtml(resposta.nome)}</a>`
        : escaparHtml((resposta && resposta.nome) || 'exportado');
    })
    .withFailureHandler((erro) => {
      alvo.textContent = erro && erro.message ? erro.message : String(erro);
    })
    .exportarRelatorio(tipo, formato);
}

// ---------------------------------------------------------------- administracao

function mensagemAdmin(texto) {
  document.getElementById('admin-mensagem').textContent = texto || '';
}

function renderizarParametros(lista) {
  const alvo = document.getElementById('admin-parametros');
  alvo.innerHTML = (lista || [])
    .map(
      (p) => `<label class="campo">${escaparHtml(p.descricao || p.chave)}
        <input data-parametro="${escaparHtml(p.chave)}" value="${escaparHtml(String(p.valor).replace('.', ','))}">
        <small>${escaparHtml(p.minimo)} a ${escaparHtml(p.maximo)}</small></label>`
    )
    .join('');
}

function renderizarUsuarios(lista) {
  const linhas = (lista || [])
    .map(
      (u) =>
        `<tr><td>${escaparHtml(u.email)}</td><td>${escaparHtml(u.nome)}</td>` +
        `<td>${escaparHtml(u.papel)}</td><td>${escaparHtml(u.ativo)}</td></tr>`
    )
    .join('');
  document.getElementById('admin-usuarios').innerHTML =
    `<table class="tabela"><thead><tr><th>E-mail</th><th>Nome</th><th>Papel</th><th>Ativo</th></tr></thead>` +
    `<tbody>${linhas}</tbody></table>`;
}

function falhaAdmin(erro) {
  mensagemAdmin(erro && erro.message ? erro.message : String(erro));
}

function abrirAdmin() {
  mensagemAdmin('');
  document.getElementById('modal-admin').hidden = false;
  google.script.run.withSuccessHandler(renderizarParametros).withFailureHandler(falhaAdmin).listarParametros();
  google.script.run.withSuccessHandler(renderizarUsuarios).withFailureHandler(falhaAdmin).listarAutorizados();
  google.script.run.withSuccessHandler(renderizarCadastro).withFailureHandler(falhaAdmin).statusCadastro();
}

function salvarParametros() {
  const mudancas = {};
  for (const input of document.querySelectorAll('[data-parametro]')) {
    mudancas[input.dataset.parametro] = input.value.trim();
  }
  google.script.run
    .withSuccessHandler((lista) => {
      renderizarParametros(lista);
      mensagemAdmin('Parâmetros salvos.');
    })
    .withFailureHandler(falhaAdmin)
    .definirParametros(mudancas);
}

function renderizarCelulas(resposta) {
  const celulas = (resposta && resposta.celulas) || [];
  const alvo = document.getElementById('admin-celulas');
  if (!celulas.length) {
    alvo.textContent = 'Nenhuma célula corrompida.';
    return;
  }
  const linhas = celulas
    .map(
      (c) =>
        `<tr><td>${escaparHtml(c.aba)}</td><td>${escaparHtml(c.id)}</td><td>${escaparHtml(c.coluna)}</td>` +
        `<td>${escaparHtml(c.valor_lido)}</td><td>${escaparHtml(c.texto_original)}</td></tr>`
    )
    .join('');
  alvo.innerHTML =
    `<p>${resposta.aplicado ? 'Reparadas' : 'A reparar'}: ${celulas.length}</p>` +
    '<table class="tabela"><thead><tr><th>Aba</th><th>Registro</th><th>Campo</th><th>Lido</th><th>Original</th></tr></thead>' +
    `<tbody>${linhas}</tbody></table>`;
}

function renderizarCadastro(status) {
  const alvo = document.getElementById('cadastro-status');
  if (!alvo) return;
  alvo.textContent = status && status.configurada
    ? `Acesso configurado (usuário ${status.usuario}). O CPF é buscado pela inscrição quando o formulário vem sem CPF.`
    : 'Acesso ainda não configurado: sem ele, o CPF precisa ser digitado no formulário.';
}

function salvarCredencialCadastro() {
  const usuario = document.getElementById('cadastro-usuario');
  const senha = document.getElementById('cadastro-senha');
  google.script.run.withSuccessHandler((status) => {
    senha.value = '';
    renderizarCadastro(status);
    mensagemAdmin('Acesso ao Cadastro da Advocacia gravado.');
  }).withFailureHandler(falhaAdmin).definirCredencialCadastro(usuario.value.trim(), senha.value);
}

function buscarNoCadastro() {
  const oab = document.querySelector('[name=oab]');
  const saida = document.getElementById('cadastro-resultado');
  saida.textContent = 'Consultando o Cadastro da Advocacia...';
  google.script.run.withSuccessHandler((r) => {
    saida.textContent = r && r.cpfMascarado
      ? `${r.nome} — ${r.situacao} — CPF ${r.cpfMascarado} (será gravado pelo servidor ao salvar)`
      : 'Não localizado.';
  }).withFailureHandler((erro) => {
    saida.textContent = erro && erro.message ? erro.message : String(erro);
  }).consultarCadastro(oab.value);
}

function repararCelulas(aplicar) {
  google.script.run.withSuccessHandler(renderizarCelulas).withFailureHandler(falhaAdmin).repararCelulas(aplicar);
}

function salvarUsuario() {
  const usuario = {
    email: document.getElementById('usuario-email').value.trim(),
    nome: document.getElementById('usuario-nome').value.trim(),
    papel: document.getElementById('usuario-papel').value,
    ativo: document.getElementById('usuario-ativo').value
  };
  google.script.run
    .withSuccessHandler((lista) => {
      renderizarUsuarios(lista);
      mensagemAdmin(`Usuário ${usuario.email} gravado.`);
    })
    .withFailureHandler(falhaAdmin)
    .definirAutorizado(usuario);
}

function avancar(idAcordo, acao, parametros, abrirDetalhes = true) {
  if (movimentoPendente || filaMovimentos.size) return;
  movimentoPendente = true;
  const mensagem = document.getElementById('mensagem');
  mensagem.textContent = '';
  google.script.run
    .withSuccessHandler(() => {
      movimentoPendente = false;
      if (abrirDetalhes) abrirCartao(idAcordo);
      recarregarBoard();
    })
    .withFailureHandler((erro) => {
      movimentoPendente = false;
      mensagem.textContent = erro && erro.message ? erro.message : String(erro);
      if (abrirDetalhes) abrirCartao(idAcordo);
    })
    .executarAcao({ idAcordo, acao, parametros: parametros || {} });
}

function marcarProtocolo(idAcordo, idProcesso) {
  const mensagem = document.getElementById('mensagem');
  mensagem.textContent = '';
  google.script.run
    .withSuccessHandler(() => {
      abrirCartao(idAcordo);
      recarregarBoard();
    })
    .withFailureHandler((erro) => {
      mensagem.textContent = erro && erro.message ? erro.message : String(erro);
    })
    .marcarProtocolo(idAcordo, idProcesso);
}

// 1.0.20: abre a minuta pelo servidor. A janela e aberta ja no clique (senao o
// navegador bloqueia o pop-up depois da espera) e recebe o endereco que o
// servidor devolver: o original, o restaurado da lixeira ou o reconstituido.
function abrirArquivoConferido(evento, link, idAcordo) {
  evento.preventDefault();
  if (link.dataset.ocupado === 'sim') return;
  link.dataset.ocupado = 'sim';
  const aviso = document.getElementById('aviso-arquivos');
  if (aviso) aviso.textContent = 'Conferindo o arquivo no Drive (se tiver sido excluído, o Gerador recria em até 1 minuto)…';
  let janela = null;
  try {
    janela = window.open('', '_blank');
    if (janela) janela.document.write('<p style="font-family:sans-serif">Abrindo o documento do acordo…</p>');
  } catch (erro) {
    janela = null;
  }
  google.script.run
    .withSuccessHandler((resposta) => {
      link.dataset.ocupado = '';
      const endereco = urlSegura(resposta && resposta.url);
      if (aviso) aviso.textContent = (resposta && resposta.aviso) || '';
      if (!endereco) {
        if (janela) janela.close();
        if (aviso) aviso.textContent = 'O servidor não devolveu um endereço válido.';
        return;
      }
      link.href = endereco;
      if (janela) janela.location.href = endereco;
      else if (aviso) aviso.textContent += ' Clique em "abrir" de novo para ver o arquivo.';
      // Restaurado ou reconstituido: o cartao relido mostra os links novos.
      if (resposta.como !== 'original') {
        const texto = aviso ? aviso.textContent : '';
        google.script.run
          .withSuccessHandler((dados) => {
            renderizarCartao(dados);
            const novo = document.getElementById('aviso-arquivos');
            if (novo) novo.textContent = texto;
          })
          .getAcordo(idAcordo);
      }
    })
    .withFailureHandler((erro) => {
      link.dataset.ocupado = '';
      if (janela) janela.close();
      if (aviso) aviso.textContent = `Não foi possível abrir: ${erro && erro.message ? erro.message : String(erro)}`;
    })
    .abrirArquivoAcordo(link.dataset.arquivo);
}

function abrirCartao(idAcordo) {
  document.getElementById('modal-cartao').hidden = false;
  google.script.run
    .withSuccessHandler(renderizarCartao)
    .withFailureHandler((erro) => {
      document.getElementById('mensagem').textContent = erro && erro.message ? erro.message : String(erro);
    })
    .getAcordo(idAcordo);
}

function recarregarBoard(aoAtualizar = () => {}, aoFalhar = () => {}) {
  const revisao = ++revisaoQuadro;
  google.script.run
    .withSuccessHandler((dados) => {
      if (revisao !== revisaoQuadro) return;
      montarBoard(dados.acordos || []);
      aoAtualizar();
    })
    .withFailureHandler(aoFalhar)
    .getBootstrapData();
}

export function iniciar() {
  try {
    montarInterface();
  } catch (erro) {
    // Falha silenciosa era o pior defeito possivel aqui: a tela ficava azul e
    // vazia, sem dizer nada. Agora o erro aparece na tela.
    avisarFalhaNaTela(erro);
  }
}

function avisarFalhaNaTela(erro) {
  const alvo = document.getElementById('mensagem');
  if (!alvo) return;
  const texto = erro && erro.message ? erro.message : String(erro);
  alvo.textContent = `Falha ao carregar a interface: ${texto}`;
  alvo.style.color = '#fff';
  alvo.style.background = 'rgba(174, 46, 36, 0.9)';
  alvo.style.padding = '8px 12px';
  alvo.style.borderRadius = '4px';
  registrarErroNaBase(`interface: ${texto}`);
}

// Manda o erro para o acervo, onde ele pode ser lido. Sem isso, falha de
// carregamento nao deixa rastro e o defeito fica invisivel para quem desenvolve.
function registrarErroNaBase(mensagem) {
  try {
    google.script.run.registrarErroCliente(String(mensagem));
  } catch (erro) {
    // se nem isso funciona, nao ha o que fazer alem do aviso na tela
  }
}

// Registro de apoio: deixa no acervo a prova de que a tela carregou e o que ela
// montou. E o que permite conferir a interface sem depender de olhar para ela.
function registrarCargaOk(dados) {
  try {
    google.script.run.registrarCargaOk(dados);
  } catch (erro) {
    // registro de apoio nao pode interferir no uso do app
  }
}

function montarInterface() {
  const mensagem = document.getElementById('erro-form');
  const falha = (erro) => {
    const texto = erro && erro.message ? erro.message : String(erro);
    document.getElementById('mensagem').textContent = texto;
    registrarErroNaBase(`bootstrap: ${texto}`);
  };

  montarExercicios();
  montarCondicoes();
  document.querySelector('[name=dataEnvio]').value = hojeIso();

  // Modais de entrada (comprovante e justificativa) e de relatorio.
  const confirmarEntrada = document.getElementById('confirmar-entrada');
  if (confirmarEntrada) {
    confirmarEntrada.addEventListener('click', () => {
      const texto = document.getElementById('valor-entrada').value.trim();
      if (!texto) {
        document.getElementById('erro-entrada').textContent =
          'Este campo e obrigatorio para registrar a acao.';
        return;
      }
      const acao = aoConfirmarEntrada;
      fecharEntrada();
      if (acao) acao(texto);
    });
  }
  document
    .querySelectorAll('[data-fechar-entrada]')
    .forEach((elemento) => elemento.addEventListener('click', fecharEntrada));
  document.querySelectorAll('[data-fechar-relatorio]').forEach((elemento) =>
    elemento.addEventListener('click', () => {
      document.getElementById('modal-relatorio').hidden = true;
    })
  );

  document.getElementById('novo-acordo').addEventListener('click', abrirModal);
  document.getElementById('abrir-relatorios').addEventListener('click', abrirRelatorio);
  document.getElementById('relatorio-tipo').addEventListener('change', carregarRelatorio);
  document
    .querySelectorAll('[data-exportar]')
    .forEach((botao) => botao.addEventListener('click', () => exportarRelatorio(botao.dataset.exportar)));
  document.getElementById('abrir-admin').addEventListener('click', abrirAdmin);
  document.getElementById('salvar-parametros').addEventListener('click', salvarParametros);
  document.getElementById('salvar-usuario').addEventListener('click', salvarUsuario);
  document.getElementById('conferir-celulas').addEventListener('click', () => repararCelulas(false));
  document.getElementById('reparar-celulas').addEventListener('click', () => repararCelulas(true));
  document.getElementById('salvar-cadastro').addEventListener('click', salvarCredencialCadastro);
  document.getElementById('buscar-cadastro').addEventListener('click', buscarNoCadastro);
  document.getElementById('emitir-peticao').addEventListener('click', emitirPeticaoAberta);
  document.querySelectorAll('[data-fechar-peticao]').forEach((elemento) =>
    elemento.addEventListener('click', () => {
      document.getElementById('modal-peticao').hidden = true;
    })
  );
  document.querySelectorAll('[data-fechar-admin]').forEach((elemento) =>
    elemento.addEventListener('click', () => {
      document.getElementById('modal-admin').hidden = true;
    })
  );
  for (const elemento of document.querySelectorAll('[data-fechar]')) {
    elemento.addEventListener('click', fecharModal);
  }
  for (const elemento of document.querySelectorAll('[data-fechar-cartao]')) {
    elemento.addEventListener('click', () => {
      document.getElementById('modal-cartao').hidden = true;
    });
  }
  for (const input of document.querySelectorAll('.cnj')) {
    input.addEventListener('blur', () => {
      if (input.value) input.value = formatarCnj(input.value);
    });
  }
  document.querySelector('[name=whatsapp]').addEventListener('blur', (evento) => {
    if (evento.target.value) evento.target.value = formatarWhatsapp(evento.target.value);
  });
  for (const nome of ['valorPrincipal', 'valorCdaOriginal']) {
    document.querySelector(`[name=${nome}]`).addEventListener('blur', (evento) => {
      if (evento.target.value) evento.target.value = formatarMoeda(converterMoeda(evento.target.value));
    });
  }
  // Ouvinte unico: marcar o campo como manual ANTES de recalcular, senao o
  // proprio recalculo sobrescreve o valor que o operador acabou de digitar.
  document.getElementById('acordo').addEventListener('input', (evento) => {
    const nome = evento.target.name;
    if (nome === 'valorHonorarios' || nome === 'valorCustas') {
      evento.target.dataset.manual = '1';
    }
    atualizarResumo();
  });
  for (const nome of ['valorHonorarios', 'valorCustas']) {
    const input = document.querySelector(`[name=${nome}]`);
    input.addEventListener('blur', () => {
      if (input.value.trim()) input.value = formatarMoeda(converterMoeda(input.value));
    });
  }
  atualizarResumo();

  // 1.0.17: trava de envio. O salvar leva segundos; sem ela, o segundo clique gravava outro acordo
  // (pares ACO-00189/190, 191/192, 194/195 e o teste ACO-00196/197 de 29/11/2026).
  let salvando = false;
  const botaoSalvar = document.querySelector('#acordo button[type=submit]');
  const liberar = () => {
    salvando = false;
    botaoSalvar.disabled = false;
    botaoSalvar.textContent = 'Calcular e salvar';
  };
  document.getElementById('acordo').addEventListener('submit', (evento) => {
    evento.preventDefault();
    if (salvando) return;
    if (!validarFormulario()) return;
    salvando = true;
    botaoSalvar.disabled = true;
    botaoSalvar.textContent = 'Salvando…';
    mensagem.textContent = '';
    google.script.run
      .withSuccessHandler((resposta) => {
        liberar();
        mostrarPlano(resposta.calculado.plano);
        const { erros, alertas } = resposta.calculado.validacao;
        mensagem.textContent = [...erros, ...alertas].join(' | ');
        // Com erro bloqueante o servidor nao grava nada: o formulario fica
        // aberto para correcao, sem acordo orfao no quadro.
        if (resposta.salvo !== false && !erros.length) {
          // Salvar nao gera documento: quem gera e a primeira etapa do fluxo.
          // Sem fechar o formulario, atualizar o quadro e abrir o cartao, o
          // operador salvava e nao tinha como seguir (foi o caso do ACO-00031).
          document.getElementById('mensagem').textContent =
            `Acordo ${resposta.id_acordo} salvo (versão ${resposta.versao}). ` +
            'Confira e copie a proposta no cartão. Após a aceitação, marque "Rascunho" para gerar o Word e o PDF.' +
            (resposta.avisoRascunho ? ` ${resposta.avisoRascunho}` : '');
          fecharModal();
          recarregarBoard();
          abrirCartao(resposta.id_acordo);
        }
      })
      .withFailureHandler((erro) => {
        liberar();
        // Recusa do servidor (ex.: JUSTIFICATIVA_OBRIGATORIA) aparece dentro do formulario, onde a pessoa esta.
        mensagem.textContent = erro && erro.message ? erro.message : String(erro);
        falha(erro);
      })
      .salvarAcordo(lerFormulario());
  });

  google.script.run
    .withSuccessHandler((dados) => {
      // Cada pedaco em seu proprio try: falha em um nao pode apagar o outro. E
      // excecao aqui dentro e engolida pelo google.script.run, entao ela precisa
      // ser capturada e registrada, senao o defeito fica invisivel.
      try {
        const usuario = (dados && dados.usuario) || {};
        document.getElementById('usuario').textContent = usuario.nome
          ? `${usuario.nome} (${usuario.papel || ''})`
          : '';
        document.getElementById('abrir-admin').hidden = usuario.papel !== 'administrador';
        parametrosSistema = (dados && dados.parametros) || {};
        aplicarParametrosAoFormulario();
        atualizarResumo();
      } catch (erro) {
        registrarErroNaBase(`usuario: ${erro && erro.message ? erro.message : erro}`);
      }
      try {
        montarBoard((dados && dados.acordos) || []);
      } catch (erro) {
        avisarFalhaNaTela(erro);
      }
      if (!dados) registrarErroNaBase('bootstrap nao devolveu dados para a interface');
      if (dados && !dados.usuario) {
        registrarErroNaBase(`bootstrap sem usuario: ${JSON.stringify(Object.keys(dados))}`);
      }
      registrarCargaOk({
        acordosRecebidos: ((dados && dados.acordos) || []).length,
        colunas: document.querySelectorAll('#board .coluna').length,
        cartoes: document.querySelectorAll('#board .cartao').length
      });
      try {
        abrirPedidoDaUrl();
      } catch (erro) {
        registrarErroNaBase(`pedido da central: ${erro && erro.message ? erro.message : erro}`);
      }
    })
    .withFailureHandler(falha)
    .getBootstrapData();
}

document.addEventListener('DOMContentLoaded', () => iniciar());

// Rede de seguranca para erro que escapou do iniciar(): melhor uma mensagem na
// tela do que a pagina em branco sem explicacao.
window.addEventListener('error', (evento) => {
  const alvo = document.getElementById('mensagem');
  if (alvo && !alvo.textContent) {
    alvo.textContent = `Erro na interface: ${evento.message}`;
  }
  registrarErroNaBase(`window: ${evento.message}`);
});
