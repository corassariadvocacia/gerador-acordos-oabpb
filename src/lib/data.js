// Datas em dois formatos: o ISO da planilha e o BR da tela e do documento.
//
// Fonte unica. Antes, `formatarDataBr` era declarada em `calendario.js`
// (numerica, com padStart) e em `campos.js` (por fatia de string, devolvendo
// vazio para entrada incompleta), e `dataIso` estava copiada em
// `acordoService.js` e `documentoService.js`. As copias concordavam no caso
// normal e divergiam nas bordas; agora existe uma declaracao so, com a borda
// decidida e coberta por teste.

// Aceita AAAA-M-D (com ou sem zero a esquerda) e devolve DD/MM/AAAA. Qualquer
// outra entrada devolve string vazia: a tela nao pode imprimir "NaN/NaN/NaN"
// nem "undefined/undefined/0" quando o campo vem incompleto.
export function formatarDataBr(iso) {
  const texto = String(iso === null || iso === undefined ? '' : iso).trim();
  const casamento = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(texto);
  if (!casamento) return '';
  const [, ano, mes, dia] = casamento;
  return `${dia.padStart(2, '0')}/${mes.padStart(2, '0')}/${ano}`;
}

// A planilha entrega data como objeto Date quando a coluna esta formatada como
// data, e como texto quando nao esta. As duas formas precisam sair em ISO antes
// de nomear arquivo ou pasta, senao o nome sai como "Wed Sep 16 2026 ..." e a
// pasta do mes vira invalida.
export function dataIso(valor) {
  if (valor instanceof Date) {
    // Dentro do Apps Script o fuso do runtime nao e o da Procuradoria.
    if (typeof Utilities !== 'undefined' && Utilities && typeof Utilities.formatDate === 'function') {
      return Utilities.formatDate(valor, 'America/Fortaleza', 'yyyy-MM-dd');
    }
    // Fora do Apps Script (testes em Node) a data ja vem em UTC.
    return valor.toISOString().slice(0, 10);
  }
  return String(valor === null || valor === undefined ? '' : valor);
}
