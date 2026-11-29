import { paraCentavos } from './dinheiro.js';
import { validarPartesDoPrincipal } from './financeiro.js';

export function normalizarCnj(texto) {
  return String(texto || '').replace(/\D/g, '');
}

export function digitoVerificadorCnj(cnj) {
  const digitos = normalizarCnj(cnj);
  if (digitos.length !== 20) return null;
  // CNJ, Resolucao 65/2008, Anexo VIII: modulo 97 base 10, com DD no fim.
  // Percorre os digitos para preservar precisao sem BigInt no Apps Script.
  const base = digitos.slice(0, 7) + digitos.slice(9) + '00';
  let resto = 0;
  for (const digito of base) {
    resto = (resto * 10 + Number(digito)) % 97;
  }
  const calculado = 98 - resto;
  return { esperado: Number(digitos.slice(7, 9)), calculado };
}

export function validarCnj(cnj) {
  const digitos = normalizarCnj(cnj);
  const mascaraOk = digitos.length === 20;
  if (!mascaraOk) return { mascaraOk: false, digitoOk: false };
  const dv = digitoVerificadorCnj(digitos);
  return { mascaraOk: true, digitoOk: dv.calculado === dv.esperado };
}

export function validarAcordo(acordo) {
  const erros = [];
  const alertas = [];

  const principais = (acordo.condicoes || []).filter((c) => c.tipo === 'principal');
  const partes = validarPartesDoPrincipal(principais, acordo.valorPrincipal);
  if (!partes.ok) {
    erros.push(
      `soma das condicoes de principal difere do principal em ${partes.diferenca.toFixed(2)}`
    );
  }

  if (!(acordo.exercicios || []).length) {
    erros.push('informe pelo menos um exercicio negociado');
  }

  if (!(acordo.processos || []).length) {
    erros.push('informe pelo menos um numero de processo');
  }

  for (const processo of acordo.processos || []) {
    const { mascaraOk, digitoOk } = validarCnj(processo);
    if (!mascaraOk) {
      erros.push(`processo fora do formato CNJ: ${processo}`);
    } else if (!digitoOk) {
      alertas.push(`digito verificador divergente no processo ${processo}: conferir`);
    }
  }

  for (const condicao of acordo.condicoes || []) {
    if (
      acordo.dataAssinatura &&
      condicao.primeiroVencimento &&
      condicao.primeiroVencimento < acordo.dataAssinatura
    ) {
      erros.push(
        `primeiro vencimento (${condicao.primeiroVencimento}) anterior a data de assinatura`
      );
    }
    if (paraCentavos(condicao.valor) <= 0) {
      erros.push(`condicao ${condicao.tipo} com valor zerado`);
    }
  }

  if (!acordo.valorCdaOriginal) {
    alertas.push('valor da CDA original ausente: as custas precisam ser informadas manualmente');
  }

  const blocos = new Set((acordo.exercicios || []).map((e) => e.bloco || 1));
  if (blocos.size > 1 && !principais.some((c) => c.bloco)) {
    alertas.push('ha mais de um bloco de divida sem discriminacao por condicao');
  }

  return { erros, alertas };
}
