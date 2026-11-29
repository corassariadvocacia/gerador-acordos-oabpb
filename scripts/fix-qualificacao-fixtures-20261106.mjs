// Fixtures dos testes: o acordo de teste passa a ter a qualificação completa do executado
// (OAB, CPF, endereço), exigida pela petição do acordo desde 06/11/2026.
import fs from 'node:fs';
import path from 'node:path';
const raiz = process.argv[2];
let falhas = 0;
function trocar(rel, de, para) {
  const arq = path.join(raiz, rel);
  const original = fs.readFileSync(arq, 'utf8');
  const crlf = original.includes('\r\n');
  const s = original.replace(/\r\n/g, '\n');
  const n = s.split(de).length - 1;
  if (n !== 1) { console.error(`FALHA ${rel}: achado ${n}x -> ${de.slice(0, 80)}`); falhas++; return; }
  const novo = s.replace(de, () => para);
  fs.writeFileSync(arq, crlf ? novo.replace(/\n/g, '\r\n') : novo, 'utf8');
  console.log(`ok ${rel}`);
}
trocar('tests/apoio/appsScriptFalso.mjs',
  `    nomeExecutado: 'MARIA DE TESTE',
    processos: ['0800001-02.2026.4.05.8201'],`,
  `    nomeExecutado: 'MARIA DE TESTE',
    oab: '12345',
    cpf: '12345678909',
    enderecoExecutado: 'Rua das Acácias, 100, Bairro dos Estados, João Pessoa/PB, CEP 58030-000',
    processos: ['0800001-02.2026.4.05.8201'],`);
if (falhas) process.exit(1);
