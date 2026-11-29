// Confere que a base, o acervo e o template foram compartilhados com todas as
// contas ativas, e que nenhuma conta ficou com falha.
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const evidencias = resolve(process.argv[2] || 'docs/qa/evidencia-t17');

function falhar(mensagem) {
  console.error(`COMPARTILHAMENTO FALHOU: ${mensagem}`);
  process.exit(1);
}

function ler(nome) {
  try {
    return JSON.parse(readFileSync(join(evidencias, nome), 'utf8'));
  } catch (erro) {
    falhar(`nao consegui ler ${nome}: ${erro.message}`);
  }
}

const compartilhamento = ler('EVIDENCIA-COMPARTILHAMENTO.json');
const usuarios = ler('EVIDENCIA-USUARIOS.json');

const ativos = (usuarios.usuarios || [])
  .filter((u) => String(u.ativo || '').toLowerCase() !== 'nao')
  .map((u) => String(u.email || '').trim().toLowerCase())
  .filter(Boolean);

if (!ativos.length) falhar('a lista de autorizados ativos veio vazia');

const aplicados = new Map(
  (compartilhamento.aplicados || []).map((linha) => [String(linha.email).toLowerCase(), linha])
);

const faltando = ativos.filter((email) => !aplicados.has(email));
if (faltando.length) falhar(`sem compartilhamento: ${faltando.join(', ')}`);

const comFalha = (compartilhamento.aplicados || []).filter(
  (linha) => linha.base !== 'ok' || linha.acervo !== 'ok' || linha.template !== 'ok'
);
if (comFalha.length) {
  falhar(
    'falha ao compartilhar: ' +
      comFalha.map((l) => `${l.email} (base=${l.base}, acervo=${l.acervo}, template=${l.template})`).join(' | ')
  );
}

console.log(
  `COMPARTILHAMENTO OK: ${ativos.length} conta(s) ativa(s) com Editor na base e no acervo e Viewer no template`
);
