import { deCentavos, meioParaCimaCentavos, paraCentavos } from './dinheiro.js';

// Monta as condicoes de pagamento de um acordo.
// Honorarios sao percentual do principal. Custas sao percentual da CDA
// original (especificacao, secao 7.1); sem a CDA, o principal serve de
// sugestao e o validador alerta para a conferencia manual.
export function montarCondicoesFinanceiras({
  valorPrincipal,
  valorCdaOriginal = 0,
  percentualHonorarios = 10,
  percentualCustas = 0.5,
  valorHonorariosInformado,
  valorCustasInformado,
  principal = {},
  taxas = {}
}) {
  const base = paraCentavos(valorPrincipal);
  const honorarios = valorHonorariosInformado !== undefined && valorHonorariosInformado !== ''
    ? Number(valorHonorariosInformado)
    : deCentavos(meioParaCimaCentavos(base, Number(percentualHonorarios)));
  const custas = valorCustasInformado !== undefined && valorCustasInformado !== ''
    ? Number(valorCustasInformado)
    : deCentavos(
        meioParaCimaCentavos(
          paraCentavos(valorCdaOriginal) > 0 ? paraCentavos(valorCdaOriginal) : base,
          Number(percentualCustas)
        )
      );

  const condicoes = [
    {
      tipo: 'principal',
      bloco: principal.bloco,
      meio: principal.meio || 'boleto',
      valor: deCentavos(base),
      parcelas: Number(principal.parcelas) || 1,
      primeiroVencimento: principal.primeiroVencimento,
      temEntrada: Boolean(principal.temEntrada),
      valorEntrada: principal.valorEntrada || 0,
      vencimentoEntrada: principal.vencimentoEntrada,
      baseCalculo: 'informado'
    }
  ];

  // Honorarios e custas saem sempre no mesmo pagamento, com o valor somado:
  // e assim na calculadora do escritorio e nos acordos assinados do acervo.
  if (taxas.naoSeAplica !== true) {
    condicoes.push({
      tipo: 'taxas',
      meio: taxas.meio || principal.meio || 'boleto',
      valor: deCentavos(paraCentavos(honorarios) + paraCentavos(custas)),
      parcelas: Number(taxas.parcelas) || 1,
      primeiroVencimento: taxas.primeiroVencimento || principal.primeiroVencimento,
      percentualAplicado: Number(percentualHonorarios),
      baseCalculo: 'percentual_principal',
      detalhe: {
        honorarios,
        custas,
        percentualHonorarios: Number(percentualHonorarios),
        percentualCustas: Number(percentualCustas)
      }
    });
  }

  return { condicoes, valorHonorarios: honorarios, valorCustas: custas };
}
