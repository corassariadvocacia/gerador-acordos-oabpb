// Fixture do teste de cliente P2: acordo com qualificação completa e conferência do endereço no formulário.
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
trocar('tests/cliente-p2.test.mjs',
  `    nome_executado: 'JOSE DE TESTE',
    cpf: '',
    oab: '12345',
    whatsapp: '',`,
  `    nome_executado: 'JOSE DE TESTE',
    cpf: '12345678909',
    oab: '12345',
    whatsapp: '',
    endereco_executado: 'Rua das Acácias, 100, João Pessoa/PB, CEP 58030-000',
    email_executado: 'jose@exemplo.com',`);
trocar('tests/cliente-p2.test.mjs',
  `  assert.equal(form.querySelector('[name=nomeExecutado]').value, 'JOSE DE TESTE');`,
  `  assert.equal(form.querySelector('[name=nomeExecutado]').value, 'JOSE DE TESTE');
  // Qualificação completa (petição do acordo, 06/11/2026) volta preenchida na edição.
  assert.equal(form.querySelector('[name=enderecoExecutado]').value, 'Rua das Acácias, 100, João Pessoa/PB, CEP 58030-000');
  assert.equal(form.querySelector('[name=emailExecutado]').value, 'jose@exemplo.com');`);
if (falhas) process.exit(1);
