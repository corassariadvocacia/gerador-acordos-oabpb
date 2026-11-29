// Correção (06/11/2026): as anuidades selecionadas no formulário passam a constar da CLÁUSULA
// PRIMEIRA do acordo. Uso: node fix-anuidades-acordo-20261106.mjs <raiz-do-projeto>
import fs from 'node:fs';
import path from 'node:path';

const raiz = process.argv[2];
let falhas = 0;
function editar(rel, trocas) {
  const arq = path.join(raiz, rel);
  const original = fs.readFileSync(arq, 'utf8');
  const crlf = original.includes('\r\n');
  let s = original.replace(/\r\n/g, '\n');
  for (const [de, para] of trocas) {
    const n = s.split(de).length - 1;
    if (n !== 1) { console.error(`FALHA ${rel}: esperado 1x, achado ${n}x -> ${de.slice(0, 80)}`); falhas++; continue; }
    s = s.replace(de, () => para);
  }
  if (falhas) return;
  if (crlf) s = s.replace(/\n/g, '\r\n');
  fs.writeFileSync(arq, s, 'utf8');
  console.log(`ok ${rel}`);
}

editar('src/lib/clausulas.js', [
  [`export function clausulaPrimeira(acordo) {
  const rotulos = new Map();
  for (const exercicio of acordo.exercicios || []) {
    const chave = exercicio.bloco || 1;
    if (!rotulos.has(chave)) rotulos.set(chave, exercicio.rotulo || '');
  }`,
  `// ANUIDADES NO TEXTO DO ACORDO (06/11/2026). O formulário envia só os anos marcados ({ ano }), sem
// rótulo de bloco; a Cláusula Primeira usava apenas o rótulo e, sem ele, saía o genérico "anuidades
// inadimplidas" — os exercícios negociados não apareciam no documento. Agora a descrição é montada
// a partir dos anos: consecutivos (3 ou mais) viram intervalo, os demais são listados, e o artigo
// concorda com o número ("à anuidade de 2021" / "às anuidades de 2020 a 2024"). Rótulo explícito
// do bloco, quando existir, continua prevalecendo (acordos antigos e blocos descritos à mão).
export function descreverExercicios(anos) {
  const lista = [...new Set((anos || []).map(Number).filter((a) => Number.isInteger(a) && a > 0))]
    .sort((a, b) => a - b);
  if (!lista.length) return '';
  const faixas = [];
  for (const ano of lista) {
    const ultima = faixas[faixas.length - 1];
    if (ultima && ano === ultima.fim + 1) ultima.fim = ano;
    else faixas.push({ inicio: ano, fim: ano });
  }
  const itens = [];
  for (const { inicio, fim } of faixas) {
    if (fim - inicio >= 2) itens.push(\`\${inicio} a \${fim}\`);
    else for (let ano = inicio; ano <= fim; ano++) itens.push(String(ano));
  }
  const enumeracao = itens.length === 1
    ? itens[0]
    : \`\${itens.slice(0, -1).join(', ')} e \${itens[itens.length - 1]}\`;
  return lista.length === 1 ? \`anuidade de \${enumeracao}\` : \`anuidades de \${enumeracao}\`;
}

// "às anuidades de 2020 a 2024" | "à anuidade de 2021" | "às <rótulo>" | "às anuidades inadimplidas"
function referenciaDoBloco(rotulo, anos) {
  if (String(rotulo || '').trim()) return \`às \${String(rotulo).trim()}\`;
  const descricao = descreverExercicios(anos);
  if (!descricao) return 'às anuidades inadimplidas';
  return descricao.startsWith('anuidade de') ? \`à \${descricao}\` : \`às \${descricao}\`;
}

export function clausulaPrimeira(acordo) {
  const rotulos = new Map();
  const anosPorBloco = new Map();
  for (const exercicio of acordo.exercicios || []) {
    const chave = exercicio.bloco || 1;
    if (!rotulos.has(chave) || (!rotulos.get(chave) && exercicio.rotulo)) rotulos.set(chave, exercicio.rotulo || '');
    if (!anosPorBloco.has(chave)) anosPorBloco.set(chave, []);
    anosPorBloco.get(chave).push(exercicio.ano);
  }`],
  [`        const descricao = rotulos.get(bloco) || \`anuidades do bloco \${bloco}\`;`,
   `        const temDescricao = Boolean(rotulos.get(bloco)) || (anosPorBloco.get(bloco) || []).length > 0;
        const referencia = temDescricao
          ? referenciaDoBloco(rotulos.get(bloco), anosPorBloco.get(bloco))
          : \`às anuidades do bloco \${bloco}\`;`],
  [`            ? \`, correspondente a parte do objeto do processo de execução em epígrafe, referente às \${descricao}, conforme Certidão de Dívida Ativa acostada aos autos.\`
            : \`, também integrante do objeto da presente execução, referente às \${descricao}.\`;`,
   `            ? \`, correspondente a parte do objeto do processo de execução em epígrafe, referente \${referencia}, conforme Certidão de Dívida Ativa acostada aos autos.\`
            : \`, também integrante do objeto da presente execução, referente \${referencia}.\`;`],
  [`  const descricao = [...rotulos.values()][0] || 'anuidades inadimplidas';
  return (
    \`\${cabecalho}no valor total de \` +
    \`\${formatarBRL(acordo.valorPrincipal)} (\${valorPorExtenso(acordo.valorPrincipal)}), \` +
    \`objeto do processo de execução em epígrafe, referente às \${descricao}, conforme \` +`,
   `  const blocoUnico = blocos[0] || 1;
  const referencia = referenciaDoBloco(rotulos.get(blocoUnico), anosPorBloco.get(blocoUnico));
  return (
    \`\${cabecalho}no valor total de \` +
    \`\${formatarBRL(acordo.valorPrincipal)} (\${valorPorExtenso(acordo.valorPrincipal)}), \` +
    \`objeto do processo de execução em epígrafe, referente \${referencia}, conforme \` +`],
]);

if (falhas) { console.error(`${falhas} troca(s) falharam — arquivo NÃO alterado`); process.exit(1); }
console.log('TODAS AS TROCAS APLICADAS');
