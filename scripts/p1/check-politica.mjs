// Gate do leaf-p1-politica: as regras de acionamento da IA de fronteira estao
// documentadas, com os dois modos autorizados e o que NAO autoriza.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const raiz = resolve(import.meta.dirname, '../..');
const caminho = resolve(raiz, 'docs/politica-ia-hibrida.md');

if (!existsSync(caminho)) {
  console.error('docs/politica-ia-hibrida.md ausente');
  process.exit(1);
}
const texto = readFileSync(caminho, 'utf8');

const obrigatorios = [
  '$astra leve',
  '$astra alto',
  'Astra Leve',
  'Astra Alto',
  'reasoning',
  'low',
  'high',
  'não autoriza',
  'aprovação',
  'modelo padrão',
  'executor'
];
const faltando = obrigatorios.filter((marcador) => !texto.includes(marcador));
if (faltando.length) {
  console.error(`conteudo obrigatorio ausente: ${faltando.join(' | ')}`);
  process.exit(1);
}

const secoes = [...texto.matchAll(/^##\s+\S/gm)].length;
if (secoes < 5) {
  console.error(`secoes insuficientes: ${secoes}`);
  process.exit(1);
}

console.log('POLITICA DOCUMENTADA: ok');
console.log(`secoes: ${secoes}; marcadores conferidos: ${obrigatorios.length}`);
