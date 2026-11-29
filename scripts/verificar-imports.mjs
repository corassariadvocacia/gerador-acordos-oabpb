// Pega a classe de defeito que derrubou a rodada de 21:48 de 16/09/2026:
// `proximoId` foi chamado em Code.js sem estar na lista de importacao. Nem
// `npm run build` nem `verify-build.mjs` pegam isso, porque o bundle resolve
// nomes so em tempo de execucao; o erro so aparece quando alguem abre o app.
//
// Regra: se um nome e exportado por algum modulo do projeto, e um arquivo o
// chama como funcao sem importa-lo nem defini-lo, isso e defeito.
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const raiz = resolve(process.argv[2] || 'src');

// Globais que existem no ambiente do Apps Script e nao vem de importacao.
const GLOBAIS = new Set([
  'SpreadsheetApp', 'DriveApp', 'DocumentApp', 'Utilities', 'PropertiesService',
  'LockService', 'Session', 'ScriptApp', 'UrlFetchApp', 'HtmlService',
  'ContentService', 'CacheService', 'MimeType', 'Drive', 'Logger', 'console'
]);

function listarJs(diretorio) {
  const saida = [];
  for (const entrada of readdirSync(diretorio, { withFileTypes: true })) {
    const caminho = join(diretorio, entrada.name);
    if (entrada.isDirectory()) saida.push(...listarJs(caminho));
    else if (entrada.name.endsWith('.js')) saida.push(caminho);
  }
  return saida;
}

// Analisa codigo, nao prosa: comentario de linha inteira citando uma funcao
// (ex.: "vem da planilha (nome, CNJ)") era lido como chamada e reprovava o
// arquivo. O corte e conservador — so linhas que comecam com // — para nao
// mexer em string que contenha "//".
function semComentariosDeLinha(texto) {
  return texto
    .split('\n')
    .map((linha) => (/^\s*\/\//.test(linha) ? '' : linha))
    .join('\n');
}

const arquivos = listarJs(raiz);
const exportados = new Set();
const definidos = new Map();
const importados = new Map();
const conteudo = new Map();

for (const arquivo of arquivos) {
  const texto = semComentariosDeLinha(readFileSync(arquivo, 'utf8'));
  conteudo.set(arquivo, texto);
  const definidosAqui = new Set();

  const registrar = (nome, tambemExporta) => {
    definidosAqui.add(nome);
    if (tambemExporta) exportados.add(nome);
  };

  for (const m of texto.matchAll(/export\s+(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/g)) {
    registrar(m[1], true);
  }
  for (const m of texto.matchAll(/export\s+(?:const|let|var)\s+([A-Za-z_$][\w$]*)/g)) {
    registrar(m[1], true);
  }
  for (const m of texto.matchAll(/\bfunction\s+([A-Za-z_$][\w$]*)/g)) registrar(m[1], false);
  for (const m of texto.matchAll(/\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=/g)) {
    registrar(m[1], false);
  }

  const importadosAqui = new Set();
  for (const m of texto.matchAll(/import\s*\{([^}]*)\}\s*from/g)) {
    for (const parte of m[1].split(',')) {
      const pedacos = parte.split(/\s+as\s+/).map((s) => s.trim()).filter(Boolean);
      if (pedacos.length) importadosAqui.add(pedacos[pedacos.length - 1]);
    }
  }
  definidos.set(arquivo, definidosAqui);
  importados.set(arquivo, importadosAqui);
}

const problemas = [];
for (const [arquivo, texto] of conteudo) {
  const disponiveis = new Set([
    ...(definidos.get(arquivo) || []),
    ...(importados.get(arquivo) || []),
    ...GLOBAIS
  ]);
  for (const nome of exportados) {
    if (disponiveis.has(nome)) continue;
    // Chama como funcao e nao e propriedade de outro objeto.
    if (new RegExp(`(^|[^\\w$.])${nome}\\s*\\(`, 'm').test(texto)) {
      const relativo = arquivo.slice(raiz.length + 1);
      problemas.push(`${relativo}: chama ${nome}() sem importar nem definir`);
    }
  }
}

if (problemas.length) {
  console.error(`IMPORTS FALHOU: ${problemas.length} chamada(s) sem origem`);
  for (const problema of problemas) console.error(`  ${problema}`);
  process.exit(1);
}

console.log(`IMPORTS OK: ${arquivos.length} arquivos conferidos em ${raiz}`);
