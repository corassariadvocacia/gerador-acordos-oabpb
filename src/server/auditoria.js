import { atualizar, inserir, lerTodos, proximoId } from './Datastore.js';

export function registrarEvento({ conta, acao, entidade, idEntidade, antes, depois, justificativa }) {
  const registro = {
    id_evento: proximoId('EventosAuditoria'),
    data_hora: new Date(),
    conta,
    acao,
    entidade,
    id_entidade: idEntidade,
    estado_anterior: antes ? JSON.stringify(antes) : '',
    estado_posterior: depois ? JSON.stringify(depois) : '',
    justificativa: justificativa || ''
  };
  inserir('EventosAuditoria', registro);
  return registro;
}

export function historicoDoAcordo(idAcordo) {
  return lerTodos('EventosAuditoria')
    .filter((evento) => String(evento.id_entidade) === String(idAcordo))
    .sort((a, b) => new Date(a.data_hora) - new Date(b.data_hora));
}

export function marcarParcelaComoConfirmada(idParcela, { conta, comprovanteRef }) {
  return atualizar('Parcelas', 'id_parcela', idParcela, {
    situacao: 'confirmada',
    data_confirmacao: new Date(),
    comprovante_ref: comprovanteRef || '',
    operador: conta
  });
}
