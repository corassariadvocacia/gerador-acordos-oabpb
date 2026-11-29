import { colunasDaAba } from './folhas.js';

const PROPRIEDADE_PLANILHA = 'PLANILHA_ID';

// O projeto e standalone, entao nao existe planilha ativa. O identificador da
// base fica em Script Properties (e nao na aba Parametros, o que criaria
// dependencia circular: ler a aba exige abrir a planilha).
export function planilhaId() {
  return PropertiesService.getScriptProperties().getProperty(PROPRIEDADE_PLANILHA) || '';
}

export function definirPlanilhaId(id) {
  PropertiesService.getScriptProperties().setProperty(PROPRIEDADE_PLANILHA, id);
  return id;
}

export function planilha() {
  const id = planilhaId();
  if (!id) throw new Error('PARAMETRO_AUSENTE: planilha_id');
  return SpreadsheetApp.openById(id);
}

function aba(nome) {
  const encontrada = planilha().getSheetByName(nome);
  if (!encontrada) throw new Error(`ABA_NAO_ENCONTRADA: ${nome}`);
  return encontrada;
}

export function lerTodos(nome) {
  const folha = aba(nome);
  const ultima = folha.getLastRow();
  if (ultima < 2) return [];
  const colunas = colunasDaAba(nome);
  const valores = folha.getRange(2, 1, ultima - 1, colunas.length).getValues();
  return valores
    .filter((linha) => linha.some((celula) => celula !== ''))
    .map((linha) => Object.fromEntries(colunas.map((coluna, indice) => [coluna, linha[indice]])));
}

// O Sheets interpreta como formula o texto iniciado por = + - @: o WhatsApp
// "+55 (83) ..." virava "#ERROR!" na base (medido em ACO-00071..73), e um
// "=IMPORTXML(...)" digitado num campo viraria formula executada na planilha
// da Procuradoria. O apostrofo inicial faz o Sheets guardar o texto literal; a
// leitura devolve o valor sem ele. Numeros, datas e booleanos passam intactos.
export function valorParaCelula(valor) {
  if (typeof valor !== 'string') return valor;
  return /^[=+\-@]/.test(valor) ? `'${valor}` : valor;
}

// Texto que o usuario digitou e o Sheets guardou como formula: tira o "="
// que o Sheets acrescentou. Formula legitima nao existe na base (so dados).
export function textoOriginalDaFormula(formula) {
  const bruto = String(formula || '');
  if (!bruto) return null;
  if (/^=[+\-@=]/.test(bruto)) return bruto.slice(1);
  if (/^[+\-@]/.test(bruto)) return bruto;
  return null;
}

export function inserir(nome, registro) {
  const folha = aba(nome);
  const colunas = colunasDaAba(nome);
  const linha = colunas.map((coluna) =>
    registro[coluna] === undefined ? '' : valorParaCelula(registro[coluna])
  );
  folha.appendRow(linha);
  return registro;
}

export function atualizar(nome, campoId, id, mudancas) {
  const folha = aba(nome);
  const colunas = colunasDaAba(nome);
  const ultima = folha.getLastRow();
  if (ultima < 2) throw new Error(`REGISTRO_INEXISTENTE: ${nome}/${id}`);
  const indiceId = colunas.indexOf(campoId);
  const valores = folha.getRange(2, 1, ultima - 1, colunas.length).getValues();
  const posicao = valores.findIndex((linha) => String(linha[indiceId]) === String(id));
  if (posicao < 0) throw new Error(`REGISTRO_INEXISTENTE: ${nome}/${id}`);
  const linhaAtual = valores[posicao];
  // Celula que o Sheets guardou como formula (texto "+55..." de antes da A13)
  // e lida como "#ERROR!". Regravar esse valor apagava o texto original —
  // foi o que aconteceu com ACO-00072/73 ao arquivar, em 23/09/2026. Agora o
  // texto e recuperado da propria formula e regravado como literal.
  const faixaLinha = folha.getRange(posicao + 2, 1, 1, colunas.length);
  const formulas = typeof faixaLinha.getFormulas === 'function' ? faixaLinha.getFormulas()[0] : [];
  const nova = colunas.map((coluna, indice) => {
    if (Object.prototype.hasOwnProperty.call(mudancas, coluna)) return mudancas[coluna];
    const original = textoOriginalDaFormula(formulas[indice]);
    return original !== null ? original : linhaAtual[indice];
  });
  // A linha inteira e regravada: valores lidos tambem passam pela
  // neutralizacao, senao um texto "+55..." lido como string voltaria formula.
  folha.getRange(posicao + 2, 1, 1, colunas.length).setValues([nova.map(valorParaCelula)]);
  return Object.fromEntries(colunas.map((coluna, indice) => [coluna, nova[indice]]));
}

export function proximoId(nome) {
  const prefixo = nome.slice(0, 3).toUpperCase();
  const chave = `CONTADOR_${prefixo}`;
  // O identificador nao pode nascer da leitura da planilha: em 16/09/2026 duas
  // execucoes concorrentes leram o mesmo maior id e o ACO-00034 saiu repetido
  // MESMO com a trava em vigor (uma esperou 23,7 s pela outra). A causa e a
  // leitura defasada do Sheets, nao a falta de serializacao. O contador fica em
  // Script Properties, que responde com o valor ja gravado, e a alocacao roda
  // dentro da trava.
  return comTrava(() => {
    const propriedades = PropertiesService.getScriptProperties();
    const guardado = Number(propriedades.getProperty(chave)) || 0;
    let candidato = (guardado || maiorIdDaAba(nome, prefixo)) + 1;
    // Se o contador estiver defasado em relacao a aba, avanca ate achar livre.
    const existentes = new Set(
      lerTodos(nome).map((registro) => String(registro[colunasDaAba(nome)[0]] || ''))
    );
    while (existentes.has(`${prefixo}-${String(candidato).padStart(5, '0')}`)) {
      candidato += 1;
    }
    propriedades.setProperty(chave, String(candidato));
    return `${prefixo}-${String(candidato).padStart(5, '0')}`;
  });
}

function maiorIdDaAba(nome, prefixo) {
  return lerTodos(nome)
    .map((registro) => String(registro[colunasDaAba(nome)[0]] || ''))
    .filter((valor) => valor.startsWith(`${prefixo}-`))
    .map((valor) => Number(valor.split('-')[1]) || 0)
    .reduce((maximo, valor) => Math.max(maximo, valor), 0);
}

// Serializa um trecho critico entre execucoes concorrentes: e o que garante que
// a leitura e a gravacao do contador nao se cruzem. Quanto a ultima execucao
// esperou fica guardado: espera maior que zero prova que houve concorrencia de
// verdade, e nao teste rodando em fila.
let ultimaEsperaDeTrava = 0;

export function esperaDaUltimaTrava() {
  return ultimaEsperaDeTrava;
}

// Marca que esta execucao ja segura a trava, para permitir aninhamento: o
// salvamento segura a trava e chama proximoId, que tambem quer a trava.
let dentroDaTrava = false;

export function comTrava(fn) {
  if (dentroDaTrava) return fn();
  const trava = LockService.getScriptLock();
  const inicio = Date.now();
  if (!trava.tryLock(30000)) throw new Error('SISTEMA_OCUPADO');
  ultimaEsperaDeTrava = Date.now() - inicio;
  dentroDaTrava = true;
  try {
    return fn();
  } finally {
    dentroDaTrava = false;
    // Descarrega as gravacoes pendentes ANTES de soltar a trava: sem isso a
    // proxima execucao pode ler a planilha defasada (mesmo mecanismo do
    // ACO-00034) e a conferencia de versao da edicao passaria em falso.
    try {
      if (typeof SpreadsheetApp !== 'undefined' && SpreadsheetApp.flush) SpreadsheetApp.flush();
    } finally {
      trava.releaseLock();
    }
  }
}

// O Sheets nao oferece transacao entre abas. Sob a trava global, preserva o
// estado anterior e o restaura se qualquer escrita falhar. A copia persistente
// da base, usada nas edicoes, cobre tambem interrupcao por limite de execucao.
export function comGravacaoProtegida(nomes, fn, nomeBackup = '') {
  return comTrava(() => {
    const base = planilha();
    let backupId = '';
    if (nomeBackup) {
      const pastaId = parametro('pasta_backup_id');
      if (!pastaId) throw new Error('PARAMETRO_AUSENTE: pasta_backup_id');
      SpreadsheetApp.flush();
      backupId = DriveApp.getFileById(base.getId())
        .makeCopy(nomeBackup, DriveApp.getFolderById(pastaId)).getId();
    }
    const anteriores = nomes.map((nome) => {
      const folha = aba(nome);
      const quantidade = Math.max(0, folha.getLastRow() - 1);
      const largura = colunasDaAba(nome).length;
      const faixa = quantidade ? folha.getRange(2, 1, quantidade, largura) : null;
      const valores = faixa ? faixa.getValues() : [];
      const formulas = faixa && typeof faixa.getFormulas === 'function' ? faixa.getFormulas() : [];
      valores.forEach((linha, i) => linha.forEach((valor, j) => {
        const original = textoOriginalDaFormula(formulas[i] && formulas[i][j]);
        if (original !== null) linha[j] = original;
      }));
      return { nome, folha, largura, valores };
    });
    try {
      const resultado = fn();
      SpreadsheetApp.flush();
      return resultado;
    } catch (erro) {
      const falhas = [];
      for (const { nome, folha, largura, valores } of anteriores) {
        try {
          const atuais = Math.max(0, folha.getLastRow() - 1);
          if (atuais) folha.getRange(2, 1, atuais, largura).clearContent();
          if (valores.length) {
            const faltando = valores.length + 1 - folha.getMaxRows();
            if (faltando > 0) folha.insertRowsAfter(folha.getMaxRows(), faltando);
            folha.getRange(2, 1, valores.length, largura).setValues(valores.map(l => l.map(valorParaCelula)));
          }
        } catch (falha) {
          falhas.push(`${nome}: ${falha.message || falha}`);
        }
      }
      if (falhas.length) {
        throw new Error(`RECUPERACAO_NECESSARIA: backup ${backupId || 'indisponivel'}; ${falhas.join('; ')}; causa: ${erro.message || erro}`);
      }
      try {
        SpreadsheetApp.flush();
      } catch (falha) {
        throw new Error(`RECUPERACAO_NECESSARIA: backup ${backupId || 'indisponivel'}; ${falha.message || falha}; causa: ${erro.message || erro}`);
      }
      throw erro;
    }
  });
}

// Remove repeticoes do mesmo valor em um campo, mantendo a primeira linha.
// Serve para cadastro chaveado por email, onde duas gravacoes concorrentes
// passam pela verificacao de existencia antes de qualquer uma inserir.
export function apagarDuplicados(nome, campo) {
  const folha = aba(nome);
  const colunas = colunasDaAba(nome);
  const indice = colunas.indexOf(campo);
  if (indice < 0) throw new Error(`COLUNA_INEXISTENTE: ${nome}/${campo}`);
  const ultima = folha.getLastRow();
  if (ultima < 2) return 0;
  const linhas = folha.getRange(2, 1, ultima - 1, colunas.length).getValues();
  const vistos = new Set();
  const remover = [];
  linhas.forEach((linha, posicao) => {
    const chave = String(linha[indice] || '').trim().toLowerCase();
    if (!chave) return;
    if (vistos.has(chave)) remover.push(posicao + 2);
    else vistos.add(chave);
  });
  for (let i = remover.length - 1; i >= 0; i -= 1) folha.deleteRow(remover[i]);
  return remover.length;
}

// Remove as linhas cujo campo casa com um dos valores. Apaga de baixo para
// cima, porque cada deleteRow desloca as linhas seguintes.
export function apagar(nome, campo, valores) {
  const alvos = new Set((valores || []).map((valor) => String(valor)));
  if (!alvos.size) return 0;
  const folha = aba(nome);
  const colunas = colunasDaAba(nome);
  const indice = colunas.indexOf(campo);
  if (indice < 0) throw new Error(`COLUNA_INEXISTENTE: ${nome}/${campo}`);
  const ultima = folha.getLastRow();
  if (ultima < 2) return 0;
  const linhas = folha.getRange(2, 1, ultima - 1, colunas.length).getValues();
  const alvoDeApagar = [];
  linhas.forEach((linha, posicao) => {
    if (alvos.has(String(linha[indice]))) alvoDeApagar.push(posicao + 2);
  });
  if (!alvoDeApagar.length) return 0;

  // O Sheets recusa apagar TODAS as linhas nao congeladas ("Nao e possivel
  // excluir todas as linhas nao congeladas"). Quando a remocao esvaziaria a
  // aba, a ultima linha tem o conteudo limpo em vez de apagada — linha vazia a
  // leitura ja ignora. Foi esse erro que abortou a limpeza no meio em
  // 17/09/2026, deixando a base pela metade.
  let limparEmVezDeApagar = null;
  if (alvoDeApagar.length === linhas.length) {
    limparEmVezDeApagar = alvoDeApagar.pop();
  }
  for (let i = alvoDeApagar.length - 1; i >= 0; i -= 1) folha.deleteRow(alvoDeApagar[i]);
  if (limparEmVezDeApagar !== null) {
    // Apagar as linhas acima desloca a que ficou: o indice final e o original
    // menos quantas linhas sairam de cima.
    const linhaFinal = limparEmVezDeApagar - alvoDeApagar.length;
    folha.getRange(linhaFinal, 1, 1, colunas.length).clearContent();
  }
  return alvoDeApagar.length + (limparEmVezDeApagar !== null ? 1 : 0);
}

export function parametro(chave) {
  const registros = lerTodos('Parametros');
  const encontrado = registros.find((registro) => registro.chave === chave);
  return encontrado ? String(encontrado.valor) : '';
}

export function definirParametro(chave, valor, conta) {
  const registros = lerTodos('Parametros');
  const existe = registros.some((registro) => registro.chave === chave);
  if (!existe) {
    inserir('Parametros', { chave, valor: String(valor), descricao: '', atualizado_por: conta, atualizado_em: new Date() });
    return;
  }
  // A linha e achada pela posicao real na aba (como em `atualizar`): o indice
  // de `lerTodos` ignora linhas vazias e apontava para a chave errada quando
  // havia linha em branco no meio da aba.
  atualizar('Parametros', 'chave', chave, {
    valor: String(valor),
    atualizado_por: conta,
    atualizado_em: new Date()
  });
}
