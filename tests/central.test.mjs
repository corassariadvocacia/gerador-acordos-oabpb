import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  montarCamposAcordo, compararComAnalise, varaDoProcesso, desfechoDaOpcao, formatarCnjPrefill
} from '../src/lib/prefillCentral.js';
import {
  estruturarPeticao, lacunasDoTexto, conferirEstrutura, avisosDeCoerencia
} from '../src/lib/peticaoCentral.js';
import { contatosDoRegistro, enderecoDoRegistro } from '../src/server/cadastroService.js';
import { formatoBloco as formatoBlocoDe } from '../src/lib/modeloTermo.js';
import { montarPartesDocx, largurasDasColunas, MANCHA_TWIPS } from '../src/lib/docx.js';

const opcao = (id, meio, parcelas, total, honorarios, custas, anos) =>
  ({ id, meio, parcelas, total, honorarios, custas, total_com_taxas: total + honorarios + custas, anos, condicao: null });
const caso = {
  nome: 'Iwwi Ptiezi',
  cruzamento: { pje: { resumo: '0984423-13.2026.4.05.8201 (10ª Vara Federal PB): decisão 179735042.' } },
  execucoes: []
};
const aceiteCartao = {
  vencimento: '2026-12-05', resumo: 'Cartão em até 18x',
  escolhas: [{ indice: 0, processo: '0984423-13.2026.4.05.8201',
    opcao: opcao('refis_100_cartao', 'cartao', 18, 657277, 65728, 5084, [2019, 2020, 2021, 2022, 2023, 2024, 2025]) }]
};
const cadastro = { nome: 'Iwwi Ptiezi Ogovxta mo Baeji', endereco: 'Rua A, 10, Centro, Guarabira/PB, CEP 58200-000', email: 'anna@exemplo.com', telefone: '83999990000' };

test('preenche o acordo a partir do aceite: valores, datas, processo, vara e subsecao', () => {
  const { campos, avisos } = montarCamposAcordo({ pedido: { id: 'P-20261128-005', inscricao: '90002' }, caso, aceite: aceiteCartao, cadastro });
  assert.equal(campos.nomeExecutado, 'IWWI PTIEZI OGOVXTA MO BAEJI');
  assert.equal(campos.oab, '90002');
  assert.equal(campos.processo1, '0984423-13.2026.4.05.8201');
  assert.equal(campos.vara, '10');
  assert.equal(campos.subsecao, 'CG');
  assert.equal(campos.valorPrincipal, 6572.77);
  assert.equal(campos.valorHonorarios, 657.28);
  assert.equal(campos.valorCustas, 50.84);
  assert.deepEqual(campos.exercicios, [2019, 2020, 2021, 2022, 2023, 2024, 2025]);
  assert.equal(campos.desfecho, 'adimplemento_cartao');
  assert.deepEqual(campos.principal, { meio: 'cartao', parcelas: 18, primeiroVencimento: '2026-12-05' });
  assert.deepEqual(campos.taxas, { meio: 'cartao', parcelas: 1, primeiroVencimento: '2026-12-05' });
  assert.deepEqual(avisos, []);
});

test('o que falta vira aviso, nunca palpite', () => {
  const semVara = { ...caso, cruzamento: {} };
  const aceite = { ...aceiteCartao, escolhas: [{ ...aceiteCartao.escolhas[0], processo: '0001234-56.2026.4.05.8205' }] };
  const { campos, avisos } = montarCamposAcordo({ pedido: { id: 'P', inscricao: '1' }, caso: semVara, aceite, cadastro: null });
  assert.equal(campos.vara, '');
  assert.equal(campos.subsecao, '');
  assert.equal(campos.enderecoExecutado, '');
  assert.ok(avisos.some((a) => /Subseção/.test(a)));
  assert.ok(avisos.some((a) => /Vara/.test(a)));
  assert.ok(avisos.some((a) => /Endereço/.test(a)));
  assert.ok(avisos.some((a) => /Nome completo/.test(a)));
  assert.throws(() => montarCamposAcordo({ pedido: {}, caso, aceite: { escolhas: [] }, cadastro }), /ACEITE_VAZIO/);
});

test('duas execucoes somam valores e anos; mais de duas avisa', () => {
  const e2 = { indice: 1, processo: '0911886-32.2020.4.05.8200', opcao: opcao('refis_100_cartao', 'cartao', 18, 100000, 10000, 3000, [2015, 2016]) };
  const { campos, avisos } = montarCamposAcordo({ pedido: { id: 'P', inscricao: '1' }, caso, aceite: { ...aceiteCartao, escolhas: [aceiteCartao.escolhas[0], e2] }, cadastro });
  assert.equal(campos.valorPrincipal, 7572.77);
  assert.equal(campos.valorCustas, 80.84);
  assert.equal(campos.processo2, '0911886-32.2020.4.05.8200');
  assert.deepEqual(campos.exercicios.slice(0, 2), [2015, 2016]);
  assert.ok(avisos.some((a) => /subseções diferentes/.test(a)));
  const tres = { ...aceiteCartao, escolhas: [aceiteCartao.escolhas[0], e2, { ...e2, indice: 2 }] };
  assert.ok(montarCamposAcordo({ pedido: { id: 'P', inscricao: '1' }, caso, aceite: tres, cadastro }).avisos.some((a) => /mais de duas/.test(a)));
});

test('desfecho segue o meio e o numero de parcelas', () => {
  assert.equal(desfechoDaOpcao({ meio: 'cartao', parcelas: 18 }), 'adimplemento_cartao');
  assert.equal(desfechoDaOpcao({ meio: 'boleto', parcelas: 1 }), 'pagamento_boleto_unico');
  assert.equal(desfechoDaOpcao({ meio: 'boleto', parcelas: 6 }), 'parcelamento_boletos');
  assert.equal(varaDoProcesso(caso, '0984423-13.2026.4.05.8201'), '10');
  assert.equal(formatarCnjPrefill('09844231320264058201'), '0984423-13.2026.4.05.8201');
});

test('a comparacao aponta cada campo mudado e ignora formatacao', () => {
  const { campos } = montarCamposAcordo({ pedido: { id: 'P', inscricao: '90002' }, caso, aceite: aceiteCartao, cadastro });
  const igual = {
    nomeExecutado: 'iwwi ptiezi ogovxta mo baeji', oab: '90002', processos: ['09844231320264058201'],
    valorPrincipal: 6572.77, valorHonorariosInformado: 657.28, valorCustasInformado: 50.84,
    exercicios: [2025, 2019, 2020, 2021, 2022, 2023, 2024].map((ano) => ({ ano })), desfecho: 'adimplemento_cartao',
    principal: { meio: 'cartao', parcelas: 18, primeiroVencimento: '2026-12-05' },
    taxas: { meio: 'cartao', parcelas: 1, primeiroVencimento: '2026-12-05', naoSeAplica: false }
  };
  assert.deepEqual(compararComAnalise(campos, igual), []);
  const mudado = { ...igual, valorPrincipal: 6000, principal: { ...igual.principal, parcelas: 12 }, exercicios: [{ ano: 2019 }] };
  assert.deepEqual(compararComAnalise(campos, mudado), ['valor principal', 'exercícios', 'parcelas']);
  assert.deepEqual(compararComAnalise(campos, { ...igual, taxas: { ...igual.taxas, naoSeAplica: true } }), ['meio das taxas']);
});

const PETICAO = `AO JUÍZO DA 10ª VARA FEDERAL DA SEÇÃO JUDICIÁRIA DA PARAÍBA
Processo: 0984423-13.2026.4.05.8201
Classe: EXECUÇÃO DE TÍTULO EXTRAJUDICIAL
Executada: IWWI PTIEZI OGOVXTA MO BAEJI
A ORDEM DOS ADVOGADOS DO BRASIL – SEÇÃO DA PARAÍBA, já qualificada nos autos, vem requerer a EXTINÇÃO DA EXECUÇÃO.
1. A OBRIGAÇÃO ESTÁ SATISFEITA
1.1 O débito foi quitado em 05/12/2026.
Art. 924. Extingue-se a execução quando:
(Lei nº 13.105, de 16 de março de 2015 – Código de Processo Civil, art. 924, II, redação vigente.)
| Data | Ato | Documento |
|---|---|---|
| 05/12/2026 | Pagamento | comprovante anexo |
Nesses termos, pede deferimento.
João Pessoa/PB, 6 de dezembro de 2026.
THIAGO CORASSARI DE LIMA
Procurador da OAB/PB
OAB/PB nº 32.436-B`;

test('a peticao vira blocos no padrao da OAB/PB, com as duas assinaturas fixas', () => {
  const blocos = estruturarPeticao(PETICAO);
  assert.equal(blocos[0].tipo, 'enderecamento');
  assert.equal(blocos.filter((b) => b.tipo === 'identificacao' && /:/.test(b.texto)).length >= 3, true);
  assert.ok(blocos.some((b) => b.tipo === 'secao' && b.texto.startsWith('1. A OBRIGAÇÃO')));
  assert.ok(blocos.some((b) => b.tipo === 'fonte' && b.texto.startsWith('(Lei nº 13.105')));
  const tabela = blocos.find((b) => b.tipo === 'tabela');
  assert.deepEqual(tabela.linhas, [['Data', 'Ato', 'Documento'], ['05/12/2026', 'Pagamento', 'comprovante anexo']]);
  assert.ok(!blocos.some((b) => /^\|?\s*-{3}/.test(b.texto)));
  assert.equal(blocos.find((b) => b.texto.startsWith('Art. 924')).tipo, 'transcricao');
  assert.equal(blocos.find((b) => b.texto.startsWith('Art. 924')).manterProximo, true);
  const assinaturas = blocos.filter((b) => b.tipo === 'assinatura').map((b) => b.texto);
  assert.deepEqual(assinaturas, ['THIAGO CORASSARI DE LIMA', 'Procurador da OAB/PB', 'OAB/PB nº 32.436-B',
    'FELIPE CORNÉLIO VIEIRA DA CUNHA FILHO', 'Assessor Jurídico da OAB/PB', 'OAB/PB nº 35.012']);
  assert.deepEqual(conferirEstrutura(blocos), []);
  assert.deepEqual(lacunasDoTexto(PETICAO), []);
  const preambulo = blocos.find((b) => b.texto.startsWith('A ORDEM DOS ADVOGADOS'));
  assert.ok(preambulo.destaques.some((d) => /ORDEM DOS ADVOGADOS DO BRASIL – SEÇÃO DA PARAÍBA/.test(d.trecho)));
});

test('transcricao de decisao entre o paragrafo numerado e a linha de fonte vira quadro; assinaturas presas', () => {
  const texto = [
    'AO JUÍZO DA 10ª VARA FEDERAL DA SEÇÃO JUDICIÁRIA DA PARAÍBA', 'Processo: 0938644-35.2026.4.05.8201',
    '2.1 A própria decisão já autorizou a secretaria a interrompê-las:',
    '2. Fica a secretaria da unidade AUTORIZADA a efetivar o cancelamento:', '[...]',
    'e) informação de quitação da dívida, devidamente confirmada pela parte exequente;',
    '(Decisão de 16/10/2026, ID 195358712, item 2, alínea "e".)',
    '2.2 Esta petição é a confirmação da exequente.',
    'Nesses termos, pede deferimento.', 'João Pessoa/PB, 26 de novembro de 2026.'
  ].join('\n');
  const blocos = estruturarPeticao(texto);
  const tipo = (inicio) => blocos.find((b) => b.texto.startsWith(inicio)).tipo;
  assert.equal(tipo('2.1 A própria'), 'corpo');
  assert.equal(tipo('2. Fica a secretaria'), 'transcricao');
  assert.equal(tipo('[...]'), 'transcricao');
  assert.equal(tipo('e) informação'), 'transcricao');
  assert.equal(tipo('(Decisão de'), 'fonte');
  assert.equal(tipo('2.2 Esta'), 'corpo');
  const finais = blocos.slice(blocos.findIndex((b) => b.tipo === 'data'));
  assert.deepEqual(finais.map((b) => !!formatoBlocoDe(b).manterProximo).slice(0, -1).every(Boolean), true);
  assert.equal(formatoBlocoDe(finais[finais.length - 1]).manterProximo, false);
});

test('Word: tabela com colunas calibradas, celulas centralizadas em 10 pt e quadro na transcricao', () => {
  const partes = montarPartesDocx({ blocos: estruturarPeticao(PETICAO), titulo: 'teste' });
  const xml = partes.find((p) => p.nome === 'word/document.xml').conteudo;
  assert.match(xml, /<w:tbl><w:tblPr><w:jc w:val="center"\/>/);
  assert.match(xml, /<w:vAlign w:val="center"\/>/);
  assert.match(xml, /<w:sz w:val="20"\/><w:b\/>/);              // cabecalho 10 pt negrito
  assert.match(xml, /<w:pBdr>.*<w:i\/>.*Art\. 924/s);          // quadro + italico na transcricao
  assert.match(xml, /w:left="1416"/);
  const linhas = [['Data', 'Ato', 'Documento'], ['10/04/2026', 'Ajuizamento da execução (CDA de teste)', 'ID 000000001'],
    ['29/11/2026', 'Pagamento de teste', 'comprovante de teste']];
  const larguras = largurasDasColunas(linhas);
  assert.ok(larguras.reduce((s, v) => s + v, 0) <= MANCHA_TWIPS);
  assert.ok(larguras[0] >= 10 * 118 + 230, 'a coluna de data cabe "10/04/2026" numa linha');
  assert.ok(larguras[1] > larguras[0], 'a coluna de texto longo fica com a sobra');
});

test('lacuna ou peca incompleta bloqueiam a emissao', () => {
  assert.ok(lacunasDoTexto('valor de R$ ____ pago').length);
  assert.ok(lacunasDoTexto('em {{DATA}}').length);
  assert.ok(lacunasDoTexto('ID [preencher]').length);
  assert.ok(conferirEstrutura(estruturarPeticao('Texto solto sem cabeçalho')).length >= 3);
});

test('coerencia com o acordo gravado', () => {
  const acordo = { id: 'ACO-00040', processos: ['0984423-13.2026.4.05.8201'], parcelasPagas: 3, parcelasTotal: 18 };
  assert.ok(avisosDeCoerencia('extincao', acordo, PETICAO).some((a) => /3 de 18/.test(a)));
  assert.deepEqual(avisosDeCoerencia('suspensao', acordo, PETICAO), []);
  assert.ok(avisosDeCoerencia('suspensao', { ...acordo, parcelasPagas: 0 }, PETICAO).some((a) => /nenhuma parcela/.test(a)));
  assert.ok(avisosDeCoerencia('extincao', { ...acordo, processos: ['0911886-32.2020.4.05.8200'], parcelasPagas: 18 }, PETICAO)
    .some((a) => /não é o do acordo/.test(a)));
  assert.ok(avisosDeCoerencia('extincao', null, PETICAO).some((a) => /Não há acordo/.test(a)));
  // 30/11/2026: cartao -> extincao mesmo com parcelas futuras; suspensao no cartao gera aviso
  assert.deepEqual(avisosDeCoerencia('extincao', { ...acordo, cartao: true, parcelasPagas: 0 }, PETICAO), []);
  assert.ok(avisosDeCoerencia('suspensao', { ...acordo, cartao: true }, PETICAO).some((a) => /cartão de crédito/.test(a)));
});

test('contatos do Cadastro sao lidos de forma tolerante, sem CPF', () => {
  const r = { nome: 'X', cpf: '12345678909', emailPrincipal: 'x@y.com', celular: '(83) 99999-0000',
    endereco: { logradouro: 'Rua A', numero: '10', bairro: 'Centro', cidade: 'João Pessoa', uf: 'PB', cep: '58000-000' } };
  const c = contatosDoRegistro(r);
  assert.equal(c.email, 'x@y.com');
  assert.equal(c.telefone, '(83) 99999-0000');
  assert.equal(c.endereco, 'Rua A, 10, Centro, João Pessoa/PB, CEP 58000-000');
  assert.ok(!JSON.stringify(c).includes('12345678909'));
  assert.equal(enderecoDoRegistro({ endereco: 'Av. B, 5' }), 'Av. B, 5');
  assert.equal(contatosDoRegistro({}).email, '');
});
