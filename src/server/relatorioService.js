import { lerTodos, parametro } from './Datastore.js';
import { registrarEvento } from './auditoria.js';

// Relatorios da especificacao (secao 13, criterio 14): por etapa e de
// concluidos, exportaveis em planilha e em PDF. Toda resposta tem `colunas` e
// `linhas` com tipos primitivos — Date nao atravessa a ponte do Apps Script.

const ROTULOS_ETAPA = {
  rascunho: 'Rascunho',
  minuta_gerada: 'Minuta gerada',
  enviada_assinatura: 'Enviada para assinatura',
  assinada_recebida: 'Assinada recebida',
  enviado_financeiro: 'Enviado ao financeiro',
  aguardando_pagamento: 'Aguardando pagamento',
  apto_peticionar: 'Protocolar',
  protocolado: 'Protocolar',
  concluido: 'Concluido'
};

function iso(valor) {
  if (valor instanceof Date) return valor.toISOString();
  return valor === undefined || valor === null ? '' : String(valor);
}

export function relatorioPorEtapa() {
  const acordos = lerTodos('Acordos');
  const contagem = new Map();
  const somar = (chave) => contagem.set(chave, (contagem.get(chave) || 0) + 1);
  for (const acordo of acordos) {
    if (String(acordo.arquivado).toLowerCase() === 'sim') {
      somar('Arquivados');
      continue;
    }
    const status = String(acordo.status || 'rascunho');
    somar(ROTULOS_ETAPA[status] || status);
    // Estado paralelo convive com a etapa: aparece em linha propria, sem tirar
    // o acordo da contagem da etapa.
    if (acordo.status_paralelo) somar(`Paralelo: ${acordo.status_paralelo}`);
  }
  const ordem = [...Object.values(ROTULOS_ETAPA)];
  const linhas = [...contagem]
    .map(([etapa, quantidade]) => ({ etapa, quantidade }))
    .sort((a, b) => {
      const ia = ordem.indexOf(a.etapa);
      const ib = ordem.indexOf(b.etapa);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.etapa.localeCompare(b.etapa);
    });
  return {
    tipo: 'etapas',
    titulo: 'Acordos por etapa',
    geradoEm: new Date().toISOString(),
    colunas: ['etapa', 'quantidade'],
    linhas
  };
}

export function relatorioConcluidos() {
  return {
    tipo: 'concluidos',
    titulo: 'Acordos concluidos',
    geradoEm: new Date().toISOString(),
    colunas: ['id_acordo', 'nome_executado', 'valor_principal', 'atualizado_em'],
    linhas: lerTodos('Acordos')
      .filter((acordo) => acordo.status === 'concluido')
      .map((acordo) => ({
        id_acordo: String(acordo.id_acordo),
        nome_executado: String(acordo.nome_executado || ''),
        valor_principal: Number(acordo.valor_principal) || 0,
        atualizado_em: iso(acordo.atualizado_em)
      }))
  };
}

export function montarRelatorio(tipo) {
  return tipo === 'concluidos' ? relatorioConcluidos() : relatorioPorEtapa();
}

// Matriz pronta para a planilha: cabecalho + uma linha por registro.
export function matrizDoRelatorio(relatorio) {
  return [
    relatorio.colunas,
    ...relatorio.linhas.map((linha) =>
      relatorio.colunas.map((coluna) => (linha[coluna] === undefined ? '' : linha[coluna]))
    )
  ];
}

function pastaDeRelatorios() {
  const raiz = DriveApp.getFolderById(parametro('pasta_acervo_id'));
  const existentes = raiz.getFoldersByName('_RELATORIOS');
  return existentes.hasNext() ? existentes.next() : raiz.createFolder('_RELATORIOS');
}

// Exporta para a pasta _RELATORIOS do acervo (privada, como a base). A
// planilha e o formato editavel; o PDF sai da mesma planilha e ela e
// descartada, para nao deixar copia solta.
export function exportarRelatorio(tipo, formato, conta) {
  if (!['planilha', 'pdf'].includes(formato)) throw new Error('FORMATO_INVALIDO');
  const relatorio = montarRelatorio(tipo);
  const dia = Utilities.formatDate(new Date(), 'America/Fortaleza', 'yyyy-MM-dd HH.mm');
  const nome = `Relatorio - ${relatorio.titulo} - ${dia}`;
  const planilhaNova = SpreadsheetApp.create(nome);
  const matriz = matrizDoRelatorio(relatorio);
  planilhaNova
    .getSheets()[0]
    .getRange(1, 1, matriz.length, relatorio.colunas.length)
    .setValues(matriz);
  SpreadsheetApp.flush();
  const arquivo = DriveApp.getFileById(planilhaNova.getId());
  const pasta = pastaDeRelatorios();
  arquivo.moveTo(pasta);
  let saida;
  if (formato === 'pdf') {
    const pdf = pasta.createFile(arquivo.getAs(MimeType.PDF).setName(`${nome}.pdf`));
    arquivo.setTrashed(true);
    saida = { formato, nome: `${nome}.pdf`, url: pdf.getUrl() };
  } else {
    saida = { formato, nome, url: planilhaNova.getUrl() };
  }
  registrarEvento({
    conta,
    acao: 'exportarRelatorio',
    entidade: 'Relatorios',
    idEntidade: relatorio.tipo,
    depois: { formato, nome: saida.nome, linhas: relatorio.linhas.length },
    justificativa: ''
  });
  return { ...saida, linhas: relatorio.linhas.length };
}
