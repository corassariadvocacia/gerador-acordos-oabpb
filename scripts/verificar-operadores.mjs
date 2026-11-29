// Confere que os operadores informados entraram com o papel certo e que o
// acesso a base, ao acervo e ao template foi aplicado sem falha.
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const evidencias = resolve(process.argv[2] || 'docs/qa/evidencia-t18');

const ESPERADOS = [
  { email: 'assessor@exemplo.com', papel: 'autorizador' },
  { email: 'operadora1@exemplo.com', papel: 'operador' },
  { email: 'operadora2@exemplo.com', papel: 'operador' }
];

function falhar(mensagem) {
  console.error(`OPERADORES FALHOU: ${mensagem}`);
  process.exit(1);
}

function ler(nome) {
  try {
    return JSON.parse(readFileSync(join(evidencias, nome), 'utf8'));
  } catch (erro) {
    falhar(`nao consegui ler ${nome}: ${erro.message}`);
  }
}

const cadastro = ler('EVIDENCIA-OPERADORES.json');
const compartilhamento = ler('EVIDENCIA-COMPARTILHAMENTO.json');

const porEmail = new Map(
  (cadastro.aplicados || []).map((linha) => [String(linha.email).toLowerCase(), linha])
);
for (const esperado of ESPERADOS) {
  const registrado = porEmail.get(esperado.email);
  if (!registrado) falhar(`operador nao cadastrado: ${esperado.email}`);
  if (String(registrado.papel) !== esperado.papel) {
    falhar(`${esperado.email} ficou como ${registrado.papel}, esperado ${esperado.papel}`);
  }
}

const concedidos = new Map(
  (compartilhamento.aplicados || []).map((linha) => [String(linha.email).toLowerCase(), linha])
);
const semAcesso = [];
for (const esperado of ESPERADOS) {
  const linha = concedidos.get(esperado.email);
  if (!linha || linha.base !== 'ok' || linha.acervo !== 'ok' || linha.template !== 'ok') {
    semAcesso.push(`${esperado.email} (${linha ? `${linha.base}/${linha.acervo}/${linha.template}` : 'ausente'})`);
  }
}
if (semAcesso.length) falhar(`sem acesso completo: ${semAcesso.join(' | ')}`);

console.log(
  `OPERADORES OK: ${ESPERADOS.length} cadastrados com papel conferido e acesso aplicado ` +
    `(base e acervo como Editor, template como Viewer)`
);
