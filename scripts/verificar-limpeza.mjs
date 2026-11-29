// Confere o relatorio da limpeza: nao sobrou acordo de teste na base nem pasta
// de teste no acervo.
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const pasta = resolve(process.argv[2] || 'docs/qa/evidencia');

function falhar(mensagem) {
  console.error(`LIMPEZA FALHOU: ${mensagem}`);
  process.exit(1);
}

let relatorio;
try {
  relatorio = JSON.parse(readFileSync(join(pasta, 'EVIDENCIA-LIMPEZA.json'), 'utf8'));
} catch (erro) {
  falhar(`nao consegui ler EVIDENCIA-LIMPEZA.json em ${pasta}: ${erro.message}`);
}

const base = relatorio.base || {};
const acervo = relatorio.acervo || {};

if (relatorio.evidencia_erro) falhar(`a propria limpeza nao conseguiu gravar evidencia`);
if (!Array.isArray(base.removidos) || base.removidos.length === 0) {
  falhar('a limpeza nao removeu nenhuma linha, entao nao ha o que certificar');
}
if (Array.isArray(base.restantes) && base.restantes.length) {
  falhar(`ainda restam acordos de teste na base: ${base.restantes.join(', ')}`);
}
if (Number(base.por_aba && base.por_aba.Acordos) !== base.removidos.length) {
  falhar(
    `foram ${base.removidos.length} acordos identificados e ` +
      `${base.por_aba && base.por_aba.Acordos} linhas removidas da aba Acordos`
  );
}
if (Array.isArray(acervo.restantes) && acervo.restantes.length) {
  falhar(`ainda restam pastas de teste no acervo: ${acervo.restantes.join(', ')}`);
}

console.log(
  `LIMPEZA OK: ${base.removidos.length} acordo(s) de teste removido(s) da base e ` +
    `${(acervo.removidas || []).length} pasta(s) do acervo, sem residuo`
);
