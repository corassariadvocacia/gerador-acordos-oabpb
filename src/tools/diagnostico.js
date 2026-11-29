// Harness de diagnostico do Gerador de Acordos.
//
// NAO faz parte do bundle publicado. Ate 18/09/2026 este codigo estava dentro
// de `src/server/Code.js` e viajava no bundle de producao — sem rota e sem
// entrypoint que o alcancasse, mas presente no arquivo que roda em producao.
// Aqui ele entra apenas pelo bundle de diagnostico
// (`src/server/CodeDiagnostico.js`, publicado em projeto Apps Script separado),
// atras de `DIAGNOSTICO_ATIVO=sim` e de papel de manutencao do acervo.
//
// Os modos sao autoexecutaveis de proposito: nao dependem do seletor de funcao
// do editor nem de clique dentro do iframe.

import {
  apagar,
  apagarDuplicados,
  atualizar,
  comTrava,
  esperaDaUltimaTrava,
  inserir,
  lerTodos,
  parametro,
  planilha,
  planilhaId,
  proximoId
} from '../server/Datastore.js';
import { exigirPermissao, usuarioAtual } from '../server/auth.js';
import {
  executarAcao as executarAcaoInterno,
  pendenciasParaProtocolo,
  salvarAcordo as salvarAcordoInterno
} from '../server/acordoService.js';
import { gerarDocumentoAcordo } from '../server/documentoService.js';
import { backupDiario as backupDiarioInterno } from '../server/backup.js';
import { ehCandidataARenomeacao, ehPastaDeMes, nomeSemStatus } from '../lib/nomesPasta.js';
import { autorizarAmbiente, exigirDiagnostico } from '../server/ambiente.js';
import {
  executarAcao,
  getBootstrapData,
  marcarProtocolo,
  registrarErroCliente,
  salvarAcordo
} from '../server/Code.js';

// Teste de fumaca ponta a ponta. Cria um acordo ficticio, calcula o plano, gera
// o documento e devolve o resultado em texto, para conferencia sem depender da
// interface. Nao tem rota na producao: so o bundle de diagnostico expoe esta
// funcao, e ela ainda exige a propriedade DIAGNOSTICO_ATIVO=sim e permissao de
// manutencao do acervo. O registro fica marcado como teste e pode ser apagado.
export function executarTesteFumaca() {
  exigirDiagnostico();
  autorizarAmbiente();
  const usuario = usuarioAtual();
  const dados = {
    nomeExecutado: 'TESTE AUTOMATICO - APAGAR',
    dataEnvio: '2026-09-16',
    valorPrincipal: 5990.67,
    valorCdaOriginal: 5990.67,
    processos: ['0937798-52.2025.4.05.8201'],
    exercicios: [{ ano: 2020, bloco: 1, rotulo: 'anuidades de 2020' }],
    desfecho: 'parcelamento_boletos',
    condicoes: [
      {
        tipo: 'principal',
        meio: 'boleto',
        valor: 5990.67,
        parcelas: 6,
        primeiroVencimento: '2026-09-16'
      }
    ]
  };
  const salvo = salvarAcordoInterno(dados, usuario);
  const documento = gerarDocumentoAcordo(salvo.id_acordo, usuario.email);
  return {
    conta: usuario.email,
    papel: usuario.papel,
    id_acordo: salvo.id_acordo,
    total_geral: salvo.calculado.plano.totalGeral,
    condicoes: salvo.calculado.plano.condicoes.map((item) => ({
      tipo: item.condicao.tipo,
      meio: item.condicao.meio,
      valor: item.total,
      parcelas: item.parcelas.map((p) => `${p.tipoParcela} ${p.numero}: R$ ${p.valor} em ${p.vencimento}`)
    })),
    validacao: salvo.calculado.validacao,
    pdf: documento.nomePdf,
    pdf_url: documento.pdfUrl,
    doc_url: documento.docUrl
  };
}

// Modos de diagnostico. Mantidos por serem autoexecutaveis: nao dependem do
// seletor de funcao do editor nem de clique dentro do iframe, que a automacao
// de interface nao alcanca de forma confiavel. NAO existe rota para eles no
// bundle de producao — o build de diagnostico e que expoe esta funcao, e ainda
// assim ela exige a propriedade DIAGNOSTICO_ATIVO=sim (Script Property) e
// permissao de manutencao do acervo.
export function executarDiagnostico(modo, idInformado) {
  exigirDiagnostico();
  autorizarAmbiente();
  let resultado;
  // Uma falha em qualquer modo precisa chegar ate quem le o diagnostico: sem o
  // try/catch o erro virava uma pagina HTML que ninguem consegue inspecionar.
  try {
    if (modo === 'conferencia') resultado = executarTesteConferencia();
    else if (modo === 'backup') {
      resultado = { backup: backupDiarioInterno(Session.getActiveUser().getEmail() || 'teste') };
    } else if (modo === 'limpar') {
      resultado = limparDebrisAcervo();
    } else if (modo === 'limpar-teste') {
      resultado = limparDebrisDeTeste();
    } else if (modo === 'fluxo') {
      resultado = executarTesteFluxo();
    } else if (modo === 'limpar-acordos') {
      resultado = limparAcordosDeTeste(idInformado);
    } else if (modo === 'usuarios') {
      resultado = listarUsuarios();
    } else if (modo === 'contas') {
      resultado = sondaDeIdentidade();
    } else if (modo === 'bootstrap') {
      resultado = testarBootstrap();
    } else if (modo === 'canal-erro') {
      // Prova que o canal de registro de erro da interface funciona: se o
      // arquivo nao aparecer no acervo, o problema esta aqui, e nao no cliente.
      resultado = registrarErroCliente(`teste do canal ${new Date().toISOString()}`);
    } else if (modo === 'operadores') {
      resultado = cadastrarOperadores();
    } else if (modo === 'duplicados') {
      resultado = limparAutorizadosDuplicados();
    } else if (modo === 'fluxo-completo') {
      resultado = executarTesteFluxoCompleto();
    } else if (modo === 'renomear-pastas') {
      resultado = renomearPastasConcluidas();
    } else if (modo === 'desfazer-renomeacao') {
      resultado = desfazerRenomeacaoDePastas();
    } else if (modo === 'compartilhar') {
      resultado = compartilharBaseEAcervo();
    } else if (modo === 'apagar-acordo') {
      resultado = apagarAcordoPorId(idInformado);
    } else if (modo === 'acordo') {
      resultado = consultarAcordo(idInformado);
    } else {
      resultado = executarTesteFumaca();
    }
  } catch (erro) {
    resultado = { modo_falhou: modo, erro: erro && erro.message ? erro.message : String(erro) };
  }
  // O 'limpar' precisa deixar o acervo limpo de verdade, inclusive do proprio
  // arquivo de diagnostico, por isso nao reescreve o resultado.
  if (modo === 'limpar') return resultado;
  // Quem o script enxerga como usuario ativo x efetivo. Se forem iguais, a
  // lista de autorizados nao distingue visitantes e precisa de correcao.
  const contas = {
    ativo: Session.getActiveUser().getEmail(),
    efetivo: Session.getEffectiveUser().getEmail()
  };
  // Grava o resultado no acervo: a leitura nao depende da interface, que
  // reinicia em execucoes longas.
  try {
    const raiz = DriveApp.getFolderById(parametro('pasta_acervo_id'));
    const anteriores = raiz.getFilesByName('DIAGNOSTICO-TESTE.json');
    while (anteriores.hasNext()) anteriores.next().setTrashed(true);
    raiz.createFile(
      'DIAGNOSTICO-TESTE.json',
      JSON.stringify({ modo, geradoEm: new Date().toISOString(), contas, resultado }, null, 2),
      MimeType.PLAIN_TEXT
    );
  } catch (erro) {
    resultado = { ...resultado, erroAoGravarDiagnostico: String(erro) };
  }
  return resultado;
}

// Limpeza pontual das duas pastas criadas pelos defeitos corrigidos em
// 16/09/2026 (nome invalido de pasta e nivel de ano duplicado).
function limparDebrisAcervo() {
  const raiz = DriveApp.getFolderById(parametro('pasta_acervo_id'));
  const removidas = [];
  const alvos = ['Wed', '2026'];
  // Compara com o nome aparado: o defeito criou a pasta "Wed " com espaco a
  // direita, primo dos quatro primeiros caracteres de "Wed Sep 16 2026 ...".
  const pastas = raiz.getFolders();
  while (pastas.hasNext()) {
    const pasta = pastas.next();
    if (alvos.includes(pasta.getName().trim())) {
      removidas.push(pasta.getName());
      pasta.setTrashed(true);
    }
  }
  // O diagnostico de teste nao pode ficar no acervo depois do encerramento.
  const diagnosticos = raiz.getFilesByName('DIAGNOSTICO-TESTE.json');
  while (diagnosticos.hasNext()) {
    diagnosticos.next().setTrashed(true);
    removidas.push('DIAGNOSTICO-TESTE.json');
  }
  // As evidencias de cada rodada de teste tambem nao ficam no acervo.
  const arquivosDaRaiz = raiz.getFiles();
  while (arquivosDaRaiz.hasNext()) {
    const arquivo = arquivosDaRaiz.next();
    if (arquivo.getName().startsWith('EVIDENCIA-')) {
      removidas.push(arquivo.getName());
      arquivo.setTrashed(true);
    }
  }
  return { removidas };
}

// Nomes usados apenas pelas rodadas automatizadas. A limpeza nao decide sobre
// outros acordos: o que nao for residuo exato de teste fica para o titular.
const NOMES_DE_TESTE = ['SIVUTI ZAMZUPEOB VILUOT', 'TESTE AUTOMATICO - APAGAR'];

// Apaga acordos e tudo que pende deles. EventosAuditoria fica intacta: apagar o
// historico do que foi feito seria falsear a auditoria.
function apagarAcordosComFilhos(ids) {
  if (!ids.length) return {};
  const idsCondicoes = lerTodos('Condicoes')
    .filter((c) => ids.includes(String(c.id_acordo)))
    .map((c) => String(c.id_condicao));
  return {
    Parcelas: apagar('Parcelas', 'id_condicao', idsCondicoes),
    Condicoes: apagar('Condicoes', 'id_acordo', ids),
    Processos: apagar('Processos', 'id_acordo', ids),
    Exercicios: apagar('Exercicios', 'id_acordo', ids),
    Arquivos: apagar('Arquivos', 'id_acordo', ids),
    Acordos: apagar('Acordos', 'id_acordo', ids)
  };
}

// Remove da base os acordos de teste com os filhos. EventosAuditoria fica
// intacta: apagar o historico do que foi feito seria falsear a auditoria.
// Com uma lista explicita de identificadores, remove exatamente esses — e o que
// permite limpar residuo sem depender de nome.
function removerAcordosDeTesteDaBase(idsInformados) {
  const explicitos = String(idsInformados || '')
    .split(',')
    .map((valor) => valor.trim().toUpperCase())
    .filter(Boolean);
  if (explicitos.length) {
    const existentes = lerTodos('Acordos').map((a) => String(a.id_acordo));
    const ids = explicitos.filter((id) => existentes.includes(id));
    const ausentes = explicitos.filter((id) => !existentes.includes(id));
    return { removidos: ids, ausentes, por_aba: apagarAcordosComFilhos(ids), restantes: [] };
  }
  const deTeste = (registro) =>
    NOMES_DE_TESTE.includes(String(registro.nome_executado || '').trim());
  const ids = lerTodos('Acordos').filter(deTeste).map((a) => String(a.id_acordo));
  if (!ids.length) return { removidos: [], por_aba: {}, restantes: [] };
  const restantes = lerTodos('Acordos').filter(deTeste).map((a) => String(a.id_acordo));
  return { removidos: ids, por_aba: apagarAcordosComFilhos(ids), restantes };
}

// Apaga um acordo por identificador explicito. Existe para nao incluir nomes
// genericos — como "Teste" — em nenhuma lista de limpeza automatica.
function apagarAcordoPorId(idAcordo) {
  exigirPermissao('manutencaoAcervo');
  if (!idAcordo) throw new Error('ID_OBRIGATORIO');
  const alvo = lerTodos('Acordos').find((a) => String(a.id_acordo) === String(idAcordo));
  if (!alvo) throw new Error('ACORDO_NAO_ENCONTRADO');
  const porAba = apagarAcordosComFilhos([String(idAcordo)]);
  const resultado = { id_acordo: idAcordo, nome: String(alvo.nome_executado || ''), por_aba: porAba };
  gravarEvidencia('EVIDENCIA-APAGAMENTO.json', resultado);
  return resultado;
}

// Limpeza completa do residuo de teste: linhas na base e pastas no acervo, com
// relatorio em arquivo para a verificacao fora da interface.
function limparAcordosDeTeste(idsInformados) {
  const base = removerAcordosDeTesteDaBase(idsInformados);
  const acervo = limparDebrisDeTeste();
  const resultado = { base, acervo };
  try {
    const raiz = DriveApp.getFolderById(parametro('pasta_acervo_id'));
    const anteriores = raiz.getFilesByName('EVIDENCIA-LIMPEZA.json');
    while (anteriores.hasNext()) anteriores.next().setTrashed(true);
    raiz.createFile('EVIDENCIA-LIMPEZA.json', JSON.stringify(resultado, null, 2), MimeType.PLAIN_TEXT);
  } catch (erro) {
    resultado.evidencia_erro = erro && erro.message ? erro.message : String(erro);
  }
  return resultado;
}

// Remove os residuos das rodadas de teste: as pastas de caso usadas apenas para
// conferencia automatizada. Vai para a lixeira, entao e reversivel no Drive.
function limparDebrisDeTeste() {
  const raiz = DriveApp.getFolderById(parametro('pasta_acervo_id'));
  const removidas = [];
  const alvos = [
    { mes: '04. ABRIL', caso: 'SIVUTI ZAMZUPEOB VILUOT' },
    { mes: '09. SETEMBRO', caso: 'TESTE AUTOMATICO - APAGAR' }
  ];
  for (const alvo of alvos) {
    const meses = raiz.getFoldersByName(alvo.mes);
    // Pode haver mais de uma pasta homonima: varre todas.
    while (meses.hasNext()) {
      const mes = meses.next();
      const pastas = mes.getFoldersByName(alvo.caso);
      while (pastas.hasNext()) {
        const pasta = pastas.next();
        removidas.push(alvo.mes + '/' + pasta.getName());
        pasta.setTrashed(true);
      }
    }
  }
  // Segunda varredura: o que ainda existe depois da remocao e o que importa
  // para a verificacao, nao o que existia antes.
  const restantes = [];
  for (const alvo of alvos) {
    const meses = raiz.getFoldersByName(alvo.mes);
    while (meses.hasNext()) {
      const mes = meses.next();
      const pastas = mes.getFoldersByName(alvo.caso);
      while (pastas.hasNext()) restantes.push(`${alvo.mes}/${pastas.next().getName()}`);
    }
  }
  return { removidas, restantes };
}

// Reproduz o caso real do acervo que tem pagamento combinado, para a
// conferencia campo a campo contra o acordo assinado: caso Sivuti Viluot,
// principal em dois blocos (boleto e cartao), honorarios e custas apartados.
function dadosDoCasoDeConferencia() {
  return {
    nomeExecutado: 'SIVUTI ZAMZUPEOB VILUOT',
    dataEnvio: '2026-04-01',
    valorPrincipal: 10280.37,
    valorCdaOriginal: 10280.37,
    processos: ['0937798-52.2025.4.05.8201'],
    exercicios: [
      { ano: 2020, bloco: 1, rotulo: 'anuidades dos exercicios de 2020 a 2024' },
      { ano: 2021, bloco: 1 },
      { ano: 2022, bloco: 1 },
      { ano: 2023, bloco: 1 },
      { ano: 2024, bloco: 1 },
      {
        ano: 2015,
        bloco: 2,
        rotulo:
          'anuidades dos exercicios de 2015 a 2019, decorrente de inadimplemento ' +
          'superveniente a quebra de acordo anteriormente celebrado'
      },
      { ano: 2016, bloco: 2 },
      { ano: 2017, bloco: 2 },
      { ano: 2018, bloco: 2 },
      { ano: 2019, bloco: 2 }
    ],
    desfecho: 'parcelamento_boletos',
    honorariosInformados: 1028.04,
    custasInformadas: 51.77,
    vencimentoHonorarios: '2026-04-15',
    vencimentoCustas: '2026-04-15',
    condicoes: [
      {
        tipo: 'principal', bloco: 1, meio: 'boleto', valor: 5075.77,
        parcelas: 6, primeiroVencimento: '2026-04-06'
      },
      {
        tipo: 'principal', bloco: 2, meio: 'cartao', valor: 5204.6,
        parcelas: 10, primeiroVencimento: '2026-04-06'
      }
    ]
  };
}

function executarTesteConferencia() {
  const usuario = usuarioAtual();
  const dados = dadosDoCasoDeConferencia();
  const salvo = salvarAcordoInterno(dados, usuario);
  const documento = gerarDocumentoAcordo(salvo.id_acordo, usuario.email);
  return {
    id_acordo: salvo.id_acordo,
    total_geral: salvo.calculado.plano.totalGeral,
    pdf: documento.nomePdf,
    docx: documento.nomeDocx,
    pdf_url: documento.pdfUrl,
    docx_url: documento.docxUrl,
    docx_erro: documento.erroDocx,
    docx_via: documento.viaDocx,
    clausulas: salvo.calculado.clausulas
  };
}

function arquivosDoAcordo(idAcordo) {
  return lerTodos('Arquivos')
    .filter((a) => String(a.id_acordo) === String(idAcordo))
    .map((a) => ({ tipo: a.tipo, nome: a.nome, tem_url: a.url_drive ? 'sim' : 'nao' }));
}

// Contagem por tipo: uma geracao deixa exatamente um doc editavel, um DOCX e um
// PDF. Mais do que isso denuncia rodada repetida sobre o mesmo acordo.
function resumoArquivos(idAcordo) {
  const resumo = {};
  for (const arquivo of lerTodos('Arquivos')) {
    if (String(arquivo.id_acordo) !== String(idAcordo)) continue;
    const tipo = arquivo.tipo || 'outro';
    resumo[tipo] = (resumo[tipo] || 0) + 1;
  }
  return resumo;
}

// Grava um relatorio de manutencao no acervo. Fica em arquivo para a
// verificacao fora da interface, que nao depende de ler a tela.
function gravarEvidencia(nome, dados) {
  const raiz = DriveApp.getFolderById(parametro('pasta_acervo_id'));
  const anteriores = raiz.getFilesByName(nome);
  while (anteriores.hasNext()) anteriores.next().setTrashed(true);
  raiz.createFile(nome, JSON.stringify(dados, null, 2), MimeType.PLAIN_TEXT);
}

function encontrarFilha(pai, nome) {
  const pastas = pai.getFoldersByName(nome);
  return pastas.hasNext() ? pastas.next() : null;
}

// Renomeia as pastas de caso que ja terminaram, tirando o status do nome. A
// decisao do projeto e que a pasta seja so o nome da pessoa; caso encerrado nao
// muda mais de estado, entao remover o marcador nao perde informacao. Caso em
// andamento fica intacto, porque o nome e o unico registro de estado que ele
// tem — acordos anteriores nao migram para o sistema.
function renomearPastasConcluidas() {
  exigirPermissao('manutencaoAcervo');
  const raiz = DriveApp.getFolderById(parametro('pasta_acervo_id'));
  const renomeadas = [];
  const pendentes = [];

  const meses = raiz.getFolders();
  while (meses.hasNext()) {
    const mes = meses.next();
    if (!ehPastaDeMes(mes.getName())) continue;

    // Nomes ja usados no mes: serve para detectar colisao antes de renomear.
    const existentes = new Set();
    const inventario = mes.getFolders();
    while (inventario.hasNext()) existentes.add(inventario.next().getName());

    const pastas = mes.getFolders();
    while (pastas.hasNext()) {
      const pasta = pastas.next();
      const nomeAtual = pasta.getName();
      if (!ehCandidataARenomeacao(nomeAtual)) continue;
      const calculado = nomeSemStatus(nomeAtual);
      if (!calculado.renomeavel) {
        pendentes.push({ mes: mes.getName(), pasta: nomeAtual, motivo: calculado.motivo });
        continue;
      }
      if (existentes.has(calculado.nome)) {
        pendentes.push({ mes: mes.getName(), pasta: nomeAtual, motivo: 'COLISAO_DE_NOME' });
        continue;
      }
      pasta.setName(calculado.nome);
      existentes.add(calculado.nome);
      renomeadas.push({ mes: mes.getName(), de: nomeAtual, para: calculado.nome });
    }
  }

  const resultado = { total: renomeadas.length, renomeadas, pendentes };
  gravarEvidencia('EVIDENCIA-RENOMEACAO.json', resultado);
  return resultado;
}

// Devolve o sufixo " - OK" as pastas listadas na evidencia da renomeacao.
function desfazerRenomeacaoDePastas() {
  exigirPermissao('manutencaoAcervo');
  const raiz = DriveApp.getFolderById(parametro('pasta_acervo_id'));
  const evidencias = raiz.getFilesByName('EVIDENCIA-RENOMEACAO.json');
  if (!evidencias.hasNext()) throw new Error('EVIDENCIA_AUSENTE');
  const evidencia = JSON.parse(evidencias.next().getBlob().getDataAsString());

  const restauradas = [];
  const naoEncontradas = [];
  for (const item of evidencia.renomeadas || []) {
    const mes = encontrarFilha(raiz, item.mes);
    const pasta = mes ? encontrarFilha(mes, item.para) : null;
    if (!pasta) {
      naoEncontradas.push(item);
      continue;
    }
    pasta.setName(item.de);
    restauradas.push({ mes: item.mes, de: item.para, para: item.de });
  }
  const resultado = { restauradas, naoEncontradas };
  gravarEvidencia('EVIDENCIA-RENOMEACAO-DESFEITA.json', resultado);
  return resultado;
}

// Leitura pura da lista de autorizados: e a fonte do compartilhamento, para nao
// depender de digitar endereco.
function listarUsuarios() {
  exigirPermissao('gerirUsuarios');
  const resultado = {
    usuarios: lerTodos('UsuariosAutorizados').map((registro) => ({
      email: String(registro.email || ''),
      nome: String(registro.nome || ''),
      papel: String(registro.papel || ''),
      ativo: String(registro.ativo || '')
    })),
    planilha_id: planilhaId(),
    acervo_id: parametro('pasta_acervo_id'),
    template_id: parametro('template_acordo_id')
  };
  gravarEvidencia('EVIDENCIA-USUARIOS.json', resultado);
  return resultado;
}

// Sonda de identidade, que qualquer conta pode rodar — inclusive uma fora da
// lista, porque nao exige permissao. E o que prova, na migracao para
// USER_ACCESSING, se o app passou a enxergar quem acessa em vez de quem
// implantou.
function sondaDeIdentidade() {
  const ativo = Session.getActiveUser().getEmail();
  const efetivo = Session.getEffectiveUser().getEmail();
  const autorizados = lerTodos('UsuariosAutorizados').map((registro) =>
    String(registro.email || '').toLowerCase()
  );
  return {
    ativo,
    efetivo,
    veQuemAcessa: ativo !== efetivo,
    autorizado: autorizados.includes(String(ativo || '').toLowerCase())
  };
}