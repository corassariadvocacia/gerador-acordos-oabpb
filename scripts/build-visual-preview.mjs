// Gera dist/preview.html: o mesmo Index.html do app, com um substituto de
// google.script.run e dados ficticios, para capturar o visual fora do Google.
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const html = await readFile(resolve(root, 'dist', 'Index.html'), 'utf8');

const acordos = [
  ['VIZUI LOZUB KOTVAWC NAWBOLI MO BAEJI', 'rascunho', '0953850-66.2021.4.05.8201', 5129.02],
  ['RABO OTUNIKUA ITDOB MO ATUDOUZI', 'minuta_gerada', '0941164-02.2025.4.05.8201', 5990.67],
  ['OTIWO LZUBCUWI MI BUTDOUZI', 'minuta_gerada', '0971442-83.2025.4.05.8201', 3313.15],
  ['SIVUTI ZAMZUPEOB VILUOT', 'enviada_assinatura', '0937798-52.2025.4.05.8201', 10280.37],
  ['TELUI QOTOWI DIWMOZTOU MAB BIWCAB', 'assinada_recebida', '0958330-13.2026.4.05.8201', 4658.05],
  ['PUEBOXXO XOCZELLU', 'enviado_financeiro', '0917519-11.2026.4.05.8201', 3737.72],
  ['ITULO RABONI VIZYEOB', 'aguardando_pagamento', '0965610-35.2026.4.05.8201', 7000.0],
  ['IWCAWUA WIDIZZA ZUKOUZA', 'apto_peticionar', '0956287-06.2026.4.05.8201', 9138.91],
  ['UDIWUTMA NZIWLUBLA XOBBAI', 'protocolado', '0914632-54.2026.4.05.8201', 7554.95],
  ['ZINIOT GIDUOZ LOJIZ MI WAKZOPI', 'concluido', '0979101-12.2026.4.05.8201', 4172.08]
].map(([nome, status, processos, valor], indice) => ({
  id_acordo: `ACO-0000${indice + 1}`,
  nome_executado: nome,
  status,
  processos,
  valor_principal: valor
}));

const substituto = `<script>
window.google = { script: { run: {
  _sucesso: null,
  _falha: null,
  withSuccessHandler(cb) { this._sucesso = cb; return this; },
  withFailureHandler(cb) { this._falha = cb; return this; },
  getBootstrapData() {
    const eu = this;
    setTimeout(() => eu._sucesso({
      usuario: { nome: 'corassariadvogados@gmail.com', papel: 'administrador' },
      versao: '1.0.0',
      parametros: { percentualHonorarios: '10', percentualCustas: '0.5', parcelasPadrao: '6' },
      acordos: ${JSON.stringify(acordos)}
    }), 0);
  },
  salvarAcordo() {
    const eu = this;
    setTimeout(() => eu._sucesso({
      id_acordo: 'ACO-00011',
      calculado: {
        validacao: { erros: [], alertas: ['digito verificador divergente: conferir'] },
        plano: {
          totalGeral: 6619.69,
          condicoes: [
            { condicao: { tipo: 'principal', meio: 'boleto' }, parcelas: [
              { tipoParcela: 'parcela', numero: 1, valor: 998.44, vencimento: '2026-09-16' },
              { tipoParcela: 'parcela', numero: 2, valor: 998.44, vencimento: '2026-10-16' }
            ] },
            { condicao: { tipo: 'honorarios', meio: 'boleto' }, parcelas: [
              { tipoParcela: 'parcela', numero: 1, valor: 599.07, vencimento: '2026-09-16' }
            ] }
          ]
        }
      }
    }), 0);
  },
  getAcordo() {
    const eu = this;
    setTimeout(() => eu._sucesso({
      acordo: { id_acordo: 'ACO-00004', nome_executado: 'SIVUTI ZAMZUPEOB VILUOT', status: 'assinada_recebida' },
      processos: [{ id_processo: 'PRO-00001', cnj: '0937798-52.2025.4.05.8201', protocolado: 'nao' }],
      condicoes: [
        { tipo: 'principal', meio: 'boleto', valor: 5075.77 },
        { tipo: 'taxas', meio: 'boleto', valor: 1079.81 }
      ],
      parcelas: [{ valor: 845.96 }, { valor: 845.96 }],
      checklist: [
        { id: 'rascunho', titulo: 'Rascunho', descricao: 'Dados em preenchimento.', concluida: true, atual: false },
        { id: 'minuta_gerada', titulo: 'Minuta gerada', descricao: 'Documento gerado no Drive.', concluida: true, atual: false },
        { id: 'enviada_assinatura', titulo: 'Enviada para assinatura', descricao: 'Acordo enviado ao advogado.', concluida: true, atual: false },
        { id: 'assinada_recebida', titulo: 'Acordo assinado', acao: 'enviarFinanceiro', descricao: 'Minuta superada: assinatura recebida.', concluida: false, atual: true },
        { id: 'enviado_financeiro', titulo: 'Enviado ao financeiro', descricao: 'Cobranca solicitada a tesouraria.', concluida: false, atual: false },
        { id: 'aguardando_pagamento', titulo: 'Aguardando pagamento', descricao: 'Aguardando confirmacao.', concluida: false, atual: false },
        { id: 'apto_peticionar', titulo: 'Apto a peticionar', descricao: 'Requisitos atendidos.', concluida: false, atual: false },
        { id: 'protocolado', titulo: 'Protocolado', descricao: 'Peticao protocolada.', concluida: false, atual: false },
        { id: 'concluido', titulo: 'Concluido', descricao: 'Todos os CNJs protocolados.', concluida: false, atual: false }
      ],
      historico: []
    }), 0);
  },
  marcarProtocolo() {
    const eu = this;
    setTimeout(() => eu._sucesso({ pendentes: 0 }), 0);
  }
} } };
</script>`;

// O build ja substituiu o marcador de scripts, entao o mock entra antes do
// primeiro <script> do arquivo final.
const preview = html.replace('<script>', `${substituto}\n    <script>`);
if (preview === html) throw new Error('PREVIEW_SEM_PONTO_DE_INJECAO');
await writeFile(resolve(root, 'dist', 'preview.html'), preview, 'utf8');
console.log('preview pronto: dist/preview.html');
