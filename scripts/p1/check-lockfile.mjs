// Gate do leaf-p1-lockfile: dependencia exata e instalacao reproduzivel sem
// colocar node_modules na pasta sincronizada do Drive.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const raiz = resolve(import.meta.dirname, '../..');
const pacote = JSON.parse(readFileSync(resolve(raiz, 'package.json'), 'utf8'));
const trava = resolve(raiz, 'package-lock.json');

if (!existsSync(trava)) {
  console.error('package-lock.json ausente');
  process.exit(1);
}
const lock = JSON.parse(readFileSync(trava, 'utf8'));

const frouxas = Object.entries(pacote.devDependencies || {})
  .filter(([, versao]) => /[\^~*]|>=|<\s/.test(String(versao)))
  .map(([nome, versao]) => `${nome}@${versao}`);
if (frouxas.length) {
  console.error(`versao nao fixada em package.json: ${frouxas.join(', ')}`);
  process.exit(1);
}

const exigidas = ['esbuild', '@google/clasp'];
const faltando = exigidas.filter((nome) => {
  const entrada = (lock.packages || {})[`node_modules/${nome}`];
  return !entrada || !entrada.resolved || !entrada.integrity;
});
if (faltando.length) {
  console.error(`sem resolved+integrity no lock: ${faltando.join(', ')}`);
  process.exit(1);
}

if (Number(lock.lockfileVersion) < 3) {
  console.error(`lockfileVersion ${lock.lockfileVersion} abaixo de 3`);
  process.exit(1);
}

console.log('DEPENDENCIAS FIXADAS: ok');
for (const nome of exigidas) {
  const entrada = lock.packages[`node_modules/${nome}`];
  console.log(`${nome} ${entrada.version}`);
}
console.log(`lockfileVersion ${lock.lockfileVersion}`);
