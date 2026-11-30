// Peticao pos-acordo vinda da Central de Analise (1.0.17, 29/11/2026). A redacao e da analise
// (Claude, lendo os autos no PJe); o Gerador so estrutura, confere e emite no padrao da OAB/PB.
// Funcoes puras: texto -> blocos do documento; conferencias de lacuna e de coerencia com o acordo.

export const SUBTIPOS_PETICAO = {
  suspensao: 'suspensão da execução',
  extincao: 'extinção da execução',
  desbloqueio: 'desbloqueio de valores',
  personalizada: 'petição personalizada'
};

// Assinaturas de toda peticao da Central (regra do titular, 26/11/2026): Thiago e Felipe, sem o Presidente.
export const ASSINATURAS_PETICAO = [
  ['THIAGO CORASSARI DE LIMA', 'Procurador da OAB/PB', 'OAB/PB nº 32.436-B'],
  ['FELIPE CORNÉLIO VIEIRA DA CUNHA FILHO', 'Assessor Jurídico da OAB/PB', 'OAB/PB nº 35.012']
];

const LINHA_DE_ASSINATURA = /^(THIAGO CORASSARI|FELIPE CORN[EÉ]LIO|HARRISON TARGINO|Procurador da OAB|Assessor Jur[ií]dico da OAB|Presidente do Conselho|OAB\/PB n[ºo°])/i;

// Peca de protocolo nao sai com lacuna: marcadores tipicos de rascunho bloqueiam a emissao.
export function lacunasDoTexto(texto) {
  const achados = [];
  const s = String(texto || '');
  const padroes = [
    [/\{\{[^}]*\}\}/, 'marcador {{ }}'], [/_{3,}/, 'linha para preencher (___)'],
    [/\[(preencher|inserir|completar|xx+|data|valor|id)[^\]]*\]/i, 'marcador entre colchetes'],
    [/\bX{3,}\b/, 'XXX'], [/\bTODO\b|\bPENDENTE_FONTE\b/i, 'pendência de rascunho'], [/\?\?/, '??']
  ];
  for (const [re, rotulo] of padroes) if (re.test(s)) achados.push(rotulo);
  return achados;
}

// Regra do titular para pecas da OAB/PB: referencia a OAB em NEGRITO E CAIXA ALTA no corpo
// (nao em transcricao, linha de fonte, identificacao nem assinatura).
const REFERENCIAS_OAB = /ORDEM DOS ADVOGADOS DO BRASIL(?:\s*[–-]\s*(?:SE[ÇC][ÃA]O|SECCIONAL) DA PARA[ÍI]BA)?|CONSELHO SECCIONAL|CONSELHO FEDERAL|OAB\/PB|\bOAB\b/g;
export function destaquesOab(texto) {
  return [...new Set(String(texto).match(REFERENCIAS_OAB) || [])].map((trecho) => ({ trecho }));
}

// Linha de lei ou decisao transcrita: artigo, paragrafo, inciso, supressao [...] ou item numerado
// da decisao ("2. Fica a secretaria..."), quando antecede uma linha de fonte entre parenteses.
function eTranscricao(linha) {
  return /^Art\.\s*\d|^§\s*\d|^[IVXLC]+\s*[-–]\s|^\[\.\.\.\]$/.test(linha);
}

export function estruturarPeticao(texto) {
  const linhas = String(texto || '').replace(/\r/g, '').split('\n').map((l) => l.trim());
  const blocos = [];
  for (const linha of linhas) {
    if (!linha) continue;
    if (LINHA_DE_ASSINATURA.test(linha)) continue;
    if (/^\|?\s*:?-{3,}/.test(linha)) continue;               // separador de tabela em markdown
    const semMarcacao = linha.replace(/^#+\s*/, '').replace(/\*\*/g, '');
    if (/^AO JU[IÍ]ZO/i.test(semMarcacao)) {
      blocos.push({ tipo: 'enderecamento', texto: semMarcacao.toUpperCase() });
    } else if (/^(Processo|Classe|Exequente|Executad[oa]|Assunto)\s*:/i.test(semMarcacao)) {
      const rotulo = semMarcacao.split(':')[0] + ':';
      blocos.push({ tipo: 'identificacao', texto: semMarcacao, destaque: rotulo });
    } else if (/^\d+\.\s+\S/.test(semMarcacao) && semMarcacao === semMarcacao.toUpperCase()) {
      blocos.push({ tipo: 'secao', texto: semMarcacao, negrito: true, manterProximo: true });
    } else if (/^\|/.test(semMarcacao)) {
      // Linhas seguidas de tabela markdown formam uma tabela so (a 1a linha e o cabecalho).
      const celulas = semMarcacao.replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
      const anterior = blocos[blocos.length - 1];
      if (anterior && anterior.tipo === 'tabela') anterior.linhas.push(celulas);
      else blocos.push({ tipo: 'tabela', texto: '', linhas: [celulas] });
    } else if (eTranscricao(semMarcacao)) {
      blocos.push({ tipo: 'transcricao', texto: semMarcacao });
    } else if (/^(Nesses termos|Termos em que)/i.test(semMarcacao)) {
      blocos.push({ tipo: 'fecho', texto: 'Nesses termos, pede deferimento.' });
    } else if (/^Jo[aã]o Pessoa\/?PB?,/i.test(semMarcacao)) {
      blocos.push({ tipo: 'data', texto: semMarcacao });
    } else if (/^\(.*\)\.?$/.test(semMarcacao)) {
      blocos.push({ tipo: 'fonte', texto: semMarcacao });     // linha de fonte da transcricao
    } else {
      blocos.push({ tipo: 'corpo', texto: semMarcacao, destaques: destaquesOab(semMarcacao) });
    }
  }
  // Transcricao de decisao ("2. Fica a secretaria...", "e) informacao..."): o que fica entre o
  // paragrafo numerado da peticao que a anuncia ("1.3 ...", "2.1 ...") e a linha de fonte e transcricao.
  const PARAGRAFO_DA_PETICAO = /^\d+\.\d+\s/;
  blocos.forEach((b, i) => {
    if (b.tipo !== 'fonte') return;
    for (let j = i - 1; j >= 0; j--) {
      const x = blocos[j];
      if (x.tipo === 'transcricao') continue;
      if (x.tipo !== 'corpo' || PARAGRAFO_DA_PETICAO.test(x.texto)) break;
      x.tipo = 'transcricao';
      delete x.destaques;
    }
  });
  // Uma transcricao sempre se cola na linha de fonte que a segue (nao fica separada pela pagina).
  blocos.forEach((b, i) => { if (b.tipo === 'transcricao' && blocos[i + 1]) b.manterProximo = true; });
  // Fecho, local/data e as duas assinaturas ficam na mesma pagina: so a ultima linha solta.
  ASSINATURAS_PETICAO.forEach((assinatura, k) => {
    blocos.push({ tipo: 'respiro', texto: '', manterProximo: true });
    assinatura.forEach((t, i) => blocos.push({ tipo: 'assinatura', texto: t, negrito: i === 0,
      manterProximo: !(k === ASSINATURAS_PETICAO.length - 1 && i === assinatura.length - 1) }));
  });
  return blocos;
}

// O que a peca precisa ter para ser emitida.
export function conferirEstrutura(blocos) {
  const faltas = [];
  if (!blocos.some((b) => b.tipo === 'enderecamento')) faltas.push('endereçamento ("AO JUÍZO...")');
  if (!blocos.some((b) => b.tipo === 'identificacao' && /^Processo:/i.test(b.texto))) faltas.push('número do processo ("Processo: ...")');
  if (!blocos.some((b) => b.tipo === 'fecho')) faltas.push('fecho ("Nesses termos, pede deferimento.")');
  if (!blocos.some((b) => b.tipo === 'data')) faltas.push('local e data');
  return faltas;
}

// Coerencia entre o tipo de peticao pedido e o estado do acordo gravado no Gerador.
export function avisosDeCoerencia(subtipo, acordo, texto) {
  const avisos = [];
  if (!acordo) {
    avisos.push('Não há acordo no Gerador para esta inscrição: confira se a petição se apoia em outro fato (bloqueio, pagamento direto).');
    return avisos;
  }
  const pagas = Number(acordo.parcelasPagas) || 0;
  const total = Number(acordo.parcelasTotal) || 0;
  // 30/11/2026 (regra do titular): no cartao, qualquer que seja o numero de parcelas, pede-se a extincao; nos demais casos
  // basta a informacao da operadora sobre o que foi pago - o Gerador so avisa, nunca bloqueia.
  if (acordo.cartao && subtipo === 'suspensao') {
    avisos.push(`O acordo ${acordo.id} é no cartão de crédito: pela regra do titular, pede-se a extinção da execução, não a suspensão.`);
  }
  if (subtipo === 'extincao' && total && pagas < total && !acordo.cartao) {
    avisos.push(`Extinção pedida, mas o acordo ${acordo.id} tem ${pagas} de ${total} parcelas confirmadas: confira a quitação antes de emitir.`);
  }
  if (subtipo === 'suspensao' && total && pagas === 0 && !acordo.cartao) {
    avisos.push(`Suspensão pedida, mas nenhuma parcela do acordo ${acordo.id} está confirmada no Gerador.`);
  }
  const digitos = (v) => String(v || '').replace(/\D/g, '');
  const noTexto = new Set((String(texto || '').match(/\d{7}-?\d{2}\.?\d{4}\.?\d\.?\d{2}\.?\d{4}/g) || []).map(digitos));
  const doAcordo = (acordo.processos || []).map(digitos).filter(Boolean);
  if (doAcordo.length && noTexto.size && !doAcordo.some((p) => noTexto.has(p))) {
    avisos.push(`O processo da petição não é o do acordo ${acordo.id} (${(acordo.processos || []).join(', ')}): confira.`);
  }
  return avisos;
}
