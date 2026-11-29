// Confere que as telas do cartao chamam as acoes com o que elas exigem. Sem os
// parametros certos, a acao falha no servidor — foi o que acontecia com o
// pagamento, que nao mandava parcela nem comprovante.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const raiz = resolve(import.meta.dirname, '..');
const cliente = readFileSync(resolve(raiz, 'src/client/app.js'), 'utf8');
const html = readFileSync(resolve(raiz, 'src/client/Index.html'), 'utf8');
const build = readFileSync(resolve(raiz, 'scripts/build.mjs'), 'utf8');

function falhar(mensagem) {
  console.error(`TELAS FALHOU: ${mensagem}`);
  process.exit(1);
}

const exigencias = [
  ['pagamento com comprovante', /registrarPagamento',\s*\{\s*idParcela,\s*comprovanteRef: texto/],
  ['comprovante coletado em modal', /Referência do comprovante/],
  ['justificativa coletada em modal', /Justificativa do autorizador/],
  ['motivo do arquivamento', /Motivo do arquivamento/],
  ['acao de reabrir', /'reabrir'/],
  ['status paralelo', /definirStatusParalelo',\s*\{\s*statusParalelo/],
  ['relatorio chamado', /\.relatorio\(''\)/],
  ['etapa sem acao nao vira check-box', /etapa\.atual && !etapa\.acao/]
];
for (const [nome, padrao] of exigencias) {
  if (!padrao.test(cliente)) falhar(`o cliente nao cumpre: ${nome}`);
}

for (const id of ['modal-entrada', 'valor-entrada', 'confirmar-entrada', 'modal-relatorio', 'relatorio-conteudo']) {
  if (!html.includes(`id="${id}"`)) falhar(`falta o elemento ${id} no Index.html`);
}

// `relatorio` precisa estar exposta, senao o google.script.run nao a encontra.
if (!build.includes("'relatorio'")) falhar('relatorio nao esta na lista de entrypoints do build');

console.log(`TELAS OK: ${exigencias.length} ligacoes do cartao conferidas e modais presentes`);
