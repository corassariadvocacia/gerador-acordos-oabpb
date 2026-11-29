import { deCentavos, meioParaCimaCentavos, paraCentavos } from './dinheiro.js';

export function calcularHonorarios(valorPrincipal, percentual) {
  return deCentavos(meioParaCimaCentavos(paraCentavos(valorPrincipal), percentual));
}

export function calcularCustas(valorCdaOriginal, percentual) {
  return deCentavos(meioParaCimaCentavos(paraCentavos(valorCdaOriginal), percentual));
}

export function validarPartesDoPrincipal(condicoes, valorPrincipal) {
  const soma = condicoes.reduce((total, condicao) => total + paraCentavos(condicao.valor), 0);
  const alvo = paraCentavos(valorPrincipal);
  const diferenca = alvo - soma;
  return { ok: diferenca === 0, diferenca: diferenca / 100 };
}
