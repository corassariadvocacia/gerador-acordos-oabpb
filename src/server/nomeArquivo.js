const MESES = [
  'JANEIRO', 'FEVEREIRO', 'MARCO', 'ABRIL', 'MAIO', 'JUNHO',
  'JULHO', 'AGOSTO', 'SETEMBRO', 'OUTUBRO', 'NOVEMBRO', 'DEZEMBRO'
];

function semAcento(texto) {
  return String(texto)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
}

export function nomeDoArquivo(nomeExecutado, tipo, dataIso, extensao = 'pdf') {
  const limpo = semAcento(nomeExecutado)
    .replace(/[^A-Z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return `${limpo} - ${tipo} - ${dataIso}.${extensao}`;
}

export function pastaDoMes(dataIso) {
  const mes = Number(String(dataIso).split('-')[1]);
  return `${String(mes).padStart(2, '0')}. ${MESES[mes - 1]}`;
}
