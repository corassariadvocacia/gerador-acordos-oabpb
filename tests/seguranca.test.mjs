// Contencao do P0 (18/09/2026).
//
// Duas provas, na mesma suite:
// 1) a sanitizacao da interface (modulo puro), contra injecao de HTML e de
//    endereco javascript:;
// 2) o servidor, com um Apps Script falso em memoria: nenhuma conta fora da
//    lista provoca escrita, nao existe rota de diagnostico em producao e o
//    ambiente nao nasce para quem nao e o titular configurado.

import test from 'node:test';
import assert from 'node:assert/strict';
import { escaparHtml, urlSegura } from '../src/lib/segurancaHtml.js';
import { ESTRUTURA, PARAMETROS_PADRAO } from '../src/server/folhas.js';
import { ENTRYPOINTS_PRODUCAO } from '../scripts/entrypoints.mjs';

// ------------------------------------------------------------------ sanitizacao

test('escaparHtml transforma marcacao em texto, sem deixar tag executavel', () => {
  const ataque = '<img src=x onerror="alert(1)">';
  const saida = escaparHtml(ataque);
  assert.equal(saida.includes('<'), false);
  assert.equal(saida.includes('>'), false);
  assert.equal(saida, '&lt;img src=x onerror=&quot;alert(1)&quot;&gt;');
});

test('escaparHtml trata aspas simples, nulo e indefinido', () => {
  assert.equal(escaparHtml("O'Brien"), 'O&#39;Brien');
  assert.equal(escaparHtml(null), '');
  assert.equal(escaparHtml(undefined), '');
  assert.equal(escaparHtml(0), '0');
});

test('urlSegura aceita apenas https de host do Google', () => {
  assert.equal(
    urlSegura('https://docs.google.com/document/d/abc/edit'),
    'https://docs.google.com/document/d/abc/edit'
  );
  assert.equal(urlSegura('https://drive.google.com/file/d/abc/view'), 'https://drive.google.com/file/d/abc/view');
});

test('urlSegura recusa javascript, http puro, host estranho e vazio', () => {
  assert.equal(urlSegura('javascript:alert(1)'), '');
  assert.equal(urlSegura('JaVaScRiPt:alert(1)'), '');
  assert.equal(urlSegura('http://docs.google.com/document/d/abc'), '');
  assert.equal(urlSegura('https://exemplo-malicioso.tld/x'), '');
  assert.equal(urlSegura('https://docs.google.com.evil.tld/x'), '');
  assert.equal(urlSegura(''), '');
  assert.equal(urlSegura(null), '');
  assert.equal(urlSegura('nao e url'), '');
});

// ------------------------------------------------------------------ Apps Script falso

function criarAba(nome, linhas = [], escritas = []) {
  const colunas = ESTRUTURA[nome];
  const aba = {
    nome,
    colunas,
    linhas: linhas.map((linha) => colunas.map((coluna) => (linha[coluna] === undefined ? '' : linha[coluna]))),
    getLastRow: () => (aba.linhas.length ? aba.linhas.length + 1 : 1),
    getLastColumn: () => colunas.length,
    setFrozenRows: () => {},
    appendRow(linha) {
      escritas.push(`appendRow:${nome}`);
      aba.linhas.push([...linha]);
    },
    deleteRow(indice) {
      escritas.push(`deleteRow:${nome}`);
      aba.linhas.splice(indice - 2, 1);
    },
    getRange(linha, coluna, numeroLinhas = 1, numeroColunas = 1) {
      return {
        getValues() {
          const saida = [];
          for (let i = 0; i < numeroLinhas; i += 1) {
            const origem = aba.linhas[linha - 2 + i] || [];
            const valores = [];
            for (let j = 0; j < numeroColunas; j += 1) {
              const valor = origem[coluna - 1 + j];
              valores.push(valor === undefined ? '' : valor);
            }
            saida.push(valores);
          }
          return saida;
        },
        setValues(valores) {
          escritas.push(`setValues:${nome}`);
          valores.forEach((linhaNova, i) => {
            const alvo = linha - 2 + i;
            while (aba.linhas.length <= alvo) aba.linhas.push(colunas.map(() => ''));
            aba.linhas[alvo] = colunas.map((_, j) =>
              linhaNova[j] === undefined ? aba.linhas[alvo][j] || '' : linhaNova[j]
            );
          });
        },
        setValue(valor) {
          escritas.push(`setValue:${nome}`);
          const alvo = linha - 2;
          while (aba.linhas.length <= alvo) aba.linhas.push(colunas.map(() => ''));
          aba.linhas[alvo][coluna - 1] = valor;
        },
        clearContent() {
          escritas.push(`clearContent:${nome}`);
          aba.linhas[linha - 2] = colunas.map(() => '');
        }
      };
    }
  };
  return aba;
}

function abaUsuarios(usuarios) {
  return usuarios.map(({ email, nome = email, papel, ativo = 'sim' }) => ({
    email,
    nome,
    papel,
    ativo,
    incluido_por: 'teste',
    incluido_em: '2026-09-18'
  }));
}

function abaParametros(extras = {}) {
  const mapa = new Map(PARAMETROS_PADRAO.map((p) => [p.chave, p.valor]));
  for (const [chave, valor] of Object.entries(extras)) mapa.set(chave, valor);
  return [...mapa].map(([chave, valor]) => ({ chave, valor, descricao: '', atualizado_por: '', atualizado_em: '' }));
}

const AMBIENTE_PRONTO = {
  pasta_acervo_id: 'pasta-acervo-1',
  pasta_backup_id: 'pasta-backup-1',
  template_acordo_id: 'template-1'
};

// Monta os globais do Apps Script. Tudo que escreve entra em `escritas`, que e
// o que os testes contam: a prova de "nenhuma gravacao" e uma lista vazia.
function montarGlobais({
  conta = 'titular@gmail.com',
  propriedades = {},
  usuarios = [],
  planilhaCriada = true,
  parametros = AMBIENTE_PRONTO,
  arquivos = []
} = {}) {
  const escritas = [];
  // Conteudo dos arquivos gravados no acervo falso: e o que permite medir o
  // teto da telemetria, e nao apenas contar quantas gravacoes houve.
  const arquivosCriados = new Map();
  const props = new Map(Object.entries(propriedades));
  const abas = new Map();
  for (const nome of Object.keys(ESTRUTURA)) abas.set(nome, criarAba(nome, [], escritas));
  abas.set('UsuariosAutorizados', criarAba('UsuariosAutorizados', abaUsuarios(usuarios), escritas));
  abas.set('Parametros', criarAba('Parametros', abaParametros(parametros), escritas));

  const planilhaFalsa = {
    getId: () => 'planilha-1',
    getSheetByName: (nome) => abas.get(nome) || null,
    insertSheet(nome) {
      escritas.push(`insertSheet:${nome}`);
      const nova = criarAba(nome, [], escritas);
      abas.set(nome, nova);
      return nova;
    }
  };

  const pastaFalsa = {
    getId: () => 'pasta-acervo-1',
    getFoldersByName: () => ({ hasNext: () => false, next: () => null }),
    createFolder(nome) {
      escritas.push(`createFolder:${nome}`);
      return { getId: () => 'pasta-backup-1' };
    },
    getFilesByName: () => ({ hasNext: () => false, next: () => null }),
    createFile(nome, conteudo) {
      escritas.push(`createFile:${nome}`);
      arquivosCriados.set(nome, String(conteudo === undefined ? '' : conteudo));
      return { setTrashed: () => {} };
    }
  };

  globalThis.Session = {
    getActiveUser: () => ({ getEmail: () => conta }),
    getEffectiveUser: () => ({ getEmail: () => conta })
  };
  globalThis.PropertiesService = {
    getScriptProperties: () => ({
      getProperty: (chave) => (props.has(chave) ? props.get(chave) : null),
      setProperty: (chave, valor) => {
        escritas.push(`setProperty:${chave}`);
        props.set(chave, valor);
      }
    })
  };
  globalThis.SpreadsheetApp = {
    openById: () => planilhaFalsa,
    create() {
      escritas.push('SpreadsheetApp.create');
      return planilhaFalsa;
    }
  };
  globalThis.DriveApp = {
    getFolderById: () => pastaFalsa,
    getFileById: () => ({ makeCopy: () => ({ getName: () => 'copia', getUrl: () => 'u' }) })
  };
  globalThis.HtmlService = {
    createHtmlOutput(html) {
      return {
        tipo: 'html',
        html: String(html),
        titulo: '',
        setTitle(titulo) {
          this.titulo = titulo;
          return this;
        },
        addMetaTag() {
          return this;
        }
      };
    },
    createHtmlOutputFromFile(nome) {
      return {
        tipo: 'arquivo',
        origem: nome,
        html: '',
        titulo: '',
        setTitle(titulo) {
          this.titulo = titulo;
          return this;
        },
        addMetaTag() {
          return this;
        }
      };
    }
  };
  globalThis.LockService = {
    getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} })
  };
  globalThis.Utilities = {
    formatDate: () => '2026-09-18'
  };
  globalThis.ScriptApp = {
    AuthMode: { FULL: 'FULL' },
    requireScopes: () => {},
    getProjectTriggers: () => [],
    newTrigger: () => ({ timeBased: () => ({ atHour: () => ({ everyDays: () => ({ create: () => {} }) }) }) })
  };
  globalThis.MimeType = { PLAIN_TEXT: 'text/plain' };
  globalThis.console = console;

  return { escritas, props, abas, arquivos, arquivosCriados };
}

const servidor = await import('../src/server/Code.js');
// O harness vive fora do modulo de producao; o bundle de diagnostico e a unica
// entrada que o expoe.
const diagnostico = await import('../src/server/CodeDiagnostico.js');

const USUARIOS = [
  { email: 'titular@gmail.com', papel: 'administrador' },
  { email: 'autorizador@gmail.com', papel: 'autorizador' },
  { email: 'operador@gmail.com', papel: 'operador' }
];

const PROPRIEDADES_PADRAO = {
  PLANILHA_ID: 'planilha-1',
  ADMIN_INICIAL: 'titular@gmail.com'
};

function ambientePadrao(extra = {}) {
  return montarGlobais({
    conta: 'titular@gmail.com',
    propriedades: { ...PROPRIEDADES_PADRAO },
    usuarios: USUARIOS,
    ...extra
  });
}

// ------------------------------------------------------------------ doGet / rota

test('doGet solicita consentimento OAuth antes de consultar a base e nao mascara a falta como acesso restrito', () => {
  const { escritas } = ambientePadrao();
  const consentimento = new Error('CONSENTIMENTO_GOOGLE_NECESSARIO');
  let consultouBase = false;
  SpreadsheetApp.openById = () => { consultouBase = true; throw new Error('sem permissao'); };
  ScriptApp.requireScopes = (modo, escopos) => {
    assert.equal(modo, ScriptApp.AuthMode.FULL);
    assert.ok(escopos.includes('https://www.googleapis.com/auth/spreadsheets'));
    assert.ok(escopos.includes('https://www.googleapis.com/auth/drive'));
    assert.ok(escopos.includes('https://www.googleapis.com/auth/documents'));
    assert.ok(escopos.includes('https://www.googleapis.com/auth/userinfo.email'));
    throw consentimento;
  };
  assert.throws(() => servidor.doGet({ parameter: {} }), (erro) => erro === consentimento);
  assert.equal(consultouBase, false);
  assert.deepEqual(escritas, []);
});

test('doGet nao tem rota de diagnostico: ?teste= nao aciona o harness', () => {
  const { escritas } = ambientePadrao({ conta: 'estranho@gmail.com' });
  const pagina = servidor.doGet({ parameter: { teste: 'limpar' } });
  assert.equal(pagina.tipo, 'html');
  assert.equal(pagina.html.includes('Acesso restrito'), true);
  assert.equal(pagina.html.includes('resultado-teste'), false);
  assert.deepEqual(escritas, []);
});

test('doGet entrega a interface para conta autorizada, sem escrever nada', () => {
  const { escritas } = ambientePadrao();
  const pagina = servidor.doGet({ parameter: {} });
  assert.equal(pagina.tipo, 'arquivo');
  assert.equal(pagina.origem, 'Index');
  assert.deepEqual(escritas, []);
});

test('doGet recusa conta fora da lista sem ler nem gravar dado de negocio', () => {
  const { escritas } = ambientePadrao({ conta: 'estranho@gmail.com' });
  const pagina = servidor.doGet({ parameter: {} });
  assert.equal(pagina.html.includes('Acesso restrito'), true);
  assert.deepEqual(escritas, []);
});

test('doGet recusa visitante sem conta (sessao anonima)', () => {
  const { escritas } = ambientePadrao({ conta: '' });
  const pagina = servidor.doGet({ parameter: {} });
  assert.equal(pagina.html.includes('Acesso restrito'), true);
  assert.deepEqual(escritas, []);
});

// ------------------------------------------------------------------ bootstrap

test('ambiente novo sem ADMIN_INICIAL nao e criado por ninguem', () => {
  const { escritas } = montarGlobais({
    conta: 'curioso@gmail.com',
    propriedades: {},
    usuarios: []
  });
  const pagina = servidor.doGet({ parameter: {} });
  assert.equal(pagina.html.includes('BOOTSTRAP_NAO_CONFIGURADO'), true);
  assert.throws(() => servidor.autorizarAmbiente(), /BOOTSTRAP_NAO_CONFIGURADO/);
  assert.deepEqual(escritas, []);
});

test('ambiente novo recusa quem nao e o titular nomeado', () => {
  const { escritas } = montarGlobais({
    conta: 'curioso@gmail.com',
    propriedades: { ADMIN_INICIAL: 'titular@gmail.com' },
    usuarios: []
  });
  const pagina = servidor.doGet({ parameter: {} });
  assert.equal(pagina.html.includes('ACESSO_RESTRITO'), true);
  assert.throws(() => servidor.autorizarAmbiente(), /ACESSO_RESTRITO/);
  assert.deepEqual(escritas, []);
});

test('ambiente novo e criado pelo titular e o registra como administrador', () => {
  const { escritas, abas } = montarGlobais({
    conta: 'titular@gmail.com',
    propriedades: { ADMIN_INICIAL: 'titular@gmail.com', PASTA_ACERVO_ID: 'pasta-acervo-1' },
    usuarios: []
  });
  const pagina = servidor.doGet({ parameter: {} });
  assert.equal(pagina.tipo, 'arquivo');
  const registrados = abas.get('UsuariosAutorizados').linhas.map((linha) => linha[0]);
  assert.deepEqual(registrados, ['titular@gmail.com']);
  assert.equal(escritas.some((e) => e.startsWith('appendRow:UsuariosAutorizados')), true);
});

test('bootstrap sem PASTA_ACERVO_ID aborta antes de criar planilha', () => {
  const { escritas } = montarGlobais({
    conta: 'titular@gmail.com',
    propriedades: { ADMIN_INICIAL: 'titular@gmail.com' },
    usuarios: [],
    parametros: {}
  });
  assert.throws(() => servidor.autorizarAmbiente(), /PARAMETRO_AUSENTE: pasta_acervo_id/);
  assert.equal(escritas.includes('SpreadsheetApp.create'), false);
  assert.deepEqual(escritas, []);
});

// ------------------------------------------------------------------ entrypoints

const ARGUMENTOS = {
  getBootstrapData: [],
  salvarAcordo: [{}],
  gerarDocumento: ['ACO-00001'],
  executarAcao: [{ acao: 'salvarAcordo' }],
  listarAutorizados: [],
  definirAutorizado: [{ email: 'novo@gmail.com', nome: 'Novo', papel: 'operador' }],
  relatorio: ['etapas'],
  inicializarAmbiente: [],
  configurarAcordos: [],
  getAcordo: ['ACO-00001'],
  marcarProtocolo: ['ACO-00001', 'PRO-00001'],
  backupDiario: [],
  instalarGatilhos: []
};

test('todo entrypoint de dados nega conta fora da lista sem escrever nada', () => {
  for (const nome of ENTRYPOINTS_PRODUCAO) {
    if (['doGet', 'registrarErroCliente', 'registrarCargaOk'].includes(nome)) continue;
    const { escritas } = ambientePadrao({ conta: 'estranho@gmail.com' });
    const argumentos = ARGUMENTOS[nome] || [];
    assert.throws(
      () => servidor[nome](...argumentos),
      (erro) => erro instanceof Error && !(erro instanceof TypeError),
      `${nome} deveria negar com erro proprio`
    );
    assert.deepEqual(escritas, [], `${nome} escreveu mesmo negando`);
  }
});

test('operador nao reconfigura o ambiente (configurarAcordos exige administrador)', () => {
  const { escritas } = ambientePadrao({ conta: 'operador@gmail.com' });
  assert.throws(() => servidor.configurarAcordos(), /PERMISSAO_NEGADA/);
  assert.deepEqual(escritas, []);
});

test('configurarAcordos e aceito pelo administrador da lista', () => {
  const { escritas } = ambientePadrao({ conta: 'titular@gmail.com' });
  const resultado = servidor.configurarAcordos();
  assert.equal(resultado.ambiente.ok, true);
  assert.equal(resultado.pastaAcervo, 'pasta-acervo-1');
  // Reconfigurar e idempotente quanto a lista de autorizados: nao cria usuario
  // novo. As demais escritas sao a gravacao dos parametros de configuracao.
  assert.equal(escritas.some((e) => e.startsWith('appendRow:UsuariosAutorizados')), false);
});

// ------------------------------------------------------------------ diagnostico

test('diagnostico fica indisponivel mesmo para conta autorizada quando desligado', () => {
  const { escritas } = ambientePadrao();
  assert.throws(() => diagnostico.executarDiagnostico('fluxo'), /DIAGNOSTICO_INDISPONIVEL/);
  assert.deepEqual(escritas, []);
});

test('diagnostico ligado ainda recusa quem nao tem papel de manutencao', () => {
  const { escritas } = ambientePadrao({
    conta: 'operador@gmail.com',
    propriedades: { ...PROPRIEDADES_PADRAO, DIAGNOSTICO_ATIVO: 'sim' }
  });
  assert.throws(() => diagnostico.executarDiagnostico('fluxo'), /PERMISSAO_NEGADA/);
  assert.deepEqual(escritas, []);
});

test('diagnostico nunca cria ambiente: sem base existente, aborta', () => {
  const { escritas } = montarGlobais({
    conta: 'titular@gmail.com',
    propriedades: { ADMIN_INICIAL: 'titular@gmail.com', DIAGNOSTICO_ATIVO: 'sim' },
    usuarios: USUARIOS
  });
  assert.throws(() => diagnostico.executarDiagnostico('fluxo'), /DIAGNOSTICO_EXIGE_AMBIENTE_EXISTENTE/);
  assert.deepEqual(escritas, []);
});

test('diagnostico ligado e administrador: a trava passa e o modo roda', () => {
  const { escritas } = ambientePadrao({
    propriedades: { ...PROPRIEDADES_PADRAO, DIAGNOSTICO_ATIVO: 'sim' }
  });
  const resultado = diagnostico.executarDiagnostico('acordo', 'ACO-00001');
  assert.equal(resultado.modo_falhou, 'acordo');
  assert.equal(escritas.some((e) => e.startsWith('createFile:DIAGNOSTICO-TESTE')), true);
});

// O harness nao pode voltar para o modulo de producao: se voltar, ele viaja no
// bundle publicado outra vez.
test('o modulo de producao nao expoe nem carrega o harness de diagnostico', () => {
  for (const nome of [
    'executarDiagnostico',
    'executarTesteFumaca',
    'renomearPastasConcluidas',
    'compartilharBaseEAcervo',
    'sondaDeIdentidade',
    'limparAcordosDeTeste'
  ]) {
    assert.equal(nome in servidor, false, `${nome} nao pode existir no modulo de producao`);
  }
});

// Controle positivo do teste acima: a mesma checagem no modulo de diagnostico
// encontra a funcao. Sem isso, um erro de caminho no import faria o teste
// anterior passar por ausencia de tudo.
test('o modulo de diagnostico expoe executarDiagnostico', () => {
  assert.equal(typeof diagnostico.executarDiagnostico, 'function');
  assert.equal('renomearPastasConcluidas' in diagnostico, false);
});

// ------------------------------------------------------------------ telemetria

test('telemetria do cliente exige conta autenticada', () => {
  const { escritas } = ambientePadrao({ conta: '' });
  assert.deepEqual(servidor.registrarErroCliente('falha'), { registrado: false, erro: 'ACESSO_RESTRITO' });
  assert.deepEqual(servidor.registrarCargaOk({ acordosRecebidos: 1 }), {
    registrado: false,
    erro: 'ACESSO_RESTRITO'
  });
  assert.deepEqual(escritas, []);
});

test('telemetria de conta autenticada grava um unico arquivo no acervo', () => {
  const { escritas } = ambientePadrao({ conta: 'operador@gmail.com' });
  assert.deepEqual(servidor.registrarErroCliente('falha de boot'), { registrado: true });
  assert.deepEqual(escritas, ['createFile:ERRO-CLIENTE.json']);
});

test('a telemetria tem teto de tamanho: mensagem longa e cortada e marcada', () => {
  const { escritas, arquivosCriados } = ambientePadrao({ conta: 'operador@gmail.com' });
  const gigante = 'erro de boot '.repeat(1000); // 13.000 caracteres
  assert.deepEqual(servidor.registrarErroCliente(gigante), { registrado: true, truncado: true });

  const gravado = JSON.parse(arquivosCriados.get('ERRO-CLIENTE.json'));
  assert.equal(gravado.teto, 2000, 'o teto precisa estar declarado no proprio registro');
  assert.equal(gravado.mensagem.length, 2000, 'o texto gravado precisa parar no teto');
  assert.equal(gravado.truncada, true);
  assert.equal(gravado.comprimento_original, gigante.length);
  assert.deepEqual(escritas, ['createFile:ERRO-CLIENTE.json'], 'segue sendo um unico arquivo');
});
