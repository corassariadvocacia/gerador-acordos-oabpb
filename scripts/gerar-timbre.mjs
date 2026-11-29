// Gera o modulo incorporado ao Apps Script a partir dos PNG institucionais.
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const raiz = resolve(import.meta.dirname, '..');
const imagens = {};
for (const nome of ['logo_oabpb', 'footer_oabpb']) {
  const bytes = await readFile(resolve(raiz, `src/assets/${nome}.png`));
  imagens[nome] = bytes.toString('base64');
}
await writeFile(resolve(raiz, 'src/lib/timbreOabpb.js'),
  '// Gerado por scripts/gerar-timbre.mjs; nao editar manualmente.\n' +
  `export const TIMBRE_OABPB = ${JSON.stringify(imagens)};\n`);
console.log('Timbre OAB/PB incorporado.');
