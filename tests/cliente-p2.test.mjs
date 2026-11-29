// Interface da rodada P2 (23/09/2026) num DOM de verdade: edicao de acordo
// com versao, gravacao recusada que nao fecha o formulario, relatorio em
// tabela e botao de administracao so para administrador.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';

const raiz = resolve(import.meta.dirname, '..');
const require = createRequire(import.meta.url);
const candidatos = [
  process.env.GERADOR_ACORDOS_DEPS,
  process.env.LOCALAPPDATA ? resolve(process.env.LOCALAPPDATA, 'gerador-acordos-deps') : ''
].filter(Boolean);
function carregarJsdom() {
  for (const candidato of candidatos) {
    try {
      return require(require.resolve('jsdom', { paths: [candidato] }));
    } catch {
      // proximo
    }
  }
  return null;
}
const jsdomModulo = carregarJsdom();

const ACORDO = {
  acordo: {
    id_acordo: 'ACO-00007',
    nome_executado: 'JOSE DE TESTE',
    cpf: '12345678909',
    oab: '12345',
    whatsapp: '',
    endereco_executado: 'Rua das Acácias, 100, João Pessoa/PB, CEP 58030-000',
    email_executado: 'jose@exemplo.com',
    vara: '10',
    subsecao: 'CG',
    valor_principal: 1000,
    valor_cda_original: 2000,
    desfecho: 'parcelamento_boletos',
    status: 'minuta_gerada',
    status_paralelo: '',
    versao: 3,
    arquivado: 'nao',
    data_envio: '2026-09-23T03:00:00.000Z'
  },
  processos: [{ id_processo: 'PRO-1', cnj: '08000010220264058201', protocolado: 'nao' }],
  exercicios: [{ ano: 2024 }, { ano: 2025 }],
  condicoes: [
    { tipo: 'principal', meio: 'boleto', parcelas: 4, primeiro_vencimento: '2026-10-10', tem_entrada: 'nao' },
    {
      tipo: 'taxas',
      meio: 'pix',
      parcelas: 1,
      primeiro_vencimento: '2026-10-05',
      percentual_aplicado: 10,
      valor: 151.77,
      valor_honorarios: 100,
      valor_custas: 51.77,
      percentual_custas: 0.5
    }
  ],
  parcelas: [
    { id_parcela: 'PAR-1', numero: 1, valor: 250, vencimento: '2026-10-10T03:00:00.000Z', situacao: 'prevista' }
  ],
  arquivos: [
    { tipo: 'pdf_minuta', url_drive: 'https://drive.google.com/file/d/a/view', situacao: 'superada' },
    { tipo: 'pdf_minuta', url_drive: 'https://drive.google.com/file/d/b/view', situacao: 'ativa' }
  ],
  checklist: [{ id: 'minuta_gerada', titulo: 'Minuta gerada', acao: 'enviarAssinatura', descricao: '', atual: true }],
  analiseProtocolo: { vencidas: [], futuras: [], pendencias: [] },
  pendenciasConclusao: { cnjsPendentes: [], pagamentos: [] }
};

async function subir({ papel = 'operador', respostas = {}, parametros = {}, acordos = null } = {}) {
  const { JSDOM } = jsdomModulo;
  const html = readFileSync(resolve(raiz, 'dist/Index.html'), 'utf8');
  const chamadas = [];
  const erros = [];
  const dom = new JSDOM(html, {
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    beforeParse(window) {
      // Duplo generico do google.script.run: cada acesso a `run` devolve um
      // encadeador novo; toda chamada fica registrada e e respondida pelo mapa.
      function encadeador() {
        const estado = { sucesso: () => {}, falha: () => {} };
        const alvo = new Proxy(
          {},
          {
            get(_t, nome) {
              if (nome === 'withSuccessHandler') return (fn) => ((estado.sucesso = fn), alvo);
              if (nome === 'withFailureHandler') return (fn) => ((estado.falha = fn), alvo);
              return (...argumentos) => {
                chamadas.push({ nome, argumentos });
                if (typeof respostas[nome] === 'function') {
                  respostas[nome]({ argumentos, ...estado });
                  return alvo;
                }
                const resposta =
                  nome === 'getBootstrapData'
                    ? {
                        usuario: { nome: 'Teste', papel },
                        parametros,
                        acordos: acordos || [{ ...ACORDO.acordo }]
                      }
                    : respostas[nome];
                if (resposta instanceof Error) estado.falha(resposta);
                else estado.sucesso(resposta || {});
                return alvo;
              };
            }
          }
        );
        return alvo;
      }
      window.google = { script: {} };
      Object.defineProperty(window.google.script, 'run', { get: encadeador });
      window.addEventListener('error', (evento) => erros.push(String(evento.error || evento.message)));
    }
  });
  dom.window.document.dispatchEvent(new dom.window.Event('DOMContentLoaded'));
  await new Promise((pronto) => setTimeout(pronto, 30));
  return { dom, documento: dom.window.document, chamadas, erros };
}

function arrastar(documento, alvo) {
  const cartao = documento.querySelector('#board .cartao');
  const dados = { setData() {}, effectAllowed: '', dropEffect: '' };
  const evento = tipo => {
    const e = new documento.defaultView.Event(tipo, { bubbles: true, cancelable: true });
    Object.defineProperty(e, 'dataTransfer', { value: dados });
    return e;
  };
  cartao.dispatchEvent(evento('dragstart'));
  documento.querySelector(`[data-etapa="${alvo}"]`).dispatchEvent(evento('drop'));
  cartao.dispatchEvent(evento('dragend'));
}

test('rascunho exibe e copia proposta com formatação literal, com alternativa manual', async () => {
  const proposta = '*Proposta*\nEntrada: R$ 100,00\n<condições>';
  const rascunho = { ...ACORDO, acordo: { ...ACORDO.acordo, status: 'rascunho' }, propostaWhatsapp: proposta };
  const { documento, dom } = await subir({ respostas: { getAcordo: rascunho } });
  documento.querySelector('.cartao').click();
  const campo = documento.querySelector('#proposta-whatsapp');
  assert.equal(campo.value, proposta);
  assert.equal(campo.readOnly, true);
  let copiado;
  Object.defineProperty(dom.window.navigator, 'clipboard', { configurable: true,
    value: { writeText: async texto => { copiado = texto; } } });
  documento.querySelector('[data-copiar-proposta]').click();
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(copiado, proposta);
  assert.match(documento.querySelector('[data-status-copia]').textContent, /copiada/);
  Object.defineProperty(dom.window.navigator, 'clipboard', { value: undefined });
  documento.querySelector('[data-copiar-proposta]').click();
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(campo.selectionEnd, proposta.length);
  assert.match(documento.querySelector('[data-status-copia]').textContent, /Ctrl\+C/);
  dom.window.close();
});

test('arraste aplica sem aprovacao, confere versao e reverte se recusado', async () => {
  const { documento, chamadas } = await subir({ respostas: { getAcordo: ACORDO, executarAcao: new Error('PERMISSAO_NEGADA') } });
  assert.equal(documento.querySelector('.cartao').draggable, true);
  arrastar(documento, 'enviada_assinatura');
  assert.equal(chamadas.filter(c => c.nome === 'executarAcao').length, 1);
  assert.equal(documento.getElementById('modal-movimento'), null);
  assert.equal(documento.getElementById('modal-cartao').hidden, true);
  const pedido = chamadas.find(c => c.nome === 'executarAcao').argumentos[0];
  assert.equal(pedido.acao, 'moverCard');
  assert.equal(pedido.parametros.destino, 'enviada_assinatura');
  assert.equal(pedido.parametros.etapaQuadroEsperada, 'minuta_gerada');
  assert.equal(pedido.parametros.statusEsperado, 'minuta_gerada');
  assert.equal(pedido.parametros.versaoEsperada, 3);
  assert.equal(documento.querySelector('.cartao').closest('.coluna').dataset.etapa, 'minuta_gerada');
  assert.match(documento.getElementById('mensagem').textContent, /PERMISSAO_NEGADA/);
});

test('arrastar para a mesma etapa nao grava, mas saltos sao enviados diretamente', async () => {
  const { documento, chamadas } = await subir({ respostas: { getAcordo: ACORDO } });
  arrastar(documento, 'minuta_gerada');
  assert.equal(chamadas.some(c => c.nome === 'executarAcao'), false);
  arrastar(documento, 'concluido');
  assert.equal(chamadas.find(c => c.nome === 'executarAcao').argumentos[0].parametros.destino, 'concluido');
});

test('arraste aceito atualiza o quadro sem abrir detalhes ou repetir a acao', async () => {
  const { documento, chamadas } = await subir({ respostas: { getAcordo: ACORDO, executarAcao: {} } });
  arrastar(documento, 'enviada_assinatura');
  assert.equal(chamadas.filter(c => c.nome === 'executarAcao').length, 1);
  assert.equal(chamadas.filter(c => c.nome === 'getAcordo').length, 0);
  assert.equal(documento.getElementById('modal-cartao').hidden, true);
});

test('posicao gravada reaparece no quadro e permite arrastar para tras', async () => {
  const dados = { ...ACORDO.acordo, etapa_quadro: 'enviado_financeiro' };
  const { documento, chamadas } = await subir({ acordos: [dados], respostas: { executarAcao: {} } });
  assert.equal(documento.querySelector('.cartao').closest('.coluna').dataset.etapa, 'enviado_financeiro');
  arrastar(documento, 'rascunho');
  const pedido = chamadas.find(c => c.nome === 'executarAcao').argumentos[0];
  assert.equal(pedido.parametros.destino, 'rascunho');
  assert.equal(pedido.parametros.etapaQuadroEsperada, 'enviado_financeiro');
  assert.equal(documento.getElementById('modal-cartao').hidden, true);
});

test('arrastes consecutivos usam a posicao confirmada sem aguardar releitura do quadro', async () => {
  const { documento, chamadas } = await subir({ respostas: { executarAcao: {} } });
  const leituras = chamadas.filter(c => c.nome === 'getBootstrapData').length;
  arrastar(documento, 'assinada_recebida');
  assert.equal(documento.querySelector('.cartao').closest('.coluna').dataset.etapa, 'assinada_recebida');
  arrastar(documento, 'rascunho');
  const pedidos = chamadas.filter(c => c.nome === 'executarAcao');
  assert.equal(pedidos.length, 2);
  assert.equal(pedidos[1].argumentos[0].parametros.etapaQuadroEsperada, 'assinada_recebida');
  assert.equal(documento.querySelector('.cartao').closest('.coluna').dataset.etapa, 'rascunho');
  assert.equal(chamadas.filter(c => c.nome === 'getBootstrapData').length, leituras);
});

test('arraste instantaneo enfileira o ultimo destino enquanto salva', async () => {
  let concluir;
  const { documento, chamadas } = await subir({ respostas: {
    executarAcao: ({ sucesso }) => { concluir = sucesso; }
  } });
  arrastar(documento, 'assinada_recebida');
  assert.equal(documento.querySelector('.cartao').closest('.coluna').dataset.etapa, 'assinada_recebida');
  assert.equal(documento.querySelector('.cartao').getAttribute('aria-busy'), 'true');
  arrastar(documento, 'rascunho');
  assert.equal(chamadas.filter(c => c.nome === 'executarAcao').length, 1);
  assert.equal(documento.querySelector('.cartao').closest('.coluna').dataset.etapa, 'rascunho');
  concluir({ ...ACORDO.acordo, etapa_quadro: 'assinada_recebida' });
  assert.equal(chamadas.filter(c => c.nome === 'executarAcao')[1].argumentos[0].parametros.etapaQuadroEsperada, 'assinada_recebida');
  concluir({ ...ACORDO.acordo, etapa_quadro: 'rascunho' });
  assert.equal(documento.querySelector('.cartao').getAttribute('aria-busy'), null);
});

test('falha da fila desfaz destino visual e descarta movimentos ainda nao enviados', async () => {
  let recusar;
  const { documento, chamadas } = await subir({ respostas: {
    executarAcao: ({ falha }) => { recusar = falha; }
  } });
  arrastar(documento, 'assinada_recebida');
  arrastar(documento, 'concluido');
  recusar(new Error('PERMISSAO_NEGADA'));
  assert.equal(documento.querySelector('.cartao').closest('.coluna').dataset.etapa, 'minuta_gerada');
  assert.equal(chamadas.filter(c => c.nome === 'executarAcao').length, 1);
  assert.equal(documento.querySelector('.cartao').getAttribute('aria-busy'), null);
});

test('fila compacta arrastes intermediarios e falha volta ao ultimo destino confirmado', async () => {
  const pendentes = [];
  const { documento, chamadas } = await subir({ respostas: {
    executarAcao: callbacks => pendentes.push(callbacks)
  } });
  arrastar(documento, 'enviada_assinatura');
  arrastar(documento, 'concluido');
  arrastar(documento, 'rascunho');
  assert.equal(chamadas.filter(c => c.nome === 'executarAcao').length, 1);
  pendentes[0].sucesso({ ...ACORDO.acordo, etapa_quadro: 'enviada_assinatura' });
  assert.equal(pendentes.length, 2);
  assert.equal(pendentes[1].argumentos[0].parametros.destino, 'rascunho');
  assert.equal(pendentes[1].argumentos[0].parametros.etapaQuadroEsperada, 'enviada_assinatura');
  pendentes[1].falha(new Error('FALHA_GRAVACAO'));
  assert.equal(documento.querySelector('.cartao').closest('.coluna').dataset.etapa, 'enviada_assinatura');
});

test('cards diferentes mudam imediatamente e gravam em sequencia', async () => {
  const pendentes = [];
  const { documento } = await subir({ acordos: [
    { ...ACORDO.acordo }, { ...ACORDO.acordo, id_acordo: 'ACO-00008' }
  ], respostas: { executarAcao: callbacks => pendentes.push(callbacks) } });
  arrastar(documento, 'assinada_recebida');
  // A ordem das colunas agora coloca o segundo card antes do primeiro.
  arrastar(documento, 'concluido');
  assert.equal(documento.querySelectorAll('.cartao[aria-busy="true"]').length, 2);
  assert.equal(pendentes.length, 1);
  pendentes[0].sucesso({ ...ACORDO.acordo, etapa_quadro: 'assinada_recebida' });
  assert.equal(pendentes.length, 2);
  assert.equal(pendentes[1].argumentos[0].idAcordo, 'ACO-00008');
  pendentes[1].sucesso({ ...ACORDO.acordo, id_acordo: 'ACO-00008', etapa_quadro: 'concluido' });
  assert.equal(documento.querySelectorAll('.cartao[aria-busy="true"]').length, 0);
});

test('conflito de posicao recarrega quadro sem exigir abertura do cartao', async () => {
  const { documento, chamadas } = await subir({ respostas: {
    executarAcao: new Error('VERSAO_DESATUALIZADA')
  } });
  arrastar(documento, 'rascunho');
  assert.match(documento.getElementById('mensagem').textContent, /Quadro atualizado/);
  assert.equal(documento.getElementById('modal-cartao').hidden, true);
  assert.equal(chamadas.filter(c => c.nome === 'getAcordo').length, 0);
});

test('Protocolar reune os dois estados e habilita somente protocolo por CNJ', async () => {
  const dados = structuredClone(ACORDO);
  dados.acordo.status = 'protocolado';
  const { documento } = await subir({ acordos: [
    { ...dados.acordo, id_acordo: '1', status: 'apto_peticionar' },
    { ...dados.acordo, id_acordo: '2', status: 'protocolado' }
  ], respostas: { getAcordo: dados } });
  assert.equal(documento.querySelectorAll('.coluna').length, 8);
  assert.equal(documento.querySelectorAll('[data-etapa="protocolar"] .cartao').length, 2);
  documento.querySelector('.cartao').click();
  assert.equal(documento.querySelector('.processo').disabled, false);
});

test('P2: botao de administracao so aparece para administrador', { skip: !jsdomModulo }, async () => {
  const operador = await subir({ papel: 'operador' });
  assert.equal(operador.documento.getElementById('abrir-admin').hidden, true);
  const admin = await subir({ papel: 'administrador' });
  assert.equal(admin.documento.getElementById('abrir-admin').hidden, false);
  assert.deepEqual([...operador.erros, ...admin.erros], []);
});

test('P2: editar preenche o formulario, leva id e versao, e gravacao recusada nao fecha o formulario', { skip: !jsdomModulo }, async () => {
  const { documento, chamadas, erros } = await subir({
    respostas: {
      getAcordo: ACORDO,
      salvarAcordo: {
        salvo: false,
        calculado: { plano: { condicoes: [], totalGeral: 0 }, validacao: { erros: ['erro de teste'], alertas: [] } }
      }
    }
  });
  documento.querySelector('#board .cartao').click();
  // Cartao: so o PDF da versao ativa aparece.
  const links = [...documento.querySelectorAll('#cartao-conteudo a')].map((a) => a.getAttribute('href'));
  assert.deepEqual(links, ['https://drive.google.com/file/d/b/view']);
  // A14: vencimento legivel, sem o carimbo ISO da planilha.
  const textoCartao = documento.getElementById('cartao-conteudo').textContent;
  assert.match(textoCartao, /10\/10\/2026/);
  assert.doesNotMatch(textoCartao, /T03:00:00/);
  documento.querySelector('[data-editar]').click();
  const form = documento.getElementById('acordo');
  assert.equal(documento.getElementById('modal').hidden, false);
  assert.equal(form.querySelector('[name=idAcordo]').value, 'ACO-00007');
  assert.equal(form.querySelector('[name=versao]').value, '3');
  assert.equal(form.querySelector('[name=nomeExecutado]').value, 'JOSE DE TESTE');
  // Qualificação completa (petição do acordo, 06/11/2026) volta preenchida na edição.
  assert.equal(form.querySelector('[name=enderecoExecutado]').value, 'Rua das Acácias, 100, João Pessoa/PB, CEP 58030-000');
  assert.equal(form.querySelector('[name=emailExecutado]').value, 'jose@exemplo.com');
  assert.equal(form.querySelector('[name=processo1]').value, '0800001-02.2026.4.05.8201');
  assert.equal(form.querySelector('.cond-principal .parcelas').value, '4');
  assert.equal(form.querySelector('.cond-taxas .meio').value, 'pix');
  assert.equal(form.querySelector('[name=dataEnvio]').value, '2026-09-23');
  const marcados = [...documento.querySelectorAll('#lista-exercicios input:checked')].map((i) => i.value);
  assert.deepEqual(marcados.sort(), ['2024', '2025']);
  // Valores gravados voltam como estavam (custas digitadas a mao: 51,77, e nao
  // os 10,00 que a CDA daria), marcados como manuais.
  assert.match(form.querySelector('[name=valorCustas]').value, /51,77/);
  assert.match(form.querySelector('[name=valorHonorarios]').value, /100,00/);

  form.dispatchEvent(new documento.defaultView.Event('submit', { cancelable: true }));
  const gravacao = chamadas.find((c) => c.nome === 'salvarAcordo');
  assert.ok(gravacao, 'salvarAcordo nao foi chamado');
  assert.equal(gravacao.argumentos[0].idAcordo, 'ACO-00007');
  assert.equal(gravacao.argumentos[0].versao, 3);
  assert.equal(gravacao.argumentos[0].valorCdaOriginal, 2000);
  assert.equal(gravacao.argumentos[0].valorCustasInformado, 51.77);
  assert.equal(documento.getElementById('modal').hidden, false, 'gravacao recusada fechou o formulario');
  assert.match(documento.getElementById('erro-form').textContent, /erro de teste/);
  assert.deepEqual(erros, []);
});

test('P2: novo acordo depois de uma edicao volta limpo, sem id nem versao', { skip: !jsdomModulo }, async () => {
  const { documento } = await subir({ respostas: { getAcordo: ACORDO } });
  documento.querySelector('#board .cartao').click();
  documento.querySelector('[data-editar]').click();
  documento.getElementById('novo-acordo').click();
  const form = documento.getElementById('acordo');
  assert.equal(form.querySelector('[name=idAcordo]').value, '');
  assert.equal(form.querySelector('[name=versao]').value, '');
  assert.equal(form.querySelector('[name=nomeExecutado]').value, '');
  assert.equal(documento.querySelectorAll('#lista-exercicios input:checked').length, 0);
});

test('P2: relatorio vira tabela e a exportacao mostra o link', { skip: !jsdomModulo }, async () => {
  const { documento, chamadas } = await subir({
    respostas: {
      relatorio: { colunas: ['etapa', 'quantidade'], linhas: [{ etapa: 'Rascunho', quantidade: 2 }] },
      exportarRelatorio: { nome: 'Relatorio.pdf', url: 'https://drive.google.com/file/d/r/view' }
    }
  });
  documento.getElementById('abrir-relatorios').click();
  const celulas = [...documento.querySelectorAll('#relatorio-conteudo td')].map((td) => td.textContent);
  assert.deepEqual(celulas, ['Rascunho', '2']);
  documento.querySelector('[data-exportar="pdf"]').click();
  const exportacao = chamadas.find((c) => c.nome === 'exportarRelatorio');
  assert.deepEqual(exportacao.argumentos, ['etapas', 'pdf']);
  assert.equal(documento.querySelector('#relatorio-exportado a').getAttribute('href'), 'https://drive.google.com/file/d/r/view');
});

test('P2/R1: o formulario nasce com os parametros do sistema, e nao com o valor fixo do HTML', { skip: !jsdomModulo }, async () => {
  const { documento } = await subir({
    parametros: { percentualHonorarios: '12', percentualCustas: '0.75', parcelasPadrao: '8' }
  });
  documento.getElementById('novo-acordo').click();
  const form = documento.getElementById('acordo');
  assert.equal(form.querySelector('[name=percentualHonorarios]').value, '12');
  assert.equal(form.querySelector('[name=percentualCustas]').value, '0,75');
  assert.equal(form.querySelector('.cond-principal .parcelas').value, '8');
});
