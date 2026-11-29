// Confere o estado real do acervo depois da renomeacao: nenhuma pasta de caso
// pode continuar carregando o marcador de concluido. O oraculo e o disco, e
// nao o relatorio da operacao.
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const acervo = resolve(process.argv[2] || '.');
// O acervo tem 11 pastas de mes: 11. NOVEMBRO nao existe.
const MESES_MINIMO = 11;

// Formulacao propria, e nao a mesma funcao do aplicativo: se a regra do app
// deixar de reconhecer alguma forma do marcador, este teste ainda acusa.
const MARCADOR = /-\s*OK\s*$/i;

function falhar(mensagem) {
  console.error(`RENOMEACAO FALHOU: ${mensagem}`);
  process.exit(1);
}

function existePasta(raiz, mes, nome) {
  try {
    return readdirSync(join(raiz, mes), { withFileTypes: true }).some(
      (entrada) => entrada.isDirectory() && entrada.name === nome
    );
  } catch {
    return false;
  }
}

const meses = readdirSync(acervo, { withFileTypes: true }).filter(
  (entrada) => entrada.isDirectory() && /^\d\d\. /.test(entrada.name)
);
if (meses.length < MESES_MINIMO) {
  falhar(`esperava ao menos ${MESES_MINIMO} pastas de mes, encontrei ${meses.length}`);
}

const restantes = [];
let casos = 0;
for (const mes of meses) {
  for (const entrada of readdirSync(join(acervo, mes.name), { withFileTypes: true })) {
    if (!entrada.isDirectory()) continue;
    casos += 1;
    if (MARCADOR.test(entrada.name.trim())) restantes.push(`${mes.name}/${entrada.name}`);
  }
}
if (restantes.length) {
  falhar(
    `ainda restam ${restantes.length} pasta(s) com marcador de concluido no nome: ` +
      restantes.slice(0, 3).join(' | ')
  );
}

// O oraculo e o disco, nao o relatorio. Duas execucoes concorrentes gravaram
// evidencia com o mesmo nome e uma sobrescreveu a outra: a soma registrada
// (207) nao reconstroi o total renomeado (218). O que importa e que nao restou
// marcador e que nenhum destino registrado ficou sem pasta.
const registros = [];
for (const entrada of readdirSync(acervo, { withFileTypes: true })) {
  if (!entrada.isFile() || !entrada.name.startsWith('EVIDENCIA-RENOMEACAO')) continue;
  const conteudo = JSON.parse(readFileSync(join(acervo, entrada.name), 'utf8'));
  // O arquivo de desfazer nao tem lista de renomeacoes.
  if (!Array.isArray(conteudo.renomeadas)) continue;
  registros.push({ arquivo: entrada.name, ...conteudo });
}
if (!registros.length) falhar('nenhum registro de renomeacao encontrado no acervo');

const pendentes = registros.flatMap((registro) => registro.pendentes || []);
if (pendentes.length) {
  falhar(
    `a operacao deixou pendencia aberta: ` +
      pendentes.map((p) => `${p.pasta} (${p.motivo})`).join(' | ')
  );
}

let registradas = 0;
const destinosAusentes = [];
for (const registro of registros) {
  for (const item of registro.renomeadas) {
    registradas += 1;
    if (!existePasta(acervo, item.mes, item.para)) {
      destinosAusentes.push(`${registro.arquivo}: ${item.mes}/${item.para}`);
    }
  }
}
if (destinosAusentes.length) {
  falhar(
    `${destinosAusentes.length} destino(s) registrado(s) sem pasta correspondente: ` +
      destinosAusentes.slice(0, 3).join(' | ')
  );
}

console.log(
  `RENOMEACAO OK: 0 pastas com marcador, ${registradas} renomeacoes registradas conferidas ` +
    `em ${registros.length} relatorio(s), ${casos} casos no acervo`
);
