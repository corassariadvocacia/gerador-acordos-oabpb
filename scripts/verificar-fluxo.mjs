// Prova o caminho do operador: salvar nao gera documento nem avanca a etapa;
// marcar a primeira etapa gera os tres arquivos e leva a minuta_gerada.
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const pasta = resolve(process.argv[2] || 'docs/qa/evidencia');

function falhar(mensagem) {
  console.error(`FLUXO FALHOU: ${mensagem}`);
  process.exit(1);
}

const arquivos = readdirSync(pasta).filter(
  (nome) => nome.startsWith('EVIDENCIA-FLUXO-') && nome.endsWith('.json')
);
if (!arquivos.length) falhar(`nenhuma evidencia de rodada em ${pasta}`);

const rodadas = arquivos.map((nome) => JSON.parse(readFileSync(join(pasta, nome), 'utf8')));
const completa = rodadas.find(
  (rodada) =>
    rodada.status_ao_salvar === 'rascunho' &&
    rodada.status_apos_marcar_primeira_etapa === 'minuta_gerada' &&
    Number(rodada.arquivos && rodada.arquivos.doc_editavel) === 1 &&
    Number(rodada.arquivos && rodada.arquivos.docx) === 1 &&
    Number(rodada.arquivos && rodada.arquivos.pdf_minuta) === 1
);

if (!completa) {
  const visto = rodadas
    .map((r) => `${r.id_acordo}: ${r.status_ao_salvar} -> ${r.status_apos_marcar_primeira_etapa}`)
    .join(' | ');
  falhar(`nenhuma rodada cumpriu salvar=rascunho, marcar=minuta_gerada com 1 de cada arquivo. Visto: ${visto}`);
}

console.log(
  `FLUXO OK: ${completa.id_acordo} rascunho -> minuta_gerada com doc_editavel=1 docx=1 pdf_minuta=1`
);
