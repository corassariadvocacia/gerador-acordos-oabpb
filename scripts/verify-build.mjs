import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { ENTRYPOINTS_DIAGNOSTICO, ENTRYPOINTS_PRODUCAO } from './entrypoints.mjs';

const root = resolve(import.meta.dirname, '..');
// Uso: `node scripts/verify-build.mjs` confere o bundle de producao (dist);
// `node scripts/verify-build.mjs dist-diagnostico --diagnostico` confere o de
// diagnostico. A mesma lista que o build usa e a lista conferida aqui.
const diagnostico = process.argv.includes('--diagnostico');
const destino = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'dist';
const esperados = diagnostico ? ENTRYPOINTS_DIAGNOSTICO : ENTRYPOINTS_PRODUCAO;
const dist = resolve(root, destino);
const erros = [];

for (const arquivo of ['Code.js', 'Index.html', 'appsscript.json']) {
  if (!existsSync(resolve(dist, arquivo))) erros.push(`${destino}/${arquivo} ausente`);
}

const code = existsSync(resolve(dist, 'Code.js')) ? readFileSync(resolve(dist, 'Code.js'), 'utf8') : '';

// Conjunto exato: os wrappers sao as unicas declaracoes de funcao na coluna 0
// (o resto do bundle vive indentado dentro do IIFE). Faltar entrypoint deixa o
// app quebrado; sobrar entrypoint significa codigo exposto sem decisao.
const declaradas = [...code.matchAll(/^function ([A-Za-z_$][\w$]*)\s*\(/gm)].map((m) => m[1]);
const faltando = esperados.filter((nome) => !declaradas.includes(nome));
const extras = declaradas.filter((nome) => !esperados.includes(nome));
if (faltando.length) erros.push(`entrypoint ausente no bundle: ${faltando.join(', ')}`);
if (extras.length) erros.push(`entrypoint nao declarado no bundle: ${extras.join(', ')}`);

// A rota de diagnostico nao pode existir em producao, e precisa existir no
// bundle de diagnostico: e o que separa o app publicado do projeto de apoio.
const temRota = /parameter\.teste/.test(code);
if (!diagnostico && temRota) erros.push('bundle de producao contem rota de diagnostico (parameter.teste)');
if (diagnostico && !temRota) erros.push('bundle de diagnostico sem rota (parameter.teste)');

// O diagnostico so pode agir com a chave ligada: a leitura da Script Property
// tem de estar no bundle de diagnostico.
if (diagnostico && !code.includes('DIAGNOSTICO_ATIVO')) {
  erros.push('bundle de diagnostico sem a trava DIAGNOSTICO_ATIVO');
}
if (/\bimport\s|\bexport\s/.test(code)) erros.push('bundle contem import/export, que o Apps Script nao aceita');

const html = existsSync(resolve(dist, 'Index.html')) ? readFileSync(resolve(dist, 'Index.html'), 'utf8') : '';
if (!html.includes('<style>')) erros.push('Index.html sem estilos embutidos');
if (!html.includes('GeradorAcordosClient')) erros.push('Index.html sem o script do cliente');
if (html.includes('<!-- APP_STYLES -->')) erros.push('Index.html com marcador de estilo nao substituido');

if (erros.length) {
  console.error('VERIFICACAO DO BUILD FALHOU:');
  for (const e of erros) console.error(` - ${e}`);
  process.exit(1);
}
console.log(
  `BUILD VERIFICADO (${destino}): ${esperados.length} entrypoints exatos, ` +
    `${diagnostico ? 'com' : 'sem'} rota de diagnostico, sem import/export e html autocontido`
);
