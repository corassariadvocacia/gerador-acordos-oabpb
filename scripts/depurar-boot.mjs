// Depuracao do carregamento da interface: mostra o que o cliente registrou e
// como ficou o quadro, sem depender do navegador de ninguem.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';

const raiz = resolve(import.meta.dirname, '..');
const require = createRequire(import.meta.url);
const deps = process.env.GERADOR_ACORDOS_DEPS || resolve(process.env.LOCALAPPDATA, 'gerador-acordos-deps');
const { JSDOM } = require(require.resolve('jsdom', { paths: [deps] }));
const html = readFileSync(resolve(raiz, 'dist/Index.html'), 'utf8');

const cenario = process.argv[2] || 'completo';
const dom = new JSDOM(html, {
  runScripts: 'dangerously',
  pretendToBeVisual: true,
  beforeParse(window) {
    window.__logs = [];
    window.addEventListener('error', (e) => window.__logs.push(`window.error: ${e.message}`));
    const runner = {
      withSuccessHandler(fn) {
        runner._sucesso = fn;
        return runner;
      },
      withFailureHandler(fn) {
        runner._falha = fn;
        return runner;
      },
      getBootstrapData() {
        try {
          runner._sucesso(
            cenario === 'incompleto'
              ? { versao: '1.0.0' }
              : {
                  usuario: { nome: 'Thiago', papel: 'administrador' },
                  acordos: [{ id_acordo: 'ACO-1', nome_executado: 'MARIA', status: 'rascunho', valor_principal: 10 }]
                }
          );
        } catch (erro) {
          window.__logs.push(`excecao no handler: ${erro && erro.message ? erro.message : erro}`);
          throw erro;
        }
        return runner;
      },
      registrarErroCliente(mensagem) {
        window.__logs.push(`registrado: ${mensagem}`);
        return runner;
      }
    };
    window.google = { script: { run: runner } };
  }
});

dom.window.document.dispatchEvent(new dom.window.Event('DOMContentLoaded'));
await new Promise((pronto) => setTimeout(pronto, 60));

console.log('cenario:', cenario);
console.log('logs:', JSON.stringify(dom.window.__logs, null, 2));
console.log('usuario:', JSON.stringify(dom.window.document.getElementById('usuario').textContent));
console.log('mensagem:', JSON.stringify(dom.window.document.getElementById('mensagem').textContent));
console.log('colunas:', dom.window.document.querySelectorAll('#board .coluna').length);
console.log('cartoes:', dom.window.document.querySelectorAll('#board .cartao').length);
