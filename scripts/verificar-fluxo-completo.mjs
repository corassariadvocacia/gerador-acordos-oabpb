// Confere o percurso inteiro do fluxo, inclusive os caminhos negativos: o que
// precisa ser recusado tem de ser recusado, senao a regra nao existe.
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const evidencias = resolve(process.argv[2] || 'docs/qa/evidencia-t18');

function falhar(mensagem) {
  console.error(`FLUXO COMPLETO FALHOU: ${mensagem}`);
  process.exit(1);
}

let relatorio;
try {
  relatorio = JSON.parse(readFileSync(join(evidencias, 'EVIDENCIA-FLUXO-COMPLETO.json'), 'utf8'));
} catch (erro) {
  falhar(`nao consegui ler EVIDENCIA-FLUXO-COMPLETO.json: ${erro.message}`);
}

const passo = (nome) => (relatorio.passos || []).find((p) => p.passo === nome);
const exigir = (nome) => {
  const encontrado = passo(nome);
  if (!encontrado) falhar(`passo ausente na evidencia: ${nome}`);
  return encontrado;
};
const exigirErro = (nome, esperado) => {
  const { erro } = exigir(nome);
  if (!erro) falhar(`${nome}: era para recusar e nao recusou`);
  if (!String(erro).includes(esperado)) falhar(`${nome}: recusou com "${erro}", esperado ${esperado}`);
};
const exigirStatus = (nome, esperado, campo = 'status') => {
  const valor = exigir(nome)[campo];
  if (String(valor) !== esperado) falhar(`${nome}: ${campo} = ${valor}, esperado ${esperado}`);
};

exigirStatus('criar', 'rascunho');
const criado = exigir('criar');
if (Object.keys(criado.arquivos || {}).length !== 0) falhar('criar: ja veio arquivo gerado');

exigirStatus('gerar_documento', 'minuta_gerada');
const gerado = exigir('gerar_documento').arquivos || {};
if (gerado.doc_editavel !== 1 || gerado.docx !== 1 || gerado.pdf_minuta !== 1) {
  falhar(`gerar_documento: arquivos ${JSON.stringify(gerado)}, esperado 1/1/1`);
}

exigirStatus('enviar_financeiro', 'enviado_financeiro');
exigirStatus('cobranca_emitida', 'aguardando_pagamento');

exigirErro('pagamento_sem_parcela', 'PARCELA_OBRIGATORIA');
exigirErro('pagamento_sem_comprovante', 'COMPROVANTE_OBRIGATORIO');
exigirErro('antecipado_como_operador', 'PERMISSAO_NEGADA');

const pagamentos = exigir('pagamentos');
exigirStatus('pagamentos', 'apto_peticionar');
if ((pagamentos.pendencias || []).length) {
  falhar(`pagamentos: sobrou pendencia ${pagamentos.pendencias.join(', ')}`);
}

exigirStatus('protocolo', 'concluido');

exigirErro('futuro_sem_autorizacao', 'PERMISSAO_NEGADA');
exigirErro('futuro_sem_justificativa', 'JUSTIFICATIVA_OBRIGATORIA');
exigirStatus('futuro_autorizado', 'apto_peticionar');
const autorizacoes = exigir('futuro_autorizado').autorizacoes || [];
if (!autorizacoes.some((a) => a.tipo === 'protocolo_antecipado')) {
  falhar(`futuro_autorizado: nenhuma autorizacao de protocolo antecipado registrada`);
}

exigirErro('arquivar_sem_justificativa', 'JUSTIFICATIVA_OBRIGATORIA');
exigirStatus('arquivado', 'sim', 'arquivado');
exigirStatus('reaberto', 'nao', 'arquivado');
exigirStatus('status_paralelo', 'suspenso', 'status_paralelo');
exigirErro('status_paralelo_invalido', 'STATUS_PARALELO_INVALIDO');

console.log(
  `FLUXO COMPLETO OK: ${(relatorio.passos || []).length} passos, com pagamento, ` +
    'protocolo antecipado autorizado e recusas conferidas'
);
