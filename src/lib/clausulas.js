import { formatarBRL, valorPorExtenso } from './dinheiro.js';
import { formatarDataBr } from './data.js';
import { montarPlanoAcordo } from './planoPagamento.js';

const ROTULOS_MEIO = {
  boleto: 'boleto bancário',
  cartao: 'cartão de crédito',
  pix: 'PIX'
};

export function rotuloMeio(meio) {
  return ROTULOS_MEIO[meio] || meio;
}

const NUMERAIS = [
  'zero', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove',
  'dez', 'onze', 'doze', 'treze', 'quatorze', 'quinze', 'dezesseis', 'dezessete',
  'dezoito', 'dezenove', 'vinte'
];

function numeroEmPalavras(quantidade) {
  if (quantidade === 1) return 'uma';
  if (quantidade === 2) return 'duas';
  return NUMERAIS[quantidade] || String(quantidade);
}

// ANUIDADES NO TEXTO DO ACORDO (06/11/2026). O formulário envia só os anos marcados ({ ano }), sem
// rótulo de bloco; a Cláusula Primeira usava apenas o rótulo e, sem ele, saía o genérico "anuidades
// inadimplidas" — os exercícios negociados não apareciam no documento. Agora a descrição é montada
// a partir dos anos: consecutivos (3 ou mais) viram intervalo, os demais são listados, e o artigo
// concorda com o número ("à anuidade de 2021" / "às anuidades de 2020 a 2024"). Rótulo explícito
// do bloco, quando existir, continua prevalecendo (acordos antigos e blocos descritos à mão).
export function descreverExercicios(anos) {
  const lista = [...new Set((anos || []).map(Number).filter((a) => Number.isInteger(a) && a > 0))]
    .sort((a, b) => a - b);
  if (!lista.length) return '';
  const faixas = [];
  for (const ano of lista) {
    const ultima = faixas[faixas.length - 1];
    if (ultima && ano === ultima.fim + 1) ultima.fim = ano;
    else faixas.push({ inicio: ano, fim: ano });
  }
  const itens = [];
  for (const { inicio, fim } of faixas) {
    if (fim - inicio >= 2) itens.push(`${inicio} a ${fim}`);
    else for (let ano = inicio; ano <= fim; ano++) itens.push(String(ano));
  }
  const enumeracao = itens.length === 1
    ? itens[0]
    : `${itens.slice(0, -1).join(', ')} e ${itens[itens.length - 1]}`;
  return lista.length === 1 ? `anuidade de ${enumeracao}` : `anuidades de ${enumeracao}`;
}

// "às anuidades de 2020 a 2024" | "à anuidade de 2021" | "às <rótulo>" | "às anuidades inadimplidas"
function referenciaDoBloco(rotulo, anos) {
  if (String(rotulo || '').trim()) return `às ${String(rotulo).trim()}`;
  const descricao = descreverExercicios(anos);
  if (!descricao) return 'às anuidades inadimplidas';
  return descricao.startsWith('anuidade de') ? `à ${descricao}` : `às ${descricao}`;
}

export function clausulaPrimeira(acordo) {
  const rotulos = new Map();
  const anosPorBloco = new Map();
  for (const exercicio of acordo.exercicios || []) {
    const chave = exercicio.bloco || 1;
    if (!rotulos.has(chave) || (!rotulos.get(chave) && exercicio.rotulo)) rotulos.set(chave, exercicio.rotulo || '');
    if (!anosPorBloco.has(chave)) anosPorBloco.set(chave, []);
    anosPorBloco.get(chave).push(exercicio.ano);
  }
  const valoresDeBloco = new Map();
  for (const condicao of acordo.condicoes || []) {
    if (condicao.tipo !== 'principal') continue;
    const chave = condicao.bloco || 1;
    valoresDeBloco.set(chave, (valoresDeBloco.get(chave) || 0) + Number(condicao.valor || 0));
  }
  const blocos = [...new Set([...rotulos.keys(), ...valoresDeBloco.keys()])].sort();
  const cabecalho = `CLÁUSULA PRIMEIRA: O(A) EXECUTADO(A) ${acordo.nomeExecutado}, confessa, reconhece e declara como líquida, certa e exigível `;

  // Com mais de um bloco, cada divida e confessada separadamente, com o seu
  // proprio valor e extenso, como nos acordos do acervo em que o debito
  // regular convive com a quebra de acordo anterior.
  if (blocos.length > 1) {
    return blocos
      .map((bloco, indice) => {
        const valor = valoresDeBloco.get(bloco) || 0;
        const temDescricao = Boolean(rotulos.get(bloco)) || (anosPorBloco.get(bloco) || []).length > 0;
        const referencia = temDescricao
          ? referenciaDoBloco(rotulos.get(bloco), anosPorBloco.get(bloco))
          : `às anuidades do bloco ${bloco}`;
        const abertura =
          indice === 0
            ? `${cabecalho}a dívida executada no valor de `
            : ' De igual modo, confessa, reconhece e declara como líquida, certa e exigível a dívida no valor de ';
        const fecho =
          indice === 0
            ? `, correspondente a parte do objeto do processo de execução em epígrafe, referente ${referencia}, conforme Certidão de Dívida Ativa acostada aos autos.`
            : `, também integrante do objeto da presente execução, referente ${referencia}.`;
        return `${abertura}${formatarBRL(valor)} (${valorPorExtenso(valor)})${fecho}`;
      })
      .join('');
  }

  const blocoUnico = blocos[0] || 1;
  const referencia = referenciaDoBloco(rotulos.get(blocoUnico), anosPorBloco.get(blocoUnico));
  return (
    `${cabecalho}no valor total de ` +
    `${formatarBRL(acordo.valorPrincipal)} (${valorPorExtenso(acordo.valorPrincipal)}), ` +
    `objeto do processo de execução em epígrafe, referente ${referencia}, conforme ` +
    `Certidão de Dívida Ativa acostada aos autos.`
  );
}

function diaDoMes(dataIso) {
  return String(dataIso).slice(8, 10);
}

function descreverCondicao(item) {
  const { condicao, parcelas } = item;
  const partes = [];
  if (condicao.tipo === 'honorarios') {
    partes.push('a título de honorários advocatícios');
  } else if (condicao.tipo === 'custas') {
    partes.push('a título de custas e despesas processuais');
  } else if (condicao.tipo === 'taxas') {
    partes.push('referente a honorários advocatícios e custas/despesas processuais, em operação apartada');
  } else if (condicao.bloco) {
    partes.push(`referente ao bloco ${condicao.bloco}`);
  }
  const qualificacao = partes.length ? ` ${partes.join(' ')}` : '';
  const quantidade = parcelas.filter((p) => p.tipoParcela === 'parcela').length;
  const primeira = parcelas.find((p) => p.tipoParcela === 'parcela');
  const entrada = parcelas.find((p) => p.tipoParcela === 'entrada');
  const abertura = `${formatarBRL(condicao.valor)}${qualificacao}`;
  const descricaoEntrada = entrada
    ? `, com entrada de ${formatarBRL(entrada.valor)} por meio de ${rotuloMeio(condicao.meio)}, com vencimento em ${formatarDataBr(entrada.vencimento)}`
    : '';
  if (!primeira) return abertura + descricaoEntrada;

  if (quantidade === 1) {
    return (
      `${abertura}${descricaoEntrada}, ${entrada ? `e saldo de ${formatarBRL(primeira.valor)} ` : ''}em parcela única por meio de ` +
      `${rotuloMeio(condicao.meio)}, com vencimento em ${formatarDataBr(primeira.vencimento)}`
    );
  }
  const ultima = parcelas[parcelas.length - 1];
  const ajuste = ultima.valor !== primeira.valor
    ? `, sendo a última de ${formatarBRL(ultima.valor)}, com vencimento em ${formatarDataBr(ultima.vencimento)}`
    : '';
  return (
    `${abertura}${descricaoEntrada}, ${entrada ? 'e saldo ' : ''}em ${quantidade} ` +
    `(${numeroEmPalavras(quantidade)}) parcelas mensais e sucessivas de ` +
    `${formatarBRL(primeira.valor)} cada, por meio de ${rotuloMeio(condicao.meio)}, ` +
    `com vencimento no dia ${diaDoMes(primeira.vencimento)} de cada mês, ` +
    `iniciando-se em ${formatarDataBr(primeira.vencimento)}${ajuste}`
  );
}

// Honorarios e custas saem normalmente no mesmo boleto apartado, em uma unica
// frase, como na calculadora do escritorio ("Boleto 02 - taxas") e nos acordos
// assinados do acervo.
function descreverTaxas(condicoes) {
  const total = condicoes.reduce((soma, c) => soma + Number(c.valor || 0), 0);
  const primeira = condicoes[0];
  const vencimento = primeira.primeiroVencimento;
  const rotulo =
    primeira.meio === 'boleto'
      ? 'boleto bancário único e apartado'
      : `operação apartada em ${rotuloMeio(primeira.meio)}`;
  return (
    `${formatarBRL(total)} (${valorPorExtenso(total)}), referente a honorários advocatícios ` +
    `e custas/despesas processuais, por meio de ${rotulo}, com vencimento em ` +
    `${formatarDataBr(vencimento)}`
  );
}

export function clausulaSegunda(acordo) {
  const plano = montarPlanoAcordo(acordo.condicoes || []);
  const ordem = { boleto: 1, cartao: 2, pix: 3 };
  const peso = { principal: 1, taxas: 2, honorarios: 2, custas: 3 };
  const itens = [...plano.condicoes].sort((a, b) => {
    const porMeio = (ordem[a.condicao.meio] || 9) - (ordem[b.condicao.meio] || 9);
    if (porMeio !== 0) return porMeio;
    return (peso[a.condicao.tipo] || 9) - (peso[b.condicao.tipo] || 9);
  });

  // Agrupa honorarios e custas que saem no mesmo meio e vencimento em uma unica
  // frase, como no acervo.
  const descricoes = [];
  for (let i = 0; i < itens.length; i += 1) {
    const atual = itens[i];
    if (atual.condicao.tipo === 'taxas' && atual.parcelas.length === 1 && !atual.condicao.temEntrada) {
      descricoes.push(descreverTaxas([atual.condicao]));
      continue;
    }
    if ((atual.condicao.tipo === 'honorarios' || atual.condicao.tipo === 'custas') &&
        atual.parcelas.length === 1 && !atual.condicao.temEntrada) {
      const grupo = [atual];
      let j = i + 1;
      while (
        j < itens.length &&
        (itens[j].condicao.tipo === 'honorarios' || itens[j].condicao.tipo === 'custas') &&
        itens[j].parcelas.length === 1 && !itens[j].condicao.temEntrada &&
        itens[j].condicao.meio === atual.condicao.meio &&
        itens[j].condicao.primeiroVencimento === atual.condicao.primeiroVencimento
      ) {
        grupo.push(itens[j]);
        j += 1;
      }
      descricoes.push(descreverTaxas(grupo.map((g) => g.condicao)));
      i = j - 1;
      continue;
    }
    descricoes.push(descreverCondicao(atual));
  }

  const lista = descricoes.map((texto, indice) => `(${indice + 1}) ${texto}`).join('; ');
  return (
    `CLÁUSULA SEGUNDA: O débito descrito na Cláusula Primeira será adimplido da seguinte ` +
    `forma: ${lista}. Os pagamentos de honorários e custas são realizados em operação ` +
    `apartada, na forma dos arts. 827 e 916 do Código de Processo Civil.`
  );
}

// 1.0.19 (30/11/2026, decisao do titular): a OAB/PB pede a extincao no cartao assim que a transacao e aprovada
// (em parcela unica ou parcelada junto a operadora) e, nos boletos, quando ela mesma confirma o pagamento; a
// confirmacao e interna e o advogado nao precisa juntar comprovante.
const AVISO_CONFIRMACAO_INTERNA =
  ' A confirmação do pagamento é feita internamente pela parte Exequente, sendo dispensada a ' +
  'juntada de comprovante pela parte demandada.';
const PEDIDO_EXTINCAO =
  'a parte Exequente se compromete a peticionar no bojo da execução, requerendo a ' +
  'HOMOLOGAÇÃO DO ACORDO, com a prolação de sentença de extinção da execução por ' +
  'satisfação da obrigação, nos termos do art. 924, II, c/c art. 925, ambos do CPC.';
const INICIO_TERCEIRA =
  'CLÁUSULA TERCEIRA: Sem prejuízo da ratificação do presente acordo nos autos, pela ' +
  'própria parte demandada, que atua em causa própria, ';
const TERCEIRA_CARTAO =
  INICIO_TERCEIRA + 'aprovada a transação no cartão de crédito, em parcela única ou parcelada junto à ' +
  'operadora do cartão, ' + PEDIDO_EXTINCAO + AVISO_CONFIRMACAO_INTERNA;
const TERCEIRA_POR_SATISFACAO =
  INICIO_TERCEIRA + 'confirmado o pagamento pela parte Exequente, ' + PEDIDO_EXTINCAO + AVISO_CONFIRMACAO_INTERNA;

const DESFECHOS = {
  parcelamento_boletos:
    'CLÁUSULA TERCEIRA: Sem prejuízo da ratificação do presente acordo nos autos, pela ' +
    'própria parte demandada, que atua em causa própria, a parte Exequente se compromete a ' +
    'peticionar no bojo da execução, requerendo a HOMOLOGAÇÃO DO ACORDO, com a prolação de ' +
    'sentença de extinção do feito, sem prejuízo da retomada do feito na hipótese de ' +
    'descumprimento da composição.',
  adimplemento_cartao: TERCEIRA_CARTAO,
  pagamento_boleto: TERCEIRA_POR_SATISFACAO,
  pagamento_boleto_unico: TERCEIRA_POR_SATISFACAO,
  suspensao_pagamento:
    'CLÁUSULA TERCEIRA: Sem prejuízo da ratificação do presente acordo nos autos, pela ' +
    'própria parte demandada, que atua em causa própria, confirmado o pagamento pela parte ' +
    'Exequente, esta se compromete a peticionar no bojo da execução, requerendo a ' +
    'SUSPENSÃO do feito pelo prazo do acordo, nos termos do art. 922 do CPC.' + AVISO_CONFIRMACAO_INTERNA,
  compromisso_quitacao:
    'CLÁUSULA TERCEIRA: O(A) DEVEDOR(A) se compromete a negociar e quitar integralmente o ' +
    'débito confessado, sob os termos do programa de recuperação fiscal vigente. O não ' +
    'comparecimento no prazo estipulado implicará o vencimento antecipado da totalidade da ' +
    'dívida confessada, autorizando a CREDORA a prosseguir com a competente ação de execução.'
};

export function clausulaTerceira(desfecho) {
  return DESFECHOS[desfecho] || DESFECHOS.parcelamento_boletos;
}

export function montarClausulas(acordo) {
  return {
    primeira: clausulaPrimeira(acordo),
    segunda: clausulaSegunda(acordo),
    terceira: clausulaTerceira(acordo.desfecho)
  };
}
