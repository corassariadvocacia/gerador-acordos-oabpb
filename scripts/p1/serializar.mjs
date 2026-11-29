// Serializa comandos que escrevem artefatos compartilhados (`dist/` e
// `dist-diagnostico/`). Propriedade do driver da rodada P1: nenhum leaf altera
// este arquivo.
//
// Motivo: `npm run check` apaga e recria os dois diretorios de build. Dois
// leaves em paralelo rodando o mesmo comando no mesmo diretorio de trabalho
// podem ver o bundle do outro (ou um diretorio pela metade) e reprovar por
// corrida, nao por defeito. A trava e um diretorio criado com `mkdir`, que e
// atomico, e fica fora do git.
//
// Uso:
//   node scripts/p1/serializar.mjs -- npm run check
//   node scripts/p1/serializar.mjs -- node --test tests/seguranca.test.mjs

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const raiz = resolve(import.meta.dirname, '../..');
const trava = resolve(raiz, '.unlazy/gerador-acordos/build.lock');
const dono = resolve(trava, 'dono.json');
const ESPERA_MAXIMA_MS = 15 * 60 * 1000;
const INTERVALO_MS = 1000;
const OBSOLETA_MS = 10 * 60 * 1000;

const argumentos = process.argv.slice(2);
const separador = argumentos.indexOf('--');
const comando = (separador >= 0 ? argumentos.slice(separador + 1) : argumentos).filter(Boolean);

if (!comando.length) {
  console.error('USO: node scripts/p1/serializar.mjs -- <comando> [argumentos...]');
  process.exit(2);
}

const dormir = (ms) => {
  const sinal = new Int32Array(new SharedArrayBuffer(4));
  Atomics.wait(sinal, 0, 0, ms);
};

function liberar() {
  try {
    rmSync(trava, { recursive: true, force: true });
  } catch (erro) {
    console.error(`AVISO: nao foi possivel remover a trava ${trava}: ${erro.message}`);
  }
}

const inicio = Date.now();
let adquiriu = false;
while (!adquiriu) {
  try {
    mkdirSync(trava);
    writeFileSync(
      dono,
      JSON.stringify({ pid: process.pid, em: new Date().toISOString(), comando: comando.join(' ') }, null, 2),
      'utf8'
    );
    adquiriu = true;
  } catch (erro) {
    if (erro.code !== 'EEXIST') throw erro;
    // Trava obsoleta (dono morto e registro antigo) e removida; caso contrario,
    // espera a vez. O relogio do arquivo e a unica prova disponivel aqui.
    try {
      const registro = JSON.parse(readFileSync(dono, 'utf8'));
      const idade = Date.now() - Date.parse(registro.em);
      if (Number.isFinite(idade) && idade > OBSOLETA_MS) {
        console.error(`AVISO: removendo trava obsoleta de pid ${registro.pid} (${registro.em})`);
        liberar();
        continue;
      }
    } catch {
      // Trava sem registro legivel: espera o tempo normal em vez de removê-la.
    }
    if (Date.now() - inicio > ESPERA_MAXIMA_MS) {
      console.error(`TEMPO_ESGOTADO: a trava ${trava} nao foi liberada em ${ESPERA_MAXIMA_MS / 60000} min`);
      process.exit(2);
    }
    dormir(INTERVALO_MS);
  }
}

let codigo = 1;
try {
  const resultado = spawnSync(comando.join(' '), {
    cwd: raiz,
    shell: true,
    stdio: 'inherit',
    env: process.env
  });
  codigo = typeof resultado.status === 'number' ? resultado.status : 1;
  if (resultado.error) console.error(`FALHA AO EXECUTAR: ${resultado.error.message}`);
} finally {
  liberar();
}

if (existsSync(dono)) console.error('AVISO: a trava permaneceu depois da execucao');
console.error(`SERIALIZADO: "${comando.join(' ')}" terminou com codigo ${codigo}`);
process.exit(codigo);
