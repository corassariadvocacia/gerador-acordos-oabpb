// Preenchimento do acordo a partir da analise da Central (1.0.17, 29/11/2026). Funcoes puras:
// recebem caso.json, aceite.json e o registro do Cadastro; devolvem os campos do formulario e
// os avisos do que ficou para a operadora completar. Valores da analise em centavos; o
// formulario trabalha em reais.

// Codigo de origem do CNJ na Justica Federal da Paraiba -> sigla da subsecao usada pelo modelo.
// So os dois codigos conferidos no acervo; outro codigo vira aviso, nunca palpite.
export const SUBSECAO_POR_ORIGEM = { '8200': 'JP', '8201': 'CG' };

const so = (v) => String(v == null ? '' : v);
const digitos = (v) => so(v).replace(/\D/g, '');
const reais = (centavos) => Math.round(Number(centavos) || 0) / 100;

export function formatarCnjPrefill(valor) {
  const d = digitos(valor);
  if (d.length !== 20) return so(valor).trim();
  return `${d.slice(0, 7)}-${d.slice(7, 9)}.${d.slice(9, 13)}.${d.slice(13, 14)}.${d.slice(14, 16)}.${d.slice(16)}`;
}

export function anosParaPrefill(escolhas) {
  const anos = new Set();
  for (const e of escolhas || []) for (const a of (e.opcao && e.opcao.anos) || []) anos.add(Number(a));
  return [...anos].filter(Boolean).sort((a, b) => a - b);
}

function escapar(texto) {
  return so(texto).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// "0984423-13.2026.4.05.8201 (10ª Vara Federal PB)" nos resumos do PJe gravados pela analise.
export function varaDoProcesso(caso, processo) {
  const fontes = [];
  const cruz = (caso && caso.cruzamento) || {};
  if (cruz.pje && cruz.pje.resumo) fontes.push(cruz.pje.resumo);
  for (const e of (caso && caso.execucoes) || []) if (e.pje && e.pje.resumo) fontes.push(e.pje.resumo);
  const re = new RegExp(escapar(processo) + '\\s*\\((\\d{1,2})\\s*[ªºa]?\\s*Vara', 'i');
  for (const f of fontes) {
    const m = so(f).match(re);
    if (m) return m[1];
  }
  return '';
}

export function desfechoDaOpcao(opcao) {
  if (!opcao) return '';
  if (opcao.meio === 'cartao') return 'adimplemento_cartao';
  return Number(opcao.parcelas) > 1 ? 'parcelamento_boletos' : 'pagamento_boleto_unico';
}

export function montarCamposAcordo({ pedido, caso, aceite, cadastro }) {
  const avisos = [];
  const escolhas = (aceite && aceite.escolhas) || [];
  if (!escolhas.length) throw new Error('ACEITE_VAZIO: o aceite não traz a opção escolhida');
  if (escolhas.length > 2) {
    avisos.push('A análise tem mais de duas execuções; o acordo do Gerador comporta duas. Fale com o Procurador antes de salvar.');
  }
  const ref = escolhas[0].opcao;
  const processos = escolhas.slice(0, 2).map((e) => formatarCnjPrefill(e.processo));
  const origem = digitos(escolhas[0].processo).slice(-4);
  let subsecao = SUBSECAO_POR_ORIGEM[origem] || '';
  if (!subsecao) avisos.push(`Subseção não identificada pelo número do processo (origem ${origem}): preencha.`);
  const varas = [...new Set(escolhas.slice(0, 2).map((e) => varaDoProcesso(caso, e.processo)).filter(Boolean))];
  let vara = varas[0] || '';
  if (!vara) avisos.push('Vara não identificada na análise: confira no PJe e preencha.');
  if (varas.length > 1) avisos.push(`As execuções estão em varas diferentes (${varas.join(' e ')}): confira.`);
  if (escolhas.length > 1 && new Set(escolhas.slice(0, 2).map((e) => digitos(e.processo).slice(-4))).size > 1) {
    avisos.push('As execuções são de subseções diferentes: confira o endereçamento.');
  }
  const soma = (campo) => escolhas.slice(0, 2).reduce((s, e) => s + (Number(e.opcao[campo]) || 0), 0);
  const nome = so(cadastro && cadastro.nome).trim();
  if (!nome) avisos.push('Nome completo não veio do Cadastro: preencha como está na carteira da OAB.');
  const endereco = so(cadastro && cadastro.endereco).trim();
  if (!endereco) avisos.push('Endereço completo do executado não veio do Cadastro: preencha (vai na qualificação da petição).');
  const meio = ref.meio === 'cartao' ? 'cartao' : 'boleto';
  const vencimento = so(aceite.vencimento).slice(0, 10);
  const campos = {
    nomeExecutado: nome ? nome.toUpperCase() : so(caso && caso.nome).toUpperCase(),
    oab: so(pedido.inscricao),
    whatsapp: so(cadastro && cadastro.telefone),
    enderecoExecutado: endereco,
    emailExecutado: so(cadastro && cadastro.email),
    processo1: processos[0] || '',
    processo2: processos[1] || '',
    vara,
    subsecao,
    valorPrincipal: reais(soma('total')),
    percentualHonorarios: 10,
    valorHonorarios: reais(soma('honorarios')),
    valorCustas: reais(soma('custas')),
    exercicios: anosParaPrefill(escolhas.slice(0, 2)),
    desfecho: desfechoDaOpcao(ref),
    principal: { meio, parcelas: Number(ref.parcelas) || 1, primeiroVencimento: vencimento },
    taxas: { meio, parcelas: 1, primeiroVencimento: vencimento },
    resumoAceite: so(aceite.resumo)
  };
  if (!campos.exercicios.length) avisos.push('Exercícios não identificados na análise: marque-os.');
  if (ref.condicao) avisos.push('Condição da opção: ' + ref.condicao + '.');
  return { campos, avisos };
}

const ROTULOS = {
  nomeExecutado: 'nome', oab: 'inscrição', processos: 'processos', valorPrincipal: 'valor principal',
  valorHonorarios: 'honorários', valorCustas: 'custas', exercicios: 'exercícios', desfecho: 'assunto do fecho',
  meio: 'meio de pagamento', parcelas: 'parcelas', primeiroVencimento: 'primeiro vencimento',
  meioTaxas: 'meio das taxas', parcelasTaxas: 'parcelas das taxas', vencimentoTaxas: 'vencimento das taxas'
};

// Compara o que vai ser gravado (lerFormulario) com o preenchimento da analise. Devolve os rotulos alterados.
export function compararComAnalise(base, dados) {
  const mudou = [];
  const dinheiro = (a, b) => Math.abs((Number(a) || 0) - (Number(b) || 0)) >= 0.005;
  const texto = (a, b) => so(a).trim().toUpperCase() !== so(b).trim().toUpperCase();
  if (texto(base.nomeExecutado, dados.nomeExecutado)) mudou.push('nomeExecutado');
  if (texto(base.oab, dados.oab)) mudou.push('oab');
  const procBase = [base.processo1, base.processo2].filter(Boolean).map(digitos).sort().join(',');
  const procDados = (dados.processos || []).map(digitos).filter(Boolean).sort().join(',');
  if (procBase !== procDados) mudou.push('processos');
  if (dinheiro(base.valorPrincipal, dados.valorPrincipal)) mudou.push('valorPrincipal');
  if (dinheiro(base.valorHonorarios, dados.valorHonorariosInformado)) mudou.push('valorHonorarios');
  if (dinheiro(base.valorCustas, dados.valorCustasInformado)) mudou.push('valorCustas');
  const anosBase = [...base.exercicios].sort().join(',');
  const anosDados = (dados.exercicios || []).map((e) => Number(e.ano)).sort().join(',');
  if (anosBase !== anosDados) mudou.push('exercicios');
  if (so(base.desfecho) !== so(dados.desfecho)) mudou.push('desfecho');
  const p = dados.principal || {};
  if (so(base.principal.meio) !== so(p.meio)) mudou.push('meio');
  if (Number(base.principal.parcelas) !== Number(p.parcelas)) mudou.push('parcelas');
  if (so(base.principal.primeiroVencimento) !== so(p.primeiroVencimento).slice(0, 10)) mudou.push('primeiroVencimento');
  const t = dados.taxas || {};
  if (!t.naoSeAplica) {
    if (so(base.taxas.meio) !== so(t.meio)) mudou.push('meioTaxas');
    if (Number(base.taxas.parcelas) !== Number(t.parcelas)) mudou.push('parcelasTaxas');
    if (so(base.taxas.primeiroVencimento) !== so(t.primeiroVencimento).slice(0, 10)) mudou.push('vencimentoTaxas');
  } else {
    mudou.push('meioTaxas');
  }
  return mudou.map((c) => ROTULOS[c] || c);
}
