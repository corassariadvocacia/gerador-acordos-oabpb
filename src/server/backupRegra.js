const PADRAO = /^Backup Acordos (\d{4}-\d{2}-\d{2})$/;

export function nomeDoBackup(dataIso) {
  return `Backup Acordos ${dataIso}`;
}

export function deveRemover(nome, agora, retencaoDias) {
  const encontrado = PADRAO.exec(String(nome));
  if (!encontrado) return false;
  const data = new Date(`${encontrado[1]}T00:00:00Z`);
  const limite = new Date(agora.getTime() - retencaoDias * 86400000);
  return data < limite;
}
