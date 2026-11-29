// Regra de nome das pastas de caso do acervo.
//
// A decisao do projeto e que a pasta do caso seja so o nome da pessoa, com o
// status vivendo no sistema. O acervo antigo, porem, carrega status no nome.
// A renomeacao so alcanca o que ja terminou (" - OK"): caso encerrado nao muda
// de estado, entao tirar o marcador nao perde informacao. Caso em andamento
// permanece intacto, porque o nome e o unico registro de estado que ele tem,
// ja que acordos anteriores nao migram para o sistema.
// Dois marcadores moram no nome, e eles nao significam a mesma coisa:
//
//   - o de CONCLUSAO ("- OK") diz que o caso terminou. E o unico que autoriza
//     renomear, porque caso encerrado nao muda mais de estado;
//   - o de ROTEAMENTO ("- SÓ FELIPE E THIAGO") diz quem cuida do caso. Sozinho,
//     ele nao autoriza nada: o caso segue em andamento e o nome e o unico
//     registro de estado que ele tem, ja que acordos anteriores nao migram.
//
// O acervo real escreve o marcador de conclusao de formas diferentes: " - OK",
// "-OK", "- ok" e "Leilah- OK". Exigir so a forma canonica deixaria pasta com
// status no nome, que e exatamente o que a renomeacao existe para eliminar.
const CONCLUSAO = /\s*-+\s*OK$/i;
const ROTEAMENTO = /\s*-+\s*SÓ FELIPE E THIAGO$/i;

export const SUFIXO_CONCLUIDO = ' - OK';

export function marcadorConclusao(nome) {
  const encontrado = String(nome || '').trim().match(CONCLUSAO);
  return encontrado ? encontrado[0] : '';
}

export function ehCandidataARenomeacao(nome) {
  return Boolean(marcadorConclusao(nome));
}

// Devolve { nome, renomeavel, motivo }. `nome` e sempre o resultado calculado,
// que so deve ser aplicado quando `renomeavel` for verdadeiro.
export function nomeSemStatus(nome) {
  const original = String(nome || '').trim();
  const conclusao = marcadorConclusao(original);
  if (!conclusao) return { nome: original, renomeavel: false, motivo: 'SEM_MARCADOR_DE_CONCLUSAO' };
  let atual = original.slice(0, -conclusao.length).trim();
  // O roteamento so sai junto, como parte da limpeza de um nome ja concluido.
  const roteamento = atual.match(ROTEAMENTO);
  if (roteamento) atual = atual.slice(0, -roteamento[0].length).trim();
  // Nome composto so do marcador ficaria vazio, e o Drive recusa renomear para
  // vazio. Com a regra tolerante (marcador sem espaco) este caso e alcancavel.
  if (!atual) return { nome: original, renomeavel: false, motivo: 'NOME_VAZIO' };
  // Salvaguarda contra adivinhacao: sobrou marcador que a regra nao conhece.
  if (atual.includes(' - ')) return { nome: atual, renomeavel: false, motivo: 'AINDA_TEM_MARCADOR' };
  return { nome: atual, renomeavel: true, motivo: '' };
}

export function ehPastaDeMes(nome) {
  return /^\d\d\. /.test(String(nome || ''));
}
