// Contrato do que o servidor manda para o quadro.
//
// Existe porque a interface recebia as linhas cruas da planilha — com campos de
// data (`data_envio`, `criado_em`) e colunas que a tela nem usa. Em 17/09/2026
// esse payload nao atravessou a ponte do Apps Script: a interface recebeu
// resposta sem os dados, o quadro ficou vazio e nada foi registrado.
//
// Aqui a resposta e reduzida ao que a tela precisa, e so com tipos primitivos.
// Lista fechada: acrescentar campo exige acrescentar uso na tela.
export function acordoParaQuadro(registro) {
  const linha = registro || {};
  return {
    id_acordo: String(linha.id_acordo || ''),
    nome_executado: String(linha.nome_executado || ''),
    status: String(linha.status || 'rascunho'),
    etapa_quadro: String(linha.etapa_quadro || ''),
    versao: Number(linha.versao) || 1,
    status_paralelo: String(linha.status_paralelo || ''),
    arquivado: String(linha.arquivado || 'nao'),
    valor_principal: Number(linha.valor_principal) || 0,
    processos: String(linha.processos || '')
  };
}
