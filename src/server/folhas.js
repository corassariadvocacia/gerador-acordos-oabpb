export const ESTRUTURA = {
  Acordos: [
    'id_acordo', 'nome_executado', 'cpf', 'oab', 'whatsapp', 'vara', 'subsecao',
    'cidade_assinatura', 'data_assinatura', 'valor_principal', 'valor_cda_original',
    'desfecho', 'status', 'status_paralelo', 'versao', 'responsavel', 'arquivado',
    'motivo_arquivamento', 'criado_em', 'atualizado_em', 'data_envio',
    // Acrescentada em 23/09/2026 (prazo da suspensao, secao 9). Colunas novas
    // entram sempre no FIM: a leitura e posicional.
    'prazo_status_paralelo', 'etapa_quadro',
    // Acrescentadas em 06/11/2026: qualificação completa do executado na petição do acordo.
    'endereco_executado', 'email_executado'
  ],
  Processos: ['id_processo', 'id_acordo', 'cnj', 'protocolado', 'data_protocolo', 'referencia_peticao', 'observacao'],
  Exercicios: ['id_exercicio', 'id_acordo', 'bloco', 'rotulo_bloco', 'ano', 'incluido'],
  Condicoes: [
    'id_condicao', 'id_acordo', 'tipo', 'bloco', 'meio', 'valor', 'parcelas',
    'primeiro_vencimento', 'tem_entrada', 'valor_entrada', 'vencimento_entrada',
    'percentual_aplicado', 'base_calculo', 'exigivel_para_protocolo', 'ordem',
    // Acrescentadas em 23/09/2026: a condicao de taxas guarda honorarios e
    // custas separados, para a edicao reconstituir os valores gravados.
    'valor_honorarios', 'valor_custas', 'percentual_custas'
  ],
  Parcelas: [
    'id_parcela', 'id_condicao', 'numero', 'tipo_parcela', 'valor', 'vencimento',
    'situacao', 'data_confirmacao', 'comprovante_ref', 'operador'
  ],
  Autorizacoes: [
    'id_autorizacao', 'id_acordo', 'tipo', 'autorizador', 'justificativa',
    'pendencias', 'novos_vencimentos', 'criado_em'
  ],
  EventosAuditoria: [
    'id_evento', 'data_hora', 'conta', 'acao', 'entidade', 'id_entidade',
    'estado_anterior', 'estado_posterior', 'justificativa'
  ],
  // `situacao` (ativa, superada, erro) acrescentada em 23/09/2026: secoes 8 e 11.
  Arquivos: ['id_arquivo', 'id_acordo', 'tipo', 'versao', 'nome', 'url_drive', 'gerado_em', 'gerado_por', 'situacao'],
  UsuariosAutorizados: ['email', 'nome', 'papel', 'ativo', 'incluido_por', 'incluido_em'],
  // 1.0.20 (10/12/2026): copia na conta do titular de tudo o que o Gerador e as
  // operadoras geram no acervo (regra do titular: tudo no Drive dele).
  Backups: ['id_origem', 'nome', 'caminho', 'id_copia', 'url_copia', 'origem_modificada_em', 'copiado_em', 'situacao'],
  Parametros: ['chave', 'valor', 'descricao', 'atualizado_por', 'atualizado_em']
};

export const PARAMETROS_PADRAO = [
  { chave: 'percentual_honorarios', valor: '10', descricao: 'Percentual de honorarios sobre o principal' },
  { chave: 'percentual_custas', valor: '0.5', descricao: 'Percentual de custas sobre o valor da CDA original' },
  { chave: 'parcelas_padrao', valor: '6', descricao: 'Numero de parcelas sugerido' },
  { chave: 'retencao_backup_dias', valor: '30', descricao: 'Dias de retencao das copias de backup' },
  { chave: 'prazo_suspensao_padrao_dias', valor: '60', descricao: 'Prazo padrao de suspensao' }
];

export function abasObrigatorias() {
  return Object.keys(ESTRUTURA);
}

export function colunasDaAba(nome) {
  return ESTRUTURA[nome] ? [...ESTRUTURA[nome]] : [];
}

export function validarCabecalhos(nome, cabecalhosNaPlanilha) {
  const esperadas = colunasDaAba(nome);
  const presentes = new Set(cabecalhosNaPlanilha || []);
  const faltantes = esperadas.filter((coluna) => !presentes.has(coluna));
  const excedentes = [...presentes].filter((coluna) => !esperadas.includes(coluna));
  return { ok: faltantes.length === 0, faltantes, excedentes };
}
