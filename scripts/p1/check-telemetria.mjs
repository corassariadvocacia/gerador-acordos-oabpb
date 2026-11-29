// Gate do leaf-p1-telemetria: a telemetria da interface tem teto de tamanho,
// continua exigindo conta autenticada e segue coberta por teste nomeado.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const raiz = resolve(import.meta.dirname, '../..');
const testes = resolve(raiz, 'tests/seguranca.test.mjs');

let saida = '';
try {
  saida = execFileSync(process.execPath, ['--test', 'tests/seguranca.test.mjs'], {
    cwd: raiz,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe']
  });
} catch (erro) {
  console.error('a suite de seguranca falhou');
  console.error(String(erro.stdout || '').slice(-1500));
  process.exit(1);
}

if (!/fail 0/.test(saida)) {
  console.error('a suite de seguranca nao reportou fail 0');
  process.exit(1);
}
if (!/teto de tamanho/i.test(saida)) {
  console.error('nenhum teste nomeado comprova o teto de tamanho da telemetria');
  process.exit(1);
}

const fonte = readFileSync(testes, 'utf8');
if (!/teto de tamanho/i.test(fonte)) {
  console.error('o teste do teto nao esta no arquivo de seguranca');
  process.exit(1);
}

console.log('TELEMETRIA LIMITADA: ok');
console.log('suite de seguranca: fail 0; teste de teto presente');
