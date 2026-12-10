// Apps Script falso em memoria para os testes de comportamento do servidor.
// Mesmo desenho do de tests/seguranca.test.mjs (que fica intocado, por ser o
// gate da P0), com o que a geracao de documento e o relatorio precisam:
// DocumentApp, copia de arquivo, PDF, zip e SpreadsheetApp.create.
import { ESTRUTURA, PARAMETROS_PADRAO } from '../../src/server/folhas.js';

function criarAba(nome, registros, escritas) {
  const colunas = ESTRUTURA[nome];
  const aba = {
    nome,
    cabecalho: [...colunas],
    // Formulas por "linha,coluna" (1-based), para simular o que o Sheets
    // guardou quando um texto iniciado por + virou formula.
    formulas: {},
    linhas: registros.map((r) => colunas.map((c) => (r[c] === undefined ? '' : r[c]))),
    getLastRow: () => (aba.linhas.length ? aba.linhas.length + 1 : 1),
    getLastColumn: () => aba.cabecalho.length,
    getMaxRows: () => Math.max(2, aba.linhas.length + 1),
    insertRowsAfter: () => {},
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
          if (linha === 1) {
            return [Array.from({ length: numeroColunas }, (_, j) => aba.cabecalho[coluna - 1 + j] || '')];
          }
          const saida = [];
          for (let i = 0; i < numeroLinhas; i += 1) {
            const origem = aba.linhas[linha - 2 + i] || [];
            saida.push(Array.from({ length: numeroColunas }, (_, j) => {
              const valor = origem[coluna - 1 + j];
              return valor === undefined ? '' : valor;
            }));
          }
          return saida;
        },
        getFormulas() {
          const saida = [];
          for (let i = 0; i < numeroLinhas; i += 1) {
            saida.push(
              Array.from({ length: numeroColunas }, (_, j) => aba.formulas[`${linha + i},${coluna + j}`] || '')
            );
          }
          return saida;
        },
        setValues(valores) {
          escritas.push(`setValues:${nome}`);
          valores.forEach((l, i) =>
            l.forEach((_, j) => {
              delete aba.formulas[`${linha + i},${coluna + j}`];
            })
          );
          if (linha === 1) {
            valores[0].forEach((v, j) => {
              aba.cabecalho[coluna - 1 + j] = v;
            });
            return;
          }
          valores.forEach((linhaNova, i) => {
            const alvo = linha - 2 + i;
            while (aba.linhas.length <= alvo) aba.linhas.push(colunas.map(() => ''));
            linhaNova.forEach((v, j) => {
              aba.linhas[alvo][coluna - 1 + j] = v;
            });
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
          for (let i = 0; i < numeroLinhas; i += 1) {
            aba.linhas[linha - 2 + i] = colunas.map(() => '');
          }
        }
      };
    },
    registros() {
      return aba.linhas
        .filter((l) => l.some((c) => c !== ''))
        .map((l) => Object.fromEntries(colunas.map((c, i) => [c, l[i]])));
    }
  };
  return aba;
}

export function montarAppsScript({
  conta = 'operador@gmail.com',
  usuarios = [
    { email: 'titular@gmail.com', papel: 'administrador' },
    { email: 'autorizador@gmail.com', papel: 'autorizador' },
    { email: 'operador@gmail.com', papel: 'operador' }
  ],
  hoje = '2026-09-23',
  falharGeracao = false,
  falharPdf = false,
  abas: dadosIniciais = {}
} = {}) {
  const escritas = [];
  // excluidos: apagados em definitivo (getFileById falha); alheios: na lixeira
  // de outra conta (restaurar e recusado).
  const drive = { criados: [], lixeira: [], movidos: [], comTravaPresa: 0, excluidos: new Set(), alheios: new Set() };
  const trava = { presa: false, flushAntesDeSoltar: 0, solturas: 0, flushes: 0 };
  const props = new Map([
    ['PLANILHA_ID', 'planilha-1'],
    ['ADMIN_INICIAL', 'titular@gmail.com']
  ]);
  const abas = new Map();
  for (const nome of Object.keys(ESTRUTURA)) abas.set(nome, criarAba(nome, dadosIniciais[nome] || [], escritas));
  abas.set(
    'UsuariosAutorizados',
    criarAba(
      'UsuariosAutorizados',
      usuarios.map((u) => ({ nome: u.email, ativo: 'sim', incluido_por: 't', incluido_em: '2026-09-18', ...u })),
      escritas
    )
  );
  const parametros = new Map(PARAMETROS_PADRAO.map((p) => [p.chave, p.valor]));
  parametros.set('pasta_acervo_id', 'acervo');
  parametros.set('pasta_backup_id', 'backup');
  parametros.set('template_acordo_id', 'template');
  abas.set(
    'Parametros',
    criarAba(
      'Parametros',
      [...parametros].map(([chave, valor]) => ({ chave, valor, descricao: '', atualizado_por: '', atualizado_em: '' })),
      escritas
    )
  );

  let sequencia = 0;
  const arquivo = (nome) => {
    sequencia += 1;
    const id = `arq-${sequencia}`;
    const registro = {
      id,
      nome,
      getId: () => id,
      getName: () => registro.nome,
      setName(n) {
        registro.nome = n;
        return registro;
      },
      getUrl: () => `https://drive.google.com/file/d/${id}/view`,
      moveTo: (pasta) => drive.movidos.push({ id, pasta: pasta.nome }),
      // 1.0.20: lixeira com volta (so a dona tira) e consulta de estado.
      setTrashed: (valor = true) => {
        if (valor === false) {
          if (drive.alheios.has(id)) throw new Error('Acesso negado: so a dona restaura');
          const posicao = drive.lixeira.indexOf(id);
          if (posicao > -1) drive.lixeira.splice(posicao, 1);
          return;
        }
        drive.lixeira.push(id);
      },
      isTrashed: () => drive.lixeira.includes(id),
      getAs: () => ({ setName: (n) => ({ nomeBlob: n }) }),
      makeCopy(novoNome) {
        if (trava.presa) drive.comTravaPresa += 1;
        if (falharGeracao) throw new Error('FALHA_SIMULADA_NO_DRIVE');
        return arquivo(novoNome);
      }
    };
    drive.criados.push(registro);
    return registro;
  };
  const pasta = (nome) => ({
    nome,
    getId: () => nome,
    getFoldersByName: () => ({ hasNext: () => false, next: () => null }),
    createFolder: (n) => pasta(n),
    getFilesByName: () => ({ hasNext: () => false, next: () => null }),
    createFile: (blob) => {
      const nome = blob && blob.nomeBlob ? blob.nomeBlob : String(blob);
      if (falharPdf && /\.pdf$/.test(nome)) throw new Error('FALHA_SIMULADA_NO_PDF');
      return arquivo(nome);
    }
  });

  const planilhaFalsa = {
    getId: () => 'planilha-1',
    getSheetByName: (nome) => abas.get(nome) || null
  };
  globalThis.Session = { getActiveUser: () => ({ getEmail: () => conta }) };
  globalThis.PropertiesService = {
    getScriptProperties: () => ({
      getProperty: (k) => (props.has(k) ? props.get(k) : null),
      setProperty: (k, v) => props.set(k, v)
    })
  };
  const planilhasCriadas = [];
  globalThis.SpreadsheetApp = {
    openById: () => planilhaFalsa,
    flush: () => {
      trava.flushes += 1;
      if (trava.presa) trava.flushAntesDeSoltar += 1;
    },
    create(nome) {
      const doc = arquivo(nome);
      const valores = [];
      const nova = {
        getId: doc.getId,
        getUrl: () => `https://docs.google.com/spreadsheets/d/${doc.getId()}/edit`,
        getSheets: () => [{ getRange: () => ({ setValues: (v) => valores.push(...v) }) }],
        valores
      };
      planilhasCriadas.push({ nome, nova });
      return nova;
    }
  };
  globalThis.DriveApp = {
    getFolderById: (id) => pasta(id),
    getFileById: (id) => {
      if (drive.excluidos.has(id)) throw new Error('Arquivo nao encontrado');
      return drive.criados.find((a) => a.id === id) || arquivo(id);
    }
  };
  const documentos = [];
  function paragrafoFalso(texto = '') {
    const p = { texto, formato: {}, imagens: [], getType: () => 'P', getText: () => p.texto,
      asParagraph: () => p, setText: t => { p.texto = t; }, editAsText: () => p,
      appendInlineImage: blob => {
        const imagem = { blob, setWidth: largura => { imagem.largura = largura; return imagem; },
          setHeight: altura => { imagem.altura = altura; return imagem; } };
        p.imagens.push(imagem);
        return imagem;
      } };
    for (const nome of ['setAlignment', 'setSpacingBefore', 'setSpacingAfter', 'setLineSpacing',
      'setIndentFirstLine', 'setIndentStart', 'setIndentEnd', 'setFontFamily', 'setFontSize', 'setBold',
      'setForegroundColor']) {
      p[nome] = (...args) => { p.formato[nome] = args; return p; };
    }
    return p;
  }
  function secaoFalsa(texto = '') {
    const secao = { filhos: [paragrafoFalso(texto)], clear: () => { secao.filhos = [paragrafoFalso()]; return secao; },
      getChild: i => secao.filhos[i], getNumChildren: () => secao.filhos.length,
      appendParagraph: t => { const p = paragrafoFalso(t); secao.filhos.push(p); return p; },
      replaceText: () => {} };
    for (const nome of ['setPageWidth', 'setPageHeight', 'setMarginTop', 'setMarginBottom', 'setMarginLeft', 'setMarginRight']) {
      secao[nome] = valor => { secao[nome + 'Valor'] = valor; return secao; };
    }
    return secao;
  }
  globalThis.DocumentApp = {
    ElementType: { PARAGRAPH: 'P', LIST_ITEM: 'L' },
    HorizontalAlignment: { CENTER: 'CENTER', JUSTIFY: 'JUSTIFY' },
    openById: id => {
      const doc = { corpo: secaoFalsa('texto'), cabecalho: secaoFalsa(), rodape: secaoFalsa(),
        getId: () => id, getBody: () => doc.corpo, getHeader: () => doc.cabecalho, getFooter: () => doc.rodape,
        saveAndClose: () => {} };
      documentos.push(doc);
      return doc;
    }
  };
  globalThis.Docs = { Documents: { batchUpdate: () => {} } };
  globalThis.LockService = {
    getScriptLock: () => ({
      tryLock: () => {
        trava.presa = true;
        return true;
      },
      releaseLock: () => {
        trava.presa = false;
        trava.solturas += 1;
      }
    })
  };
  globalThis.Utilities = {
    base64Decode: texto => [...Buffer.from(texto, 'base64')],
    formatDate: (_d, _tz, formato) => (formato.includes('HH') ? `${hoje} 10.00` : hoje),
    newBlob: (conteudo, tipo, nome) => ({ conteudo, tipo, nome }),
    zip: (_blobs, nome) => ({ setContentType: () => ({ setName: () => ({ nomeBlob: nome }) }) })
  };
  globalThis.MimeType = { PDF: 'application/pdf', PLAIN_TEXT: 'text/plain' };

  return {
    documentos,
    escritas,
    drive,
    trava,
    abas,
    props,
    planilhasCriadas,
    registros: (nome) => abas.get(nome).registros(),
    trocarConta: (nova) => {
      globalThis.Session = { getActiveUser: () => ({ getEmail: () => nova }) };
    }
  };
}

// Acordo valido minimo, no formato que a tela envia.
export function dadosDeAcordo(extra = {}) {
  return {
    nomeExecutado: 'MARIA DE TESTE',
    oab: '12345',
    cpf: '12345678909',
    enderecoExecutado: 'Rua das Acácias, 100, Bairro dos Estados, João Pessoa/PB, CEP 58030-000',
    processos: ['0800001-02.2026.4.05.8201'],
    exercicios: [{ ano: 2024 }, { ano: 2025 }],
    valorPrincipal: 1000,
    percentualHonorarios: 10,
    percentualCustas: 0.5,
    dataEnvio: '2026-09-23',
    desfecho: 'parcelamento_boletos',
    principal: { meio: 'boleto', parcelas: 2, primeiroVencimento: '2026-10-10' },
    taxas: { meio: 'boleto', parcelas: 1, primeiroVencimento: '2026-10-10' },
    ...extra
  };
}
