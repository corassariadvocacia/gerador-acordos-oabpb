import { parametro, comTrava } from './Datastore.js';

function filha(pai, nome) {
  const existentes = pai.getFoldersByName(nome);
  return existentes.hasNext() ? existentes.next() : pai.createFolder(nome);
}

export function salvarPropostaRascunho(id, versao, nome, texto) {
  const raiz = DriveApp.getFolderById(parametro('pasta_acervo_id'));
  const caso = comTrava(() => {
    const rascunhos = filha(raiz, '_RASCUNHOS');
    return filha(rascunhos, `${id} - ${String(nome).trim()}`);
  });
  const arquivo = caso.createFile(`proposta ${id} v${versao}.txt`, texto, MimeType.PLAIN_TEXT);
  return { id: arquivo.getId(), url: arquivo.getUrl() };
}
