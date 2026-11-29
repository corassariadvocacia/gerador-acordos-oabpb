// Sanitizacao para o que a interface monta por innerHTML.
//
// Toda string que vem da planilha (nome, CNJ, tipo de verba, observacao) e
// entrada NAO CONFIAVEL: quem digita e um operador, e o dado atravessa a base.
// Interpolar esse texto direto em innerHTML permite que um operador grave
// <img onerror=...> e execute codigo na sessao de outro operador autorizado.
// Por isso o texto passa por escaparHtml() e os enderecos por urlSegura().

export function escaparHtml(texto) {
  return String(texto === undefined || texto === null ? '' : texto)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const HOSTS_PERMITIDOS = ['docs.google.com', 'drive.google.com'];

// Devolve o endereco apenas se for https e de host do Google Drive/Docs.
// Qualquer outra coisa — inclusive "javascript:" — devolve string vazia, e o
// chamador mostra texto simples em vez de link.
export function urlSegura(url) {
  const bruto = String(url === undefined || url === null ? '' : url).trim();
  if (!bruto) return '';
  let alvo;
  try {
    alvo = new URL(bruto);
  } catch {
    return '';
  }
  if (alvo.protocol !== 'https:') return '';
  return HOSTS_PERMITIDOS.includes(alvo.hostname.toLowerCase()) ? alvo.href : '';
}
