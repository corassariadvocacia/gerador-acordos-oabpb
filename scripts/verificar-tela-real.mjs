// Junta as duas metades num teste ponta a ponta, sem navegador de ninguem:
// pega o payload REAL que o servidor entregou (gravado por ?teste=bootstrap no
// acervo) e o entrega ao cliente REAL, rodando num DOM de verdade. Se o quadro
// montar os cartoes com esse payload, a tela funciona.
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createRequire } from 'node:module';

const acervo = resolve(process.argv[2] || '.');
const raiz = resolve(import.meta.dirname, '..');
const require = createRequire(import.meta.url);
const deps =
  process.env.GERADOR_ACORDOS_DEPS || resolve(process.env.LOCALAPPDATA, 'gerador-acordos-deps');
const { JSDOM } = require(require.resolve('jsdom', { paths: [deps] }));

function falhar(mensagem) {
  console.error(`TELA FALHOU: ${mensagem}`);
  process.exit(1);
}

// 1) O payload real, gravado pelo proprio servidor.
const diagnosticos = readdirSync(acervo).filter(
  (nome) => nome.startsWith('DIAGNOSTICO') && nome.endsWith('.json')
);
if (!diagnosticos.length) falhar(`nenhum diagnostico em ${acervo}`);

let payload = null;
for (const nome of diagnosticos) {
  const conteudo = JSON.parse(readFileSync(join(acervo, nome), 'utf8'));
  if (conteudo.modo === 'bootstrap' && conteudo.resultado) payload = conteudo.resultado;
}
if (!payload) falhar('nao encontrei diagnostico do modo bootstrap');
if (payload.modo_falhou) falhar(`o carregamento falhou: ${payload.erro}`);

// 2) O cliente real, num DOM de verdade, com esse payload.
const html = readFileSync(resolve(raiz, 'dist/Index.html'), 'utf8');
const erros = [];
const dom = new JSDOM(html, {
  runScripts: 'dangerously',
  pretendToBeVisual: true,
  beforeParse(window) {
    window.addEventListener('error', (evento) => erros.push(String(evento.message)));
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
        runner._sucesso(payload);
        return runner;
      },
      registrarErroCliente(mensagem) {
        erros.push(String(mensagem));
        return runner;
      },
      registrarCargaOk() {
        return runner;
      }
    };
    window.google = { script: { run: runner } };
  }
});

dom.window.document.dispatchEvent(new dom.window.Event('DOMContentLoaded'));
await new Promise((pronto) => setTimeout(pronto, 80));

const documento = dom.window.document;
const usuario = documento.getElementById('usuario').textContent;
const colunas = documento.querySelectorAll('#board .coluna').length;
const cartoes = documento.querySelectorAll('#board .cartao').length;
const acordos = Array.isArray(payload.acordos) ? payload.acordos.length : 0;

if (erros.length) falhar(`a interface registrou erro: ${erros.join(' | ')}`);
if (!usuario) falhar('o nome do usuario nao apareceu no cabecalho');
if (colunas !== 9) falhar(`o quadro montou ${colunas} colunas, esperado 9`);
if (cartoes !== acordos) {
  falhar(`o quadro montou ${cartoes} cartoes para ${acordos} acordos recebidos`);
}

console.log(
  `TELA OK: ${cartoes} cartoes em ${colunas} colunas, usuario "${usuario}", ` +
    'payload real do servidor renderizado pelo cliente real'
);
