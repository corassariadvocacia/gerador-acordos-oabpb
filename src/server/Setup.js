import { ESTRUTURA, PARAMETROS_PADRAO } from './folhas.js';
import { planilha } from './Datastore.js';

export function garantirEstrutura() {
  const base = planilha();
  for (const [nome, colunas] of Object.entries(ESTRUTURA)) {
    let aba = base.getSheetByName(nome);
    if (!aba) aba = base.insertSheet(nome);
    const cabecalhoAtual = aba.getLastColumn() > 0
      ? aba.getRange(1, 1, 1, aba.getLastColumn()).getValues()[0].filter(String)
      : [];
    if (cabecalhoAtual.length !== colunas.length) {
      aba.getRange(1, 1, 1, colunas.length).setValues([colunas]);
      aba.setFrozenRows(1);
    }
  }
  const parametros = base.getSheetByName('Parametros');
  if (parametros.getLastRow() === 1) {
    const linhas = PARAMETROS_PADRAO.map((p) => [p.chave, p.valor, p.descricao, '', new Date()]);
    parametros.getRange(2, 1, linhas.length, 5).setValues(linhas);
  }
}

// Coluna acrescentada ao fim de uma aba ja existente: a gravacao e posicional
// e funciona mesmo sem cabecalho, mas quem abre a planilha precisa ver o nome.
// Escreve so a celula do cabecalho, e so quando ela esta vazia. Idempotente.
export function garantirColuna(nome, coluna) {
  const colunas = ESTRUTURA[nome] || [];
  const indice = colunas.indexOf(coluna);
  if (indice < 0) throw new Error(`COLUNA_INEXISTENTE: ${nome}/${coluna}`);
  const aba = planilha().getSheetByName(nome);
  if (!aba) throw new Error(`ABA_NAO_ENCONTRADA: ${nome}`);
  const celula = aba.getRange(1, indice + 1, 1, 1);
  const atual = celula.getValues()[0][0];
  if (String(atual || '') === coluna) return false;
  celula.setValues([[coluna]]);
  return true;
}
