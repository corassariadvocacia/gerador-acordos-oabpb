import { createRequire } from 'node:module';
import { access, cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  ENTRYPOINTS_DIAGNOSTICO,
  ENTRYPOINTS_PRODUCAO,
  wrappers
} from './entrypoints.mjs';

const root = resolve(import.meta.dirname, '..');
const source = (relative) => resolve(root, relative);
// Dois artefatos, de fontes distintas do mesmo codigo: `dist` vai para o app
// publicado; `dist-diagnostico` inclui a rota de diagnostico e vai para um
// projeto Apps Script separado, usado so por quem mantem o sistema.
const diagnostico = process.argv.includes('--diagnostico');
const destino = diagnostico ? 'dist-diagnostico' : 'dist';
const entrypointsEsperados = diagnostico ? ENTRYPOINTS_DIAGNOSTICO : ENTRYPOINTS_PRODUCAO;
const destination = source(destino);
const resolver = createRequire(import.meta.url);
const candidates = [
  process.env.GERADOR_ACORDOS_DEPS,
  process.env.LOCALAPPDATA ? resolve(process.env.LOCALAPPDATA, 'gerador-acordos-deps') : '',
  root
].filter(Boolean);

let build;
let dependencyRoot = '';
for (const candidate of candidates) {
  try {
    await access(resolve(candidate, 'node_modules', 'esbuild'));
    const module = await import(pathToFileURL(resolver.resolve('esbuild', { paths: [candidate] })).href);
    dependencyRoot = candidate;
    build = module.build;
    break;
  } catch {
    // tenta o proximo diretorio de dependencias
  }
}
if (!build) throw new Error('ESBUILD_NOT_AVAILABLE');

async function bundle(entryPoint, globalName) {
  const result = await build({
    entryPoints: [source(entryPoint)],
    bundle: true,
    write: false,
    format: 'iife',
    globalName,
    platform: 'browser',
    nodePaths: [resolve(dependencyRoot, 'node_modules')],
    target: ['es2020'],
    legalComments: 'none',
    minify: false
  });
  return result.outputFiles[0].text;
}

await rm(destination, { recursive: true, force: true });
await mkdir(destination, { recursive: true });

// O bundle de diagnostico sai de uma entrada propria (`CodeDiagnostico.js`), que
// soma a superficie de producao ao harness de `src/tools/diagnostico.js`. A
// producao continua saindo de `Code.js`, que nao alcanca o harness.
const entradaServidor = diagnostico ? 'src/server/CodeDiagnostico.js' : 'src/server/Code.js';

const [serverBundle, clientBundle, exportBundle, template, styles] = await Promise.all([
  bundle(entradaServidor, 'GeradorAcordosServer'),
  bundle('src/client/app.js', 'GeradorAcordosClient'),
  bundle('src/client/exports.js', 'GeradorAcordosExports'),
  readFile(source('src/client/Index.html'), 'utf8'),
  readFile(source('src/client/styles.css'), 'utf8')
]);

const entrypoints = wrappers(entrypointsEsperados, diagnostico);

const html = template
  .replace('<!-- APP_STYLES -->', `<style>${styles}</style>`)
  .replace('<!-- CLIENT_SCRIPTS -->', `<script>${exportBundle}</script><script>${clientBundle}</script>`);

await Promise.all([
  writeFile(resolve(destination, 'Code.js'), `${serverBundle}\n${entrypoints}\n`, 'utf8'),
  writeFile(resolve(destination, 'Index.html'), html, 'utf8'),
  cp(source('appsscript.json'), resolve(destination, 'appsscript.json'))
]);
console.log(
  `build ok: ${destino}/Code.js e ${destino}/Index.html — ${entrypointsEsperados.length} entrypoints` +
    (diagnostico ? ' (inclui executarDiagnostico)' : ' (sem rota de diagnostico)')
);
