// Gate do leaf-p1-dedup: cada utilitario duplicado passa a ter uma unica
// declaracao em src/. Conta declaracoes, nao ocorrencias de texto em comentario.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

const raiz = resolve(import.meta.dirname, '../..');
const ALVOS = ['formatarDataBr', 'dataIso'];

function arquivosJs(diretorio) {
  const saida = [];
  for (const entrada of readdirSync(diretorio)) {
    const caminho = join(diretorio, entrada);
    if (statSync(caminho).isDirectory()) saida.push(...arquivosJs(caminho));
    else if (entrada.endsWith('.js')) saida.push(caminho);
  }
  return saida;
}

const declaracoes = new Map(ALVOS.map((nome) => [nome, []]));
const arquivos = arquivosJs(resolve(raiz, 'src'));
for (const arquivo of arquivos) {
  const texto = readFileSync(arquivo, 'utf8');
  for (const nome of ALVOS) {
    const padrao = new RegExp(`^\\s*(?:export\\s+)?function\\s+${nome}\\b`, 'gm');
    for (const achado of texto.matchAll(padrao)) {
      declaracoes.get(nome).push(`${arquivo.slice(raiz.length + 1)}:${texto.slice(0, achado.index).split('\n').length}`);
    }
  }
}

const duplicados = [...declaracoes.entries()].filter(([, locais]) => locais.length > 1);
if (duplicados.length) {
  for (const [nome, locais] of duplicados) console.error(`${nome} declarado ${locais.length}x: ${locais.join(', ')}`);
  process.exit(1);
}
const ausentes = [...declaracoes.entries()].filter(([, locais]) => locais.length === 0).map(([nome]) => nome);
if (ausentes.length) {
  console.error(`utilitario nao encontrado em src/: ${ausentes.join(', ')}`);
  process.exit(1);
}

console.log('SEM DUPLICACAO: ok');
for (const [nome, locais] of declaracoes) console.log(`${nome} -> ${locais[0]}`);
