import { deCentavos, paraCentavos } from './dinheiro.js';
import { vencimentosMensais } from './calendario.js';

function dividirEmCentavos(totalCentavos, quantidade) {
  const base = Math.floor(totalCentavos / quantidade);
  const sobra = totalCentavos - base * quantidade;
  const valores = new Array(quantidade).fill(base);
  valores[quantidade - 1] += sobra;
  return valores;
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;

// Falha alto em vez de gerar documento com "NaN" no lugar da data: a planilha
// devolve datas como objeto Date, e sem normalizacao o calendario vira NaN.
function exigirIso(valor, campo) {
  if (typeof valor !== 'string' || !ISO.test(valor)) {
    throw new Error(`VENCIMENTO_INVALIDO: ${campo} precisa estar em YYYY-MM-DD, recebido ${valor}`);
  }
  const [ano, mes, dia] = valor.split('-').map(Number);
  const data = new Date(Date.UTC(ano, mes - 1, dia));
  if (data.getUTCFullYear() !== ano || data.getUTCMonth() !== mes - 1 || data.getUTCDate() !== dia) {
    throw new Error(`VENCIMENTO_INVALIDO: ${campo} precisa ser uma data existente`);
  }
  return valor;
}

export function montarPlanoCondicao(condicao) {
  exigirIso(condicao.primeiroVencimento, 'primeiroVencimento');
  if (condicao.temEntrada && paraCentavos(condicao.valorEntrada || 0) > 0) {
    exigirIso(condicao.vencimentoEntrada, 'vencimentoEntrada');
  }
  const parcelas = [];
  let numero = 1;
  let saldoCentavos = paraCentavos(condicao.valor);
  const quantidade = Number(condicao.parcelas ?? 1);
  if (!Number.isInteger(quantidade) || quantidade < 1 || quantidade > 600) {
    throw new Error('PARCELAS_INVALIDAS: informe um numero inteiro entre 1 e 600');
  }
  if (!Number.isSafeInteger(saldoCentavos) || saldoCentavos <= 0) {
    throw new Error('VALOR_INVALIDO: a condicao precisa ter valor positivo e finito');
  }
  if (condicao.temEntrada && (!Number.isSafeInteger(paraCentavos(condicao.valorEntrada)) ||
      paraCentavos(condicao.valorEntrada || 0) <= 0 ||
      paraCentavos(condicao.valorEntrada) > saldoCentavos)) {
    throw new Error('ENTRADA_INVALIDA: a entrada precisa ser positiva e nao pode superar a condicao');
  }

  if (condicao.temEntrada && paraCentavos(condicao.valorEntrada || 0) > 0) {
    const entradaCentavos = paraCentavos(condicao.valorEntrada);
    parcelas.push({
      numero: 0,
      tipoParcela: 'entrada',
      valor: deCentavos(entradaCentavos),
      vencimento: condicao.vencimentoEntrada
    });
    saldoCentavos -= entradaCentavos;
  }

  if (saldoCentavos === 0) return { parcelas, total: deCentavos(paraCentavos(condicao.valor)) };
  if (saldoCentavos < quantidade) throw new Error('PARCELAS_INVALIDAS: cada parcela precisa ter ao menos um centavo');
  const valores = dividirEmCentavos(saldoCentavos, quantidade);
  const vencimentos = vencimentosMensais(condicao.primeiroVencimento, quantidade);
  valores.forEach((valorCentavos, indice) => {
    parcelas.push({
      numero,
      tipoParcela: 'parcela',
      valor: deCentavos(valorCentavos),
      vencimento: vencimentos[indice]
    });
    numero += 1;
  });

  const total = parcelas.reduce((acumulado, parcela) => acumulado + paraCentavos(parcela.valor), 0) / 100;
  return { parcelas, total };
}

export function montarPlanoAcordo(condicoes) {
  const detalhadas = condicoes.map((condicao) => {
    const plano = montarPlanoCondicao(condicao);
    return { condicao, parcelas: plano.parcelas, total: plano.total };
  });
  const totalGeral = detalhadas.reduce((acumulado, item) => acumulado + paraCentavos(item.total), 0) / 100;
  return { condicoes: detalhadas, totalGeral };
}
