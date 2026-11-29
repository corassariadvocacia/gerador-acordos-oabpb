function partes(iso) {
  const [ano, mes, dia] = String(iso).split('-').map(Number);
  return { ano, mes, dia };
}

function ultimoDiaDoMes(ano, mes) {
  return new Date(Date.UTC(ano, mes, 0)).getUTCDate();
}

function compor(ano, mes, dia) {
  const mesNormalizado = ((mes - 1) % 12 + 12) % 12 + 1;
  const anoNormalizado = ano + Math.floor((mes - 1) / 12);
  const diaFinal = Math.min(dia, ultimoDiaDoMes(anoNormalizado, mesNormalizado));
  return `${anoNormalizado}-${String(mesNormalizado).padStart(2, '0')}-${String(diaFinal).padStart(2, '0')}`;
}

export function vencimentosMensais(primeiroVencimento, quantidade) {
  const { ano, mes, dia } = partes(primeiroVencimento);
  const saida = [];
  for (let i = 0; i < quantidade; i += 1) {
    saida.push(compor(ano, mes + i, dia));
  }
  return saida;
}

export function diasEntre(isoA, isoB) {
  const a = partes(isoA);
  const b = partes(isoB);
  const ms = Date.UTC(b.ano, b.mes - 1, b.dia) - Date.UTC(a.ano, a.mes - 1, a.dia);
  return Math.round(ms / 86400000);
}
