// Gate do leaf-p1-verificadores: existe UMA unica implementacao para conferir
// o .docx gerado, e o README aponta para a que ficou.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const raiz = resolve(import.meta.dirname, '../..');
const candidatos = ['scripts/verificar-docx.py', 'scripts/verificar-docx.mjs'];
const existentes = candidatos.filter((relativo) => existsSync(resolve(raiz, relativo)));

if (existentes.length !== 1) {
  console.error(`esperado exatamente um verificador de docx, encontrado(s): ${existentes.join(', ') || 'nenhum'}`);
  process.exit(1);
}

const sobrevivente = existentes[0];
const readme = readFileSync(resolve(raiz, 'README.md'), 'utf8');
if (!readme.includes(sobrevivente)) {
  console.error(`README nao menciona ${sobrevivente}`);
  process.exit(1);
}

console.log('VERIFICADOR UNICO: ok');
console.log(`sobrevivente: ${sobrevivente}`);
