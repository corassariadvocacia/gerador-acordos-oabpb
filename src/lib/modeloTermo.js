import { dataIso } from './data.js';
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export const PAGINA_OABPB = { largura: 595.3, altura: 841.9, superior: 127.55, direita: 85.05, inferior: 70.85, esquerda: 85.05 };

export function formatoBloco(bloco) {
  const tipo = bloco.tipo || 'corpo';
  const centro = ['enderecamento', 'titulo', 'fecho', 'data', 'assinatura', 'respiro'].includes(tipo);
  // 1.0.17: 'secao' (titulo de secao da peticao, negrito, preso ao texto seguinte) e 'fonte'
  // (linha de fonte apos transcricao: 10 pt, alinhada a direita).
  // 'transcricao' segue o padrao de citacao das pecas da OAB/PB (11/09/2026): quadro com borda simples,
  // italico 11 pt, entrelinha simples e recuo esquerdo de 1416 twips (70,8 pt). Paragrafos de
  // transcricao seguidos formam um so quadro (Word e Google Docs juntam bordas iguais).
  // A linha de fonte fica no mesmo recuo do quadro; o titulo de secao e alinhado a esquerda (justificado
  // esticava os espacos quando quebrava em duas linhas).
  const extras = tipo === 'transcricao' ? { italico: true, recuoEsquerdo: 70.8, borda: true }
    : tipo === 'fonte' ? { recuoEsquerdo: 70.8 } : {};
  return {
    ...extras,
    alinhamento: centro ? 'center' : tipo === 'fonte' ? 'right' : tipo === 'secao' ? 'left' : 'both',
    tamanho: tipo === 'titulo' ? 13 : tipo === 'fonte' ? 10 : tipo === 'transcricao' ? 11 : 12,
    negrito: ['enderecamento', 'titulo', 'secao'].includes(tipo) || !!bloco.negrito,
    entrelinha: ['assinatura', 'transcricao'].includes(tipo) ? 1 : ['identificacao', 'fonte'].includes(tipo) ? 1.15 : 1.5,
    antes: tipo === 'respiro' ? 12 : tipo === 'secao' ? 12 : ['corpo', 'clausula', 'fecho', 'data'].includes(tipo) ? 6 : 0,
    depois: tipo === 'assinatura' || tipo === 'transcricao' ? 0 : tipo === 'titulo' ? 12 : 6,
    recuo: ['corpo', 'clausula'].includes(tipo) ? 36 : 0,
    manterProximo: ['enderecamento', 'titulo', 'identificacao', 'fecho', 'data', 'secao'].includes(tipo) || !!bloco.manterProximo,
    manterJunto: ['assinatura', 'enderecamento', 'titulo', 'identificacao', 'fecho', 'data', 'secao'].includes(tipo)
  };
}

// PETIÇÃO DO ACORDO (06/11/2026). O documento é uma petição conjunta protocolada na execução, não
// um termo avulso: o preâmbulo traz a qualificação COMPLETA do advogado executado (antes só o nome
// e "qualificado nos autos") e nomeia o ato em negrito 14 pt; não há título centralizado solto.
// Referências à OAB em negrito e caixa alta; nome do executado em negrito.
// RODAPÉ INSTITUCIONAL (06/11/2026): nova sede, idêntico ao dos modelos de CDA e petição inicial
// (gerador-cdas-motor, Timbrado.js). Texto, e não imagem: muda-se o endereço aqui, sem redesenhar arte.
export const RODAPE_OABPB = {
  linhas: [
    { texto: 'Ordem dos Advogados do Brasil Seccional Paraíba', negrito: true },
    { texto: 'Avenida João Cirilo da Silva, 4041, Altiplano Cabo Branco – João Pessoa/PB – Brasil – CEP 58046-005', negrito: false },
    { texto: 'Tel: (83) 3340-1000 – Site: www.oabpb.org.br', negrito: false },
  ],
  fonte: 'Work Sans',
  tamanho: 7.5,
  cor: '#404040',
};

export const ATO_ACORDO = 'TERMO DE CONFISSÃO DE DÍVIDA E ACORDO DE PAGAMENTO';
const OAB_EXTENSO = 'ORDEM DOS ADVOGADOS DO BRASIL – SECCIONAL DA PARAÍBA';

function formatarCpf(valor) {
  let d = String(valor == null ? '' : valor).replace(/\D/g, '');
  // CPF lido da planilha como numero perde os zeros a esquerda (1.0.15/1.0.16).
  if (d.length >= 9 && d.length < 11 && /^\d+$/.test(String(valor).trim())) d = d.padStart(11, '0');
  return d.length === 11 ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}` : String(valor || '').trim();
}

// Lança se faltar dado indispensável: peça de protocolo não sai com lacuna.
export function qualificacaoExecutado(acordo) {
  const nome = String(acordo.nome_executado || '').trim().toUpperCase();
  const oab = String(acordo.oab || '').trim();
  const cpf = formatarCpf(acordo.cpf);
  const endereco = String(acordo.endereco_executado || '').trim().replace(/[.;,\s]+$/, '');
  const email = String(acordo.email_executado || '').trim();
  const faltando = [!nome && 'nome', !oab && 'inscrição na OAB', !cpf && 'CPF', !endereco && 'endereço']
    .filter(Boolean);
  if (faltando.length) {
    throw new Error(`QUALIFICACAO_INCOMPLETA: informe ${faltando.join(', ')} do executado no cadastro do acordo antes de gerar a minuta`);
  }
  return {
    nome,
    texto: `${nome}, brasileiro(a), advogado(a) inscrito(a) na OAB/PB sob o nº ${oab}, inscrito(a) no CPF ` +
      `sob o nº ${cpf}, com endereço na ${endereco}${email ? `, endereço eletrônico ${email}` : ''}`,
  };
}

export function preambuloPeticao(acordo) {
  const executado = qualificacaoExecutado(acordo);
  const texto =
    `A ${OAB_EXTENSO}, exequente, já qualificada nos autos, por seus advogados e bastantes procuradores ao ` +
    `final assinados, e ${executado.texto}, executado(a), atuando em causa própria, vêm, respeitosamente, à ` +
    `presença de Vossa Excelência, nos autos da execução em epígrafe, apresentar o presente ${ATO_ACORDO}, ` +
    `nos termos das cláusulas a seguir expostas:`;
  return {
    tipo: 'corpo', texto,
    destaques: [
      { trecho: OAB_EXTENSO },
      { trecho: executado.nome },
      { trecho: 'OAB/PB' },
      { trecho: ATO_ACORDO, tamanho: 14 },
    ],
  };
}

// Divide o texto do bloco em trechos com negrito/tamanho próprios — usado pelo Google Docs e pelo
// Word, para os dois saírem iguais. `destaque` (prefixo, ex.: "CLÁUSULA PRIMEIRA:") continua valendo.
export function segmentosDoBloco(bloco) {
  const f = formatoBloco(bloco);
  const texto = String(bloco.texto || '');
  const marcas = Array.from(texto, () => ({ negrito: f.negrito, tamanho: f.tamanho }));
  if (bloco.destaque && texto.startsWith(bloco.destaque)) {
    for (let i = 0; i < bloco.destaque.length; i++) marcas[i].negrito = true;
  }
  for (const { trecho, tamanho } of bloco.destaques || []) {
    if (!trecho) continue;
    let inicio = texto.indexOf(trecho);
    while (inicio >= 0) {
      for (let i = inicio; i < inicio + trecho.length; i++) {
        marcas[i].negrito = true;
        if (tamanho) marcas[i].tamanho = tamanho;
      }
      inicio = texto.indexOf(trecho, inicio + trecho.length);
    }
  }
  const segmentos = [];
  let inicio = 0;
  for (let i = 1; i <= texto.length; i++) {
    const mudou = i === texto.length || marcas[i].negrito !== marcas[i - 1].negrito || marcas[i].tamanho !== marcas[i - 1].tamanho;
    if (mudou) {
      segmentos.push({ inicio, fim: i, texto: texto.slice(inicio, i), negrito: marcas[inicio].negrito, tamanho: marcas[inicio].tamanho });
      inicio = i;
    }
  }
  return segmentos;
}

// Preserva o texto juridico do template configurado; normaliza apenas os
// elementos fixos de apresentacao e o bloco institucional de assinaturas.
export function estruturarTermo(paragrafos, acordo) {
  const blocos = [];
  for (const original of paragrafos) {
    const texto = String(original).trim();
    if (!texto) continue;
    if (/^(THIAGO CORASSARI|FELIPE CORN[EÉ]LIO|HARRISON TARGINO)/i.test(texto)) continue;
    if (/^(Procurador da OAB|Assessor Jurídico da OAB|Presidente do Conselho|OAB[-/]PB)/i.test(texto)) continue;
    if (/^AO JU[IÍ]ZO FEDERAL/i.test(texto)) {
      const sigla = String(acordo.subsecao || 'CG').trim();
      const local = { CG: 'CAMPINA GRANDE', JP: 'JOÃO PESSOA' }[sigla.toUpperCase()] || sigla.toUpperCase();
      const vara = String(acordo.vara || '10').trim().replace(/[ªºa]+$/i, '');
      blocos.push({ tipo: 'enderecamento', texto: `AO JUÍZO FEDERAL DA ${vara}ª VARA DA SUBSEÇÃO JUDICIÁRIA DE ${local}` });
    } else if (/^\d{7}[-.]|^\d{20}/.test(texto)) {
      blocos.push({ tipo: 'identificacao', texto: `Processo: ${texto}`, destaque: 'Processo:' });
    } else if (/^TERMO DE CONFISS/i.test(texto)) {
      // Petição: o ato vai nomeado no preâmbulo, sem título centralizado autônomo.
      continue;
    } else if (/^A ORDEM DOS ADVOGADOS/i.test(texto)) {
      blocos.push(preambuloPeticao(acordo));
    } else if (/^(Joao|João) Pessoa/.test(texto)) {
      const iso = dataIso(acordo.data_envio || acordo.data_assinatura);
      const [ano, mes, dia] = iso.split('-').map(Number);
      blocos.push({ tipo: 'data', texto: `João Pessoa/PB, ${dia} de ${MESES[mes - 1]} de ${ano}.` });
    } else if (/^(Termos em que|Nesses termos)/i.test(texto)) {
      blocos.push({ tipo: 'fecho', texto: 'Nesses termos, pede deferimento.' });
    } else {
      const clausula = /^(CL[ÁA]USULA [^:]+:)/.exec(texto);
      blocos.push({ tipo: clausula ? 'clausula' : 'corpo', texto,
        ...(clausula ? { destaque: clausula[1] } : {}) });
    }
  }
  const assinaturas = [
    ['THIAGO CORASSARI DE LIMA', 'Procurador da OAB/PB', 'OAB/PB nº 32.436-B'],
    ['FELIPE CORNÉLIO VIEIRA DA CUNHA FILHO', 'Assessor Jurídico da OAB/PB', 'OAB/PB nº 35.012']
  ];
  for (const assinatura of assinaturas) {
    blocos.push({ tipo: 'respiro', texto: '', manterProximo: true });
    assinatura.forEach((texto, i) => blocos.push({ tipo: 'assinatura', texto, negrito: i === 0, manterProximo: i < 2 }));
  }
  const nomeExecutado = String(acordo.nome_executado || '').trim().toUpperCase();
  const oabExecutado = String(acordo.oab || '').trim();
  blocos.push({ tipo: 'respiro', texto: '', manterProximo: true });
  [
    '________________________________',
    nomeExecutado || 'ADVOGADO EXECUTADO',
    'Advogado EXECUTADO',
    `OAB/PB nº ${oabExecutado || '__________________'}`
  ].forEach((texto, i) => blocos.push({
    tipo: 'assinatura', texto, negrito: i === 1, manterProximo: i < 3
  }));
  return blocos;
}
