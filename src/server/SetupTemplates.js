export function criarTemplateAcordo() {
  const documento = DocumentApp.create('MODELO - Acordo (OAB/PB)');
  const corpo = documento.getBody();
  corpo.clear();
  corpo.appendParagraph('AO JUIZO FEDERAL DA 10a VARA DA SUBSEÇÃO JUDICIARIA DE CG');
  corpo.appendParagraph('{{PROCESSOS}}');
  corpo.appendParagraph('TERMO DE CONFISSAO DE DIVIDA E ACORDO DE PAGAMENTO');
  corpo.appendParagraph(
    'A ORDEM DOS ADVOGADOS DO BRASIL, SECCIONAL DA PARAIBA, ja qualificada nos autos, ' +
      'por seus Advogados e bastante Procuradores, e {{NOME_EXECUTADO}}, qualificado nos ' +
      'autos, firmam o presente termo, conforme as clausulas abaixo expostas:'
  );
  corpo.appendParagraph('{{CLAUSULA_PRIMEIRA}}');
  corpo.appendParagraph('{{CLAUSULA_SEGUNDA}}');
  corpo.appendParagraph('{{CLAUSULA_TERCEIRA}}');
  corpo.appendParagraph('Termos em que, Pede Deferimento.');
  corpo.appendParagraph('Joao Pessoa, {{DATA_ASSINATURA}}.');
  corpo.appendParagraph('THIAGO CORASSARI DE LIMA - OAB-PB 32.436-B');
  corpo.appendParagraph('FELIPE CORNELIO VIEIRA DA CUNHA FILHO - OAB-PB 35.012');
  documento.saveAndClose();
  return documento.getId();
}
