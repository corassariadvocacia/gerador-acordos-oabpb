import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const raiz = resolve(import.meta.dirname, '..');
const cliente = readFileSync(resolve(raiz, 'src/client/app.js'), 'utf8');

// Regressao real (ACO-00031): o formulario salvava, mostrava "acordo salvo" e
// parava. O operador nao tinha caminho para gerar a minuta nem para iniciar o
// fluxo, porque o quadro nao recarregava e o cartao nao abria.
test('depois de salvar, o operador e levado ao cartao do acordo', () => {
  const inicioDoHandler = cliente.indexOf("getElementById('acordo').addEventListener('submit'");
  assert.ok(inicioDoHandler > -1, 'o envio do formulario precisa continuar existindo');
  const fimDoHandler = cliente.indexOf('salvarAcordo(lerFormulario())', inicioDoHandler);
  assert.ok(fimDoHandler > inicioDoHandler, 'o handler precisa chamar salvarAcordo');
  const trecho = cliente.slice(inicioDoHandler, fimDoHandler);
  assert.match(trecho, /fecharModal\(\)/, 'o formulario precisa fechar depois de salvar');
  assert.match(trecho, /recarregarBoard\(\)/, 'o quadro precisa mostrar o acordo novo');
  assert.match(trecho, /abrirCartao\(resposta\.id_acordo\)/, 'o cartao do novo acordo precisa abrir');
});
