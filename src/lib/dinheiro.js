const UNIDADES = [
  'zero', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove',
  'dez', 'onze', 'doze', 'treze', 'quatorze', 'quinze', 'dezesseis', 'dezessete',
  'dezoito', 'dezenove'
];
const DEZENAS = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'];
const CENTENAS = [
  '', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos',
  'setecentos', 'oitocentos', 'novecentos'
];

export function paraCentavos(valor) {
  return Math.round(Number(valor) * 100);
}

export function deCentavos(centavos) {
  return Math.round(centavos) / 100;
}

export function arredondarCentavos(valor) {
  return deCentavos(paraCentavos(valor));
}

// Arredondamento comercial (meio para cima) na escala do centavo. Necessario
// porque `Math.round` sobre um float que representa um empate, como 598.925,
// devolve o valor de baixo e contraria o resultado dos documentos do acervo:
// 10% de 5.989,25 e 598,93, e nao 598,92.
export function meioParaCimaCentavos(centavos, percentual) {
  return Math.floor((centavos * percentual) / 100 + 0.5);
}

export function formatarBRL(valor) {
  const total = paraCentavos(valor);
  const sinal = total < 0 ? '-' : '';
  const absoluto = Math.abs(total);
  const inteiro = String(Math.floor(absoluto / 100));
  const centavos = String(absoluto % 100).padStart(2, '0');
  const comPontos = inteiro.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${sinal}R$ ${comPontos},${centavos}`;
}

function ate999(n) {
  if (n === 0) return '';
  if (n < 20) return UNIDADES[n];
  if (n < 100) {
    const dezena = DEZENAS[Math.floor(n / 10)];
    const unidade = n % 10 ? ` e ${UNIDADES[n % 10]}` : '';
    return `${dezena}${unidade}`;
  }
  const centena = n === 100 ? 'cem' : CENTENAS[Math.floor(n / 100)];
  const resto = n % 100;
  return resto ? `${centena} e ${ate999(resto)}` : centena;
}

function inteiroPorExtenso(n) {
  if (n === 0) return 'zero';
  if (n < 1000) return ate999(n);
  if (n < 1000000) {
    const milhares = Math.floor(n / 1000);
    const resto = n % 1000;
    const parteMilhar = milhares === 1 ? 'mil' : `${ate999(milhares)} mil`;
    if (!resto) return parteMilhar;
    const conector = resto < 100 || resto % 100 === 0 ? ' e ' : ', ';
    return `${parteMilhar}${conector}${ate999(resto)}`;
  }
  const milhoes = Math.floor(n / 1000000);
  const resto = n % 1000000;
  const parteMilhao = milhoes === 1 ? 'um milhao' : `${inteiroPorExtenso(milhoes)} milhoes`;
  if (!resto) return parteMilhao;
  const conector = resto < 100 || resto % 100 === 0 ? ' e ' : ', ';
  return `${parteMilhao}${conector}${inteiroPorExtenso(resto)}`;
}

export function valorPorExtenso(valor) {
  const total = paraCentavos(valor);
  const reais = Math.floor(Math.abs(total) / 100);
  const centavos = Math.abs(total) % 100;
  const parteCentavos = `${inteiroPorExtenso(centavos)} ${centavos === 1 ? 'centavo' : 'centavos'}`;
  const parteReais = `${inteiroPorExtenso(reais)} ${reais === 1 ? 'real' : 'reais'}`;
  // Valor menor que um real nao menciona a parte inteira, como nos documentos
  // do acervo.
  if (reais === 0 && centavos > 0) return parteCentavos;
  if (centavos === 0) return parteReais;
  return `${parteReais} e ${parteCentavos}`;
}
