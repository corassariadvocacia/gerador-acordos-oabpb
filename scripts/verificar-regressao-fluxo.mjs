// Regressao do fluxo depois da mudanca de identidade: o caminho do operador
// continua gerando exatamente um Google Docs, um DOCX e um PDF, com
// identificadores distintos entre rodadas.
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const evidencias = resolve(process.argv[2] || 'docs/qa/evidencia-t17');

function falhar(mensagem) {
  console.error(`REGRESSAO FALHOU: ${mensagem}`);
  process.exit(1);
}

const arquivos = readdirSync(evidencias).filter(
  (nome) => nome.startsWith('EVIDENCIA-FLUXO-') && nome.endsWith('.json')
);
if (arquivos.length < 2) {
  falhar(`precisa de pelo menos 2 rodadas pos-migracao, encontrei ${arquivos.length}`);
}

const rodadas = arquivos.map((nome) => JSON.parse(readFileSync(join(evidencias, nome), 'utf8')));
const ids = rodadas.map((rodada) => String(rodada.id_acordo));
if (new Set(ids).size !== ids.length) falhar(`identificador repetido entre rodadas: ${ids.join(', ')}`);

for (const rodada of rodadas) {
  const contagem = rodada.arquivos || {};
  if (
    Number(contagem.doc_editavel) !== 1 ||
    Number(contagem.docx) !== 1 ||
    Number(contagem.pdf_minuta) !== 1
  ) {
    falhar(
      `${rodada.id_acordo}: arquivos ${contagem.doc_editavel}/${contagem.docx}/${contagem.pdf_minuta}, ` +
        'esperado 1/1/1'
    );
  }
  if (
    rodada.status_ao_salvar !== 'rascunho' ||
    rodada.status_apos_marcar_primeira_etapa !== 'minuta_gerada'
  ) {
    falhar(
      `${rodada.id_acordo}: transicao ${rodada.status_ao_salvar} -> ` +
        `${rodada.status_apos_marcar_primeira_etapa}, esperado rascunho -> minuta_gerada`
    );
  }
}

console.log(`REGRESSAO OK: ${rodadas.length} rodadas, ids ${ids.sort().join(',')}, 1/1/1 em todas`);
