// Gate do leaf-p1-harness: o bundle publicado nao carrega o harness.
//
// Controle positivo embutido: o mesmo conjunto de marcadores tem de APARECER no
// bundle de diagnostico. Sem isso, um caminho errado ou um bundle faltante
// pareceria "ausencia valida" no bundle de producao.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const raiz = resolve(import.meta.dirname, '../..');
const MARCADORES = ['limpar-acordos', 'DIAGNOSTICO-TESTE', 'renomearPastasConcluidas', 'executarDiagnostico'];

function ler(relativo) {
  const caminho = resolve(raiz, relativo);
  if (!existsSync(caminho)) {
    console.error(`ausente: ${relativo} (rode npm run check antes)`);
    process.exit(1);
  }
  return readFileSync(caminho, 'utf8');
}

const producao = ler('dist/Code.js');
const diagnostico = ler('dist-diagnostico/Code.js');

const ausentesNoControle = MARCADORES.filter((marcador) => !diagnostico.includes(marcador));
if (ausentesNoControle.length) {
  console.error(`controle positivo falhou: ${ausentesNoControle.join(', ')} nao aparece no bundle de diagnostico`);
  process.exit(1);
}

const vazados = MARCADORES.filter((marcador) => producao.includes(marcador));
if (vazados.length) {
  console.error(`harness presente no bundle de producao: ${vazados.join(', ')}`);
  process.exit(1);
}

// A contagem vem do contrato (scripts/entrypoints.mjs), e nao de um numero
// fixo: a rodada P2 (23/09/2026) acrescentou 3 entrypoints por decisao
// registrada, e o gate continua exigindo igualdade exata com o contrato.
const { ENTRYPOINTS_PRODUCAO } = await import('../entrypoints.mjs');
const globais = [...producao.matchAll(/^function ([A-Za-z_$][\w$]*)\s*\(/gm)].map((achado) => achado[1]);
if (globais.length !== ENTRYPOINTS_PRODUCAO.length) {
  console.error(`entrypoints de producao: esperado ${ENTRYPOINTS_PRODUCAO.length}, encontrado ${globais.length}`);
  process.exit(1);
}
const indevidos = globais.filter((nome) => nome === 'executarDiagnostico' || nome === 'executarTesteFumaca');
if (indevidos.length) {
  console.error(`funcao de diagnostico exposta na producao: ${indevidos.join(', ')}`);
  process.exit(1);
}

console.log('HARNESS FORA DA PRODUCAO: ok');
console.log(`controle positivo: ${MARCADORES.length} marcadores presentes no bundle de diagnostico`);
console.log(`producao: ${globais.length} entrypoints, nenhum marcador de harness`);
