// 1.0.20 (10/12/2026): estado de um arquivo do acervo pela API do Drive v3
// (servico avancado Drive, no escopo drive ja concedido; nada de novo
// consentimento). O DriveApp fica so de reserva, quando a API nao responde.
// Fica fora do documentoService de proposito: a geracao da minuta nao depende
// disto.

// Devolve { estado: 'ok' | 'lixeira' | 'inacessivel', dona } ou null quando a
// API nao responde de forma conclusiva (quem chama usa o DriveApp).
export function estadoPelaApi(id) {
  if (typeof Drive === 'undefined' || !Drive.Files || typeof Drive.Files.get !== 'function') return null;
  try {
    const dados = Drive.Files.get(id, { fields: 'trashed,ownedByMe', supportsAllDrives: true });
    return { estado: dados.trashed ? 'lixeira' : 'ok', dona: Boolean(dados.ownedByMe) };
  } catch (erro) {
    const texto = String(erro && erro.message ? erro.message : erro);
    if (/not\s*found|404|nao encontrado|não encontrado/i.test(texto)) return { estado: 'inacessivel', dona: false };
    return null;
  }
}
