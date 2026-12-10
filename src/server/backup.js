import { parametro, planilha } from './Datastore.js';
import { deveRemover, nomeDoBackup } from './backupRegra.js';

function pastaDeBackup() {
  const id = parametro('pasta_backup_id');
  if (!id) throw new Error('PARAMETRO_AUSENTE: pasta_backup_id');
  return DriveApp.getFolderById(id);
}

export function backupDiario(conta) {
  const base = planilha();
  const hoje = Utilities.formatDate(new Date(), 'America/Fortaleza', 'yyyy-MM-dd');
  const copia = DriveApp.getFileById(base.getId()).makeCopy(nomeDoBackup(hoje), pastaDeBackup());
  const retencao = Number(parametro('retencao_backup_dias') || 30);
  const agora = new Date();
  const arquivos = pastaDeBackup().getFiles();
  let removidos = 0;
  while (arquivos.hasNext()) {
    const arquivo = arquivos.next();
    if (deveRemover(arquivo.getName(), agora, retencao)) {
      arquivo.setTrashed(true);
      removidos += 1;
    }
  }
  return { nome: copia.getName(), url: copia.getUrl(), removidos, conta };
}

export function instalarGatilhos() {
  const existentes = ScriptApp.getProjectTriggers().map((t) => t.getHandlerFunction());
  const criados = [];
  if (!existentes.includes('backupDiario')) {
    ScriptApp.newTrigger('backupDiario').timeBased().atHour(2).everyDays(1).create();
    criados.push('backupDiario');
  }
  // 1.0.20: copia, na conta de quem instala (o titular), de tudo o que as
  // operadoras geram no acervo.
  if (!existentes.includes('backupArquivos')) {
    ScriptApp.newTrigger('backupArquivos').timeBased().everyMinutes(15).create();
    criados.push('backupArquivos');
  }
  return { criados };
}
