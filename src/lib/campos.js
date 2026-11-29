// Validacao, normalizacao e mascara dos campos do formulario.

const OAB = /^\d{2,7}(-[A-Z]{1,3})?$/;
const CNJ_DIGITOS = /^\d{20}$/;

export function normalizarOab(valor) {
  return String(valor || '')
    .toUpperCase()
    .replace(/[^0-9A-Z-]/g, '')
    .trim();
}

export function validarOab(valor) {
  const limpo = normalizarOab(valor).replace(/\./g, '');
  return { ok: OAB.test(limpo), normalizado: limpo };
}

export function apenasDigitos(valor) {
  return String(valor || '').replace(/\D/g, '');
}

// Numero estrangeiro (23/11/2026): so quando vier com "+" ou "00" e codigo de
// pais diferente de 55. Sem esse prefixo, o numero continua lido como brasileiro.
export function whatsappEstrangeiro(valor) {
  const texto = String(valor || '').trim();
  if (!/^(\+|00)/.test(texto)) return null;
  const digitos = apenasDigitos(texto).replace(/^00/, '');
  if (digitos.startsWith('55')) return null;
  return digitos;
}

// Brasileiro: aceita com ou sem o codigo do pais e devolve 55 + DDD + 9 digitos.
// Estrangeiro: devolve codigo do pais + numero (E.164, sem o "+").
export function normalizarWhatsapp(valor) {
  const estrangeiro = whatsappEstrangeiro(valor);
  if (estrangeiro !== null) return estrangeiro;
  let digitos = apenasDigitos(valor);
  if (digitos.startsWith('0')) digitos = digitos.replace(/^0+/, '');
  if (digitos.length === 11) digitos = `55${digitos}`;
  if (digitos.length === 12 && digitos.startsWith('55')) digitos = `${digitos.slice(0, 4)}9${digitos.slice(4)}`;
  return digitos;
}

export function validarWhatsapp(valor) {
  const estrangeiro = whatsappEstrangeiro(valor);
  if (estrangeiro !== null) {
    // E.164: codigo do pais sem zero inicial, de 8 a 15 digitos no total.
    return { ok: /^[1-9]\d{7,14}$/.test(estrangeiro), normalizado: estrangeiro, estrangeiro: true };
  }
  const digitos = normalizarWhatsapp(valor);
  return { ok: /^55\d{2}9\d{8}$/.test(digitos), normalizado: digitos, estrangeiro: false };
}

export function formatarWhatsapp(valor) {
  const estrangeiro = whatsappEstrangeiro(valor);
  if (estrangeiro !== null) {
    if (!validarWhatsapp(valor).ok) return String(valor || '');
    // EUA e Canada (+1): +1 (XXX) XXX-XXXX; demais paises: + e os digitos.
    if (/^1\d{10}$/.test(estrangeiro)) {
      return `+1 (${estrangeiro.slice(1, 4)}) ${estrangeiro.slice(4, 7)}-${estrangeiro.slice(7)}`;
    }
    return `+${estrangeiro}`;
  }
  const d = normalizarWhatsapp(valor);
  if (d.length !== 13) return String(valor || '');
  return `+55 (${d.slice(2, 4)}) ${d.slice(4, 9)}-${d.slice(9)}`;
}

// CNJ: 0000000-00.0000.0.00.0000
export function formatarCnj(valor) {
  const d = apenasDigitos(valor).slice(0, 20);
  const partes = [d.slice(0, 7), d.slice(7, 9), d.slice(9, 13), d.slice(13, 14), d.slice(14, 16), d.slice(16, 20)];
  let saida = partes[0];
  if (partes[1]) saida += `-${partes[1]}`;
  if (partes[2]) saida += `.${partes[2]}`;
  if (partes[3]) saida += `.${partes[3]}`;
  if (partes[4]) saida += `.${partes[4]}`;
  if (partes[5]) saida += `.${partes[5]}`;
  return saida;
}

export function validarCnjCampo(valor) {
  return { ok: CNJ_DIGITOS.test(apenasDigitos(valor)) };
}

// Exercicios oferecidos no formulario, do ano de inicio ao ano corrente.
export function exerciciosDisponiveis(anoCorrente, anoInicial = 2013) {
  const anos = [];
  for (let ano = anoCorrente; ano >= anoInicial; ano -= 1) anos.push(ano);
  return anos;
}

// Moeda: aceita "5.990,67", "5990.67" e "R$ 5.990,67".
export function converterMoeda(valor) {
  if (typeof valor === 'number') return valor;
  const texto = String(valor || '').replace(/[^\d,.-]/g, '');
  if (!texto) return 0;
  const normalizado = texto.includes(',')
    ? texto.replace(/\./g, '').replace(',', '.')
    : texto;
  const numero = Number(normalizado);
  return Number.isFinite(numero) ? numero : 0;
}

export function formatarMoeda(valor) {
  const numero = converterMoeda(valor);
  const [inteiro, centavos] = Math.abs(numero).toFixed(2).split('.');
  const comPontos = inteiro.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${numero < 0 ? '-' : ''}R$ ${comPontos},${centavos}`;
}
