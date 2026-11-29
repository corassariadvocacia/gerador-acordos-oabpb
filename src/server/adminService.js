import {
  atualizar,
  comTrava,
  definirParametro,
  inserir,
  lerTodos,
  planilha,
  textoOriginalDaFormula,
  valorParaCelula
} from './Datastore.js';
import { ESTRUTURA } from './folhas.js';
import { registrarEvento } from './auditoria.js';

// Administracao (secao 10 e criterio de aceite 2): so o administrador altera
// parametros e a lista de acesso. A checagem de papel fica no entrypoint; aqui
// ficam a validacao e a trilha de auditoria.

// Parametros que a tela pode alterar, com faixa valida. Identificadores de
// pasta, template e base nao entram: mudar alvo de gravacao e configuracao de
// implantacao, e nao ajuste do dia a dia.
export const PARAMETROS_EDITAVEIS = {
  percentual_honorarios: { minimo: 0, maximo: 100, inteiro: false },
  percentual_custas: { minimo: 0, maximo: 100, inteiro: false },
  parcelas_padrao: { minimo: 1, maximo: 120, inteiro: true },
  retencao_backup_dias: { minimo: 1, maximo: 3650, inteiro: true },
  prazo_suspensao_padrao_dias: { minimo: 1, maximo: 3650, inteiro: true }
};

export const PAPEIS_VALIDOS = ['operador', 'autorizador', 'administrador'];

function texto(valor) {
  if (valor instanceof Date) return valor.toISOString();
  return valor === undefined || valor === null ? '' : String(valor);
}

export function listarParametrosEditaveis() {
  const registros = lerTodos('Parametros');
  return Object.keys(PARAMETROS_EDITAVEIS).map((chave) => {
    const registro = registros.find((r) => r.chave === chave) || {};
    return {
      chave,
      valor: texto(registro.valor),
      descricao: texto(registro.descricao),
      atualizado_por: texto(registro.atualizado_por),
      atualizado_em: texto(registro.atualizado_em),
      ...PARAMETROS_EDITAVEIS[chave]
    };
  });
}

export function validarParametro(chave, valorBruto) {
  const regra = PARAMETROS_EDITAVEIS[chave];
  if (!regra) throw new Error(`PARAMETRO_PROTEGIDO: ${chave}`);
  const valor = Number(String(valorBruto).trim().replace(',', '.'));
  if (!Number.isFinite(valor) || String(valorBruto).trim() === '') {
    throw new Error(`PARAMETRO_INVALIDO: ${chave}`);
  }
  if (regra.inteiro && !Number.isInteger(valor)) throw new Error(`PARAMETRO_INVALIDO: ${chave} exige inteiro`);
  if (valor < regra.minimo || valor > regra.maximo) {
    throw new Error(`PARAMETRO_FORA_DA_FAIXA: ${chave} (${regra.minimo} a ${regra.maximo})`);
  }
  return String(valor);
}

// Tudo ou nada: valida todas as mudancas antes de gravar a primeira.
export function definirParametrosEditaveis(mudancas, conta) {
  const entradas = Object.entries(mudancas || {});
  if (!entradas.length) throw new Error('NENHUMA_MUDANCA');
  const validadas = entradas.map(([chave, valor]) => [chave, validarParametro(chave, valor)]);
  return comTrava(() => {
    const atuais = new Map(lerTodos('Parametros').map((r) => [r.chave, texto(r.valor)]));
    for (const [chave, valor] of validadas) {
      if (atuais.get(chave) === valor) continue;
      definirParametro(chave, valor, conta);
      registrarEvento({
        conta,
        acao: 'definirParametro',
        entidade: 'Parametros',
        idEntidade: chave,
        antes: { valor: atuais.get(chave) || '' },
        depois: { valor },
        justificativa: ''
      });
    }
    return listarParametrosEditaveis();
  });
}

export function listarUsuarios() {
  return lerTodos('UsuariosAutorizados').map((r) => ({
    email: texto(r.email),
    nome: texto(r.nome),
    papel: texto(r.papel),
    ativo: texto(r.ativo) || 'sim',
    incluido_por: texto(r.incluido_por),
    incluido_em: texto(r.incluido_em)
  }));
}

function ativoAdministrador(registro) {
  return (
    String(registro.papel).toLowerCase() === 'administrador' &&
    String(registro.ativo).toLowerCase() !== 'nao'
  );
}

// Inclui ou altera um usuario. Recusa papel desconhecido, email malformado e a
// retirada do ultimo administrador ativo (o sistema ficaria sem quem o gerencie).
export function definirUsuario(dados, conta) {
  const email = String((dados && dados.email) || '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('EMAIL_INVALIDO');
  const papel = String((dados && dados.papel) || '').trim().toLowerCase();
  if (!PAPEIS_VALIDOS.includes(papel)) throw new Error('PAPEL_INVALIDO');
  const ativo = String((dados && dados.ativo) || 'sim').trim().toLowerCase();
  if (!['sim', 'nao'].includes(ativo)) throw new Error('ATIVO_INVALIDO');
  const nome = String((dados && dados.nome) || '').trim() || email;

  return comTrava(() => {
    const registros = lerTodos('UsuariosAutorizados');
    const existente = registros.find((r) => String(r.email).trim().toLowerCase() === email);
    const continuaAdministrador = papel === 'administrador' && ativo === 'sim';
    if (existente && ativoAdministrador(existente) && !continuaAdministrador) {
      const administradores = registros.filter(ativoAdministrador).length;
      if (administradores <= 1) throw new Error('ULTIMO_ADMINISTRADOR');
    }
    if (existente) {
      atualizar('UsuariosAutorizados', 'email', existente.email, { nome, papel, ativo });
    } else {
      inserir('UsuariosAutorizados', {
        email,
        nome,
        papel,
        ativo,
        incluido_por: conta,
        incluido_em: new Date()
      });
    }
    registrarEvento({
      conta,
      acao: existente ? 'alterarUsuario' : 'incluirUsuario',
      entidade: 'UsuariosAutorizados',
      idEntidade: email,
      antes: existente
        ? { nome: texto(existente.nome), papel: texto(existente.papel), ativo: texto(existente.ativo) }
        : null,
      depois: { nome, papel, ativo },
      justificativa: ''
    });
    return listarUsuarios();
  });
}

// Reparo das celulas que o Sheets transformou em formula antes da correcao
// A13 (texto iniciado por + = - @ gravado sem apostrofo). O valor lido vira
// erro (#ERROR!, #NAME?...), mas o texto digitado continua guardado como
// formula: e dele que o reparo parte — nada e reconstituido por inferencia.
// `aplicar = false` so lista (conferencia); `true` regrava como texto literal e
// registra um evento de auditoria por celula.
const ERRO_DE_FORMULA = /^#(ERROR!|NAME\?|VALUE!|REF!|N\/A|DIV\/0!|NUM!|NULL!)$/;

export { textoOriginalDaFormula };

let eventosEmCache = null;

function valorNaAuditoria(aba, id, coluna) {
  if (!eventosEmCache) eventosEmCache = lerTodos('EventosAuditoria');
  const candidatos = eventosEmCache
    .filter((e) => String(e.entidade) === aba && String(e.id_entidade) === id && e.estado_posterior)
    .sort((a, b) => new Date(b.data_hora) - new Date(a.data_hora));
  for (const evento of candidatos) {
    try {
      const estado = JSON.parse(evento.estado_posterior);
      const valor = estado && estado[coluna];
      if (typeof valor === 'string' && valor && !ERRO_DE_FORMULA.test(valor)) return valor;
    } catch (erro) {
      // evento sem JSON valido: ignora
    }
  }
  return null;
}

export function repararCelulasFormula(conta, aplicar) {
  eventosEmCache = null;
  const base = planilha();
  const achados = [];
  for (const nome of Object.keys(ESTRUTURA)) {
    const aba = base.getSheetByName(nome);
    if (!aba) continue;
    const ultima = aba.getLastRow();
    const colunas = ESTRUTURA[nome];
    if (ultima < 2) continue;
    const faixa = aba.getRange(2, 1, ultima - 1, colunas.length);
    const valores = faixa.getValues();
    const formulas = faixa.getFormulas();
    valores.forEach((linha, i) => {
      linha.forEach((valor, j) => {
        if (!ERRO_DE_FORMULA.test(String(valor))) return;
        let original = textoOriginalDaFormula(formulas[i][j]);
        let fonte = 'formula';
        // Sem formula, o erro foi regravado como texto e o original so
        // existe na auditoria: vale o ultimo evento que gravou esse campo.
        if (original === null) {
          original = valorNaAuditoria(nome, String(linha[0]), colunas[j]);
          fonte = 'auditoria';
        }
        if (original === null) return;
        achados.push({
          aba: nome,
          linha: i + 2,
          coluna: colunas[j],
          id: String(linha[0]),
          valor_lido: String(valor),
          texto_original: original,
          fonte
        });
      });
    });
  }
  if (!aplicar) return { aplicado: false, celulas: achados };
  return comTrava(() => {
    for (const achado of achados) {
      const aba = base.getSheetByName(achado.aba);
      aba
        .getRange(achado.linha, ESTRUTURA[achado.aba].indexOf(achado.coluna) + 1, 1, 1)
        .setValues([[valorParaCelula(achado.texto_original)]]);
      registrarEvento({
        conta,
        acao: 'repararCelulaFormula',
        entidade: achado.aba,
        idEntidade: achado.id,
        antes: { [achado.coluna]: achado.valor_lido },
        depois: { [achado.coluna]: achado.texto_original },
        justificativa: `texto gravado como formula antes da correcao A13 (origem: ${achado.fonte})`
      });
    }
    return { aplicado: true, celulas: achados };
  });
}
