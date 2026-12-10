// Ambiente, autorizacao e bootstrap do Gerador de Acordos.
//
// Este bloco vivia dentro de `src/server/Code.js` ate 18/09/2026. Ele saiu para
// que o harness de diagnostico (`src/tools/diagnostico.js`) pudesse usar
// `autorizarAmbiente` e `exigirDiagnostico` sem arrastar o arquivo de producao
// inteiro, e para que `Code.js` ficasse restrito a superficie de RPC. `Code.js`
// reexporta os entrypoints que continuam morando aqui.

import {
  atualizar,
  definirParametro,
  definirPlanilhaId,
  inserir,
  lerTodos,
  parametro,
  planilhaId
} from './Datastore.js';
import { exigirPermissao, usuarioAtual } from './auth.js';
import { garantirEstrutura } from './Setup.js';
import { criarTemplateAcordo } from './SetupTemplates.js';
import {
  backupDiario as backupDiarioInterno,
  instalarGatilhos as instalarGatilhosInterno
} from './backup.js';
import { backupArquivos as backupArquivosInterno } from './backupArquivos.js';

// Propriedades (Script Properties) que governam bootstrap e diagnostico.
// ADMIN_INICIAL nomeia o titular: enquanto ela nao existir, ninguem cria
// ambiente. Era esse o furo pelo qual a primeira conta a abrir o app virava
// administradora. DIAGNOSTICO_ATIVO liga os modos de teste, desligado por
// padrao e sem relacao com a URL.
const PROPRIEDADE_TITULAR = 'ADMIN_INICIAL';
const PROPRIEDADE_DIAGNOSTICO = 'DIAGNOSTICO_ATIVO';

export function contaAtiva() {
  const conta = Session.getActiveUser().getEmail();
  return conta ? String(conta).trim().toLowerCase() : '';
}

function propriedade(chave) {
  return String(PropertiesService.getScriptProperties().getProperty(chave) || '').trim();
}

function exigirTitular(conta) {
  const titular = propriedade(PROPRIEDADE_TITULAR).toLowerCase();
  if (!titular) throw new Error('BOOTSTRAP_NAO_CONFIGURADO');
  if (titular !== conta) throw new Error('ACESSO_RESTRITO');
  return conta;
}

export function exigirDiagnostico() {
  if (propriedade(PROPRIEDADE_DIAGNOSTICO).toLowerCase() !== 'sim') {
    throw new Error('DIAGNOSTICO_INDISPONIVEL');
  }
  // O projeto de diagnostico e um projeto Apps Script separado, com Script
  // Properties proprias. Se PLANILHA_ID nao estiver gravada nele, o caminho
  // normal criaria uma SEGUNDA base. O diagnostico nunca cria ambiente: ele
  // so opera sobre base ja existente.
  if (!planilhaId()) throw new Error('DIAGNOSTICO_EXIGE_AMBIENTE_EXISTENTE');
  exigirPermissao('manutencaoAcervo');
}

// Lista de autorizados sem criar nada: base recem-criada ainda sem a aba conta
// como lista vazia, e a criacao fica com o titular.
function usuariosCadastrados() {
  try {
    return lerTodos('UsuariosAutorizados');
  } catch (erro) {
    if (String(erro && erro.message).startsWith('ABA_NAO_ENCONTRADA')) return [];
    throw erro;
  }
}

function registrarAdministrador(conta) {
  const existentes = usuariosCadastrados();
  if (existentes.some((registro) => String(registro.email).toLowerCase() === conta)) return;
  inserir('UsuariosAutorizados', {
    email: conta,
    nome: conta,
    papel: 'administrador',
    ativo: 'sim',
    incluido_por: 'titular',
    incluido_em: new Date()
  });
}

// A pasta do acervo vem de configuracao, nunca do codigo: o risco aqui nao e
// segredo, e operar no alvo errado. Script Property primeiro (existe antes da
// base), depois a aba Parametros.
function pastaDoAcervoConfigurada() {
  const idDaPropriedade = propriedade('PASTA_ACERVO_ID');
  if (idDaPropriedade) return DriveApp.getFolderById(idDaPropriedade);
  // Sem base criada ainda nao existe a aba Parametros: neste primeiro momento a
  // Script Property e a unica fonte possivel.
  const id = planilhaId() ? parametro('pasta_acervo_id') : '';
  if (!id) throw new Error('PARAMETRO_AUSENTE: pasta_acervo_id');
  return DriveApp.getFolderById(id);
}

// Cria (ou completa) o ambiente. Nao decide quem pode: quem decide e
// autorizarAmbiente() ou configurarAcordos() antes de chamar esta funcao.
function criarAmbiente(conta) {
  const pastaAcervo = pastaDoAcervoConfigurada();
  let idPlanilha = planilhaId();
  if (!idPlanilha) {
    idPlanilha = SpreadsheetApp.create('Acordos OAB/PB - Base').getId();
    definirPlanilhaId(idPlanilha);
  }
  garantirEstrutura();
  const existentes = pastaAcervo.getFoldersByName('_BACKUPS');
  const pastaBackup = existentes.hasNext() ? existentes.next() : pastaAcervo.createFolder('_BACKUPS');
  definirParametro('pasta_acervo_id', pastaAcervo.getId(), conta);
  definirParametro('pasta_backup_id', pastaBackup.getId(), conta);
  const templateId = parametro('template_acordo_id') || criarTemplateAcordo();
  definirParametro('template_acordo_id', templateId, conta);
  registrarAdministrador(conta);
  return {
    conta,
    planilha: idPlanilha,
    pastaAcervo: pastaAcervo.getId(),
    pastaBackup: pastaBackup.getId(),
    template: templateId
  };
}

// Idempotente e so para quem ja passou pela autorizacao: completa o que ficou
// faltando quando uma execucao anterior parou no meio.
function completarAmbiente(usuario) {
  const faltando =
    !parametro('template_acordo_id') ||
    !parametro('pasta_acervo_id') ||
    !parametro('pasta_backup_id');
  if (!faltando) return { faltando: false };
  exigirPermissao('inicializarAmbiente');
  criarAmbiente(usuario.email);
  return { faltando: true };
}

// Porta unica de entrada: autoriza ANTES de qualquer escrita e devolve o
// usuario. Quem nao esta na lista nao provoca gravacao nenhuma — nem em base
// ja existente.
export function autorizarAmbiente() {
  const conta = contaAtiva();
  if (!conta) throw new Error('ACESSO_RESTRITO');
  if (!planilhaId() || !usuariosCadastrados().length) {
    exigirTitular(conta);
    criarAmbiente(conta);
    return usuarioAtual();
  }
  const usuario = usuarioAtual();
  completarAmbiente(usuario);
  return usuario;
}

// Mantem o nome historico, agora com a mesma regra de autorizacao.
export function garantirAmbiente() {
  return autorizarAmbiente();
}

export function inicializarAmbiente() {
  const usuario = autorizarAmbiente();
  return { ok: true, conta: usuario.email, papel: usuario.papel };
}

// O gatilho temporal nao tem usuario ativo; a checagem de permissao so faz
// sentido quando a função é chamada pela interface.
export function backupDiario() {
  const conta = Session.getActiveUser().getEmail();
  if (conta) exigirPermissao('executarBackup');
  return backupDiarioInterno(conta || 'gatilho');
}

export function instalarGatilhos() {
  exigirPermissao('inicializarAmbiente');
  return instalarGatilhosInterno();
}

// 1.0.20: o gatilho de backup precisa ser do titular (roda como quem o
// instalou). Quando um administrador abre o app, confere e instala o que falta.
// Nunca derruba a abertura do app.
export function garantirGatilhosDoAdministrador(usuario) {
  if (!usuario || usuario.papel !== 'administrador') return null;
  try {
    return instalarGatilhosInterno();
  } catch (erro) {
    return { erro: String(erro && erro.message ? erro.message : erro) };
  }
}

export function backupArquivos() {
  const conta = Session.getActiveUser().getEmail();
  if (conta) exigirPermissao('executarBackup');
  return backupArquivosInterno(conta || 'gatilho');
}

// Configuracao inicial, rodada pelo editor do Apps Script. Ambiente novo: so o
// titular nomeado em ADMIN_INICIAL. Ambiente ja existente: so administrador.
// Idempotente: pode ser repetida sem efeito colateral.
export function configurarAcordos() {
  const conta = contaAtiva();
  if (!conta) throw new Error('ACESSO_RESTRITO');
  if (planilhaId() && usuariosCadastrados().length) {
    exigirPermissao('inicializarAmbiente');
  } else {
    exigirTitular(conta);
  }
  const ambiente = criarAmbiente(conta);
  return { ...ambiente, ambiente: { ok: true, conta, papel: 'administrador' } };
}

export function atualizarUsuario(email, dados) {
  return atualizar('UsuariosAutorizados', 'email', email, {
    nome: dados.nome,
    papel: dados.papel,
    ativo: dados.ativo
  });
}
