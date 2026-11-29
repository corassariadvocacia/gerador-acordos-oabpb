// Prova que a interface SOBE: carrega o HTML publicado num DOM de verdade,
// simula a resposta do servidor e confere que o quadro e o nome do usuario
// aparecem. Nenhum teste de contrato pegaria isto — foi assim que o quadro
// ficou vazio em 17/09/2026 sem que nada acusasse.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';

const raiz = resolve(import.meta.dirname, '..');
const require = createRequire(import.meta.url);
const candidatos = [
  process.env.GERADOR_ACORDOS_DEPS,
  process.env.LOCALAPPDATA ? resolve(process.env.LOCALAPPDATA, 'gerador-acordos-deps') : ''
].filter(Boolean);

function carregarJsdom() {
  for (const candidato of candidatos) {
    try {
      return require(require.resolve('jsdom', { paths: [candidato] }));
    } catch {
      // tenta o proximo
    }
  }
  return null;
}

const jsdomModulo = carregarJsdom();

// Sem jsdom os tres testes abaixo eram pulados em silencio e `npm run check`
// terminava verde — foi assim em 23/09/2026, quando a pasta de dependencias
// sumiu. A ausencia agora reprova, com a instrucao de instalacao na mensagem.
test('jsdom esta instalado na pasta de dependencias (os testes de interface nao podem ser pulados)', () => {
  assert.ok(
    jsdomModulo,
    'JSDOM_AUSENTE: instale com `npm install --save-exact esbuild@0.25.12 @google/clasp@3.4.1 jsdom@30.1.1` ' +
      'em %LOCALAPPDATA%\\gerador-acordos-deps (ver README)'
  );
});

const ACORDOS = [
  {
    id_acordo: 'ACO-00099',
    nome_executado: 'MARIA DE TESTE',
    status: 'rascunho',
    valor_principal: 1234.56,
    processos: '0000000-00.2026.4.05.8201'
  }
];

test('a interface sobe, mostra o usuario e monta o quadro com o acordo', { skip: !jsdomModulo }, async () => {
  const { JSDOM } = jsdomModulo;
  const html = readFileSync(resolve(raiz, 'dist/Index.html'), 'utf8');
  const erros = [];

  const dom = new JSDOM(html, {
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    beforeParse(window) {
      // Duplo do google.script.run: responde o bootstrap e registra falhas.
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
          runner._sucesso({ usuario: { nome: 'Thiago', papel: 'administrador' }, acordos: ACORDOS });
          return runner;
        },
        registrarErroCliente(mensagem) {
          window.__errosRegistrados = (window.__errosRegistrados || []).concat(String(mensagem));
          return runner;
        }
      };
      window.google = { script: { run: runner } };
      window.addEventListener('error', (evento) => erros.push(String(evento.error || evento.message)));
    }
  });

  // O bundle registra o listener de DOMContentLoaded; o jsdom ja disparou o
  // dele ao terminar o parse, entao o proprio teste dispara.
  dom.window.document.dispatchEvent(new dom.window.Event('DOMContentLoaded'));
  await new Promise((pronto) => setTimeout(pronto, 50));

  assert.deepEqual(erros, [], `a interface levantou erro: ${erros.join(' | ')}`);
  assert.equal(
    dom.window.document.getElementById('usuario').textContent,
    'Thiago (administrador)',
    'o nome do usuario nao apareceu'
  );
  const colunas = dom.window.document.querySelectorAll('#board .coluna');
  assert.ok(colunas.length > 0, 'o quadro nao foi montado');
  const cartoes = dom.window.document.querySelectorAll('#board .cartao');
  assert.equal(cartoes.length, 1, 'o acordo salvo nao virou cartao no quadro');
  assert.match(cartoes[0].textContent, /MARIA DE TESTE/);
});

// O defeito que deixou o quadro vazio em 17/09/2026: a resposta chegou sem o
// usuario, o handler morreu, e a tela ficou azul sem explicacao. Com o quadro a
// prova de dado ruim, as colunas aparecem de qualquer jeito e o erro e
// registrado para quem cuida do sistema.
test('resposta incompleta nao apaga o quadro e fica registrada', { skip: !jsdomModulo }, async () => {
  const { JSDOM } = jsdomModulo;
  const html = readFileSync(resolve(raiz, 'dist/Index.html'), 'utf8');
  const dom = new JSDOM(html, {
    runScripts: 'dangerously',
    beforeParse(window) {
      const runner = {
        withSuccessHandler(fn) {
          runner._sucesso = fn;
          return runner;
        },
        withFailureHandler() {
          return runner;
        },
        getBootstrapData() {
          // Sem `usuario` e sem `acordos` — o caso que derrubava tudo.
          runner._sucesso({ versao: '1.0.0' });
          return runner;
        },
        registrarErroCliente(mensagem) {
          window.__errosRegistrados = (window.__errosRegistrados || []).concat(String(mensagem));
          return runner;
        }
      };
      window.google = { script: { run: runner } };
    }
  });
  dom.window.document.dispatchEvent(new dom.window.Event('DOMContentLoaded'));
  await new Promise((pronto) => setTimeout(pronto, 50));

  const colunas = dom.window.document.querySelectorAll('#board .coluna');
  assert.equal(colunas.length, 8, 'o quadro precisa aparecer mesmo sem dados');
  const registrados = dom.window.__errosRegistrados || [];
  assert.ok(
    registrados.some((texto) => texto.includes('sem usuario')),
    `a resposta incompleta nao foi registrada: ${JSON.stringify(registrados)}`
  );
});

// O defeito de 17/09/2026: a tela ficava azul e vazia, sem dizer nada. Se o
// servidor recusar, a recusa tem de aparecer para quem esta usando.
test('recusa do servidor aparece na tela em vez de pagina vazia', { skip: !jsdomModulo }, async () => {
  const { JSDOM } = jsdomModulo;
  const html = readFileSync(resolve(raiz, 'dist/Index.html'), 'utf8');
  const dom = new JSDOM(html, {
    runScripts: 'dangerously',
    beforeParse(window) {
      const runner = {
        withSuccessHandler() {
          return runner;
        },
        withFailureHandler(fn) {
          runner._falha = fn;
          return runner;
        },
        getBootstrapData() {
          runner._falha(new Error('ACESSO_RESTRITO'));
          return runner;
        }
      };
      window.google = { script: { run: runner } };
    }
  });
  dom.window.document.dispatchEvent(new dom.window.Event('DOMContentLoaded'));
  await new Promise((pronto) => setTimeout(pronto, 50));
  assert.match(
    dom.window.document.getElementById('mensagem').textContent,
    /ACESSO_RESTRITO/,
    'a recusa do servidor nao chegou a tela'
  );
});
