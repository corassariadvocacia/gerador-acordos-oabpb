// Prévia da petição do acordo 1.0.11 (dados FICTÍCIOS), pelo mesmo caminho do .docx de produção:
// texto do modelo configurado -> marcadores -> estruturarTermo -> montarPartesDocx -> ZIP.
// Uso: node previa-peticao-acordo-1.0.11.mjs <raiz-do-projeto> <saida.docx>
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const [raiz, saida] = process.argv.slice(2);
const imp = (rel) => import(pathToFileURL(path.join(raiz, rel)).href);
const { montarClausulas } = await imp('src/lib/clausulas.js');
const { estruturarTermo } = await imp('src/lib/modeloTermo.js');
const { montarPartesDocx } = await imp('src/lib/docx.js');
const { montarZip } = await imp('scripts/verificar-docx.mjs');
const { formatarDataBr } = await imp('src/lib/data.js');

const acordo = {
  nome_executado: 'FULANO DE TAL DA SILVA', oab: '12.345', cpf: '12345678909',
  endereco_executado: 'Rua das Acácias, nº 100, apto. 201, Bairro dos Estados, João Pessoa/PB, CEP 58030-000',
  email_executado: 'fulano@exemplo.com.br',
  vara: '10', subsecao: 'CG', data_envio: '2026-11-06'
};
const clausulas = montarClausulas({
  nomeExecutado: acordo.nome_executado, valorPrincipal: 4250, dataAssinatura: '2026-11-06',
  exercicios: [2020, 2021, 2022, 2023, 2024].map((ano) => ({ ano })),
  condicoes: [
    { tipo: 'principal', meio: 'boleto', valor: 4250, parcelas: 5, primeiroVencimento: '2026-12-10' },
    { tipo: 'honorarios', meio: 'boleto', valor: 425, parcelas: 1, primeiroVencimento: '2026-12-10' },
    { tipo: 'custas', meio: 'boleto', valor: 21.25, parcelas: 1, primeiroVencimento: '2026-12-10' }
  ],
  desfecho: 'parcelamento_boletos'
});
// Texto do "MODELO - Acordo (OAB/PB)" (Parametros.template_acordo_id), lido do Drive em 06/11/2026.
const modelo = [
  'AO JUIZO FEDERAL DA 10a VARA DA SUBSEÇÃO JUDICIARIA DE CG',
  '0800001-02.2026.4.05.8201',
  'TERMO DE CONFISSAO DE DIVIDA E ACORDO DE PAGAMENTO',
  `A ORDEM DOS ADVOGADOS DO BRASIL, SECCIONAL DA PARAIBA, ja qualificada nos autos, por seus Advogados e bastante Procuradores, e ${acordo.nome_executado}, qualificado nos autos, firmam o presente termo, conforme as clausulas abaixo expostas:`,
  clausulas.primeira, clausulas.segunda, clausulas.terceira,
  'Termos em que, Pede Deferimento.',
  `Joao Pessoa, ${formatarDataBr('2026-11-06')}.`,
  'THIAGO CORASSARI DE LIMA - OAB-PB 32.436-B',
  'FELIPE CORNELIO VIEIRA DA CUNHA FILHO - OAB-PB 35.012'
];
const blocos = estruturarTermo(modelo, acordo);
writeFileSync(saida, montarZip(montarPartesDocx({ blocos, titulo: 'Prévia 1.0.11' })));
console.log(`ok ${saida} (${blocos.length} blocos)`);
