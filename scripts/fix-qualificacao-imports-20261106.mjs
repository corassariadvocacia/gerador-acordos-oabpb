// Imports de segmentosDoBloco/qualificacaoExecutado e checagem antecipada da qualificação.
import fs from 'node:fs';
import path from 'node:path';
const raiz = process.argv[2];
let falhas = 0;
function trocar(rel, de, para) {
  const arq = path.join(raiz, rel);
  const s = fs.readFileSync(arq, 'utf8');
  const n = s.split(de).length - 1;
  if (n !== 1) { console.error(`FALHA ${rel}: achado ${n}x -> ${de.slice(0, 80)}`); falhas++; return; }
  fs.writeFileSync(arq, s.replace(de, () => para), 'utf8');
  console.log(`ok ${rel}`);
}
trocar('src/server/modeloDocumento.js',
  "import { estruturarTermo, formatoBloco, PAGINA_OABPB } from '../lib/modeloTermo.js';",
  "import { estruturarTermo, formatoBloco, PAGINA_OABPB, segmentosDoBloco } from '../lib/modeloTermo.js';");
trocar('src/lib/docx.js',
  "import { formatoBloco } from './modeloTermo.js';",
  "import { formatoBloco, segmentosDoBloco } from './modeloTermo.js';");
trocar('src/server/documentoService.js',
  "import { formatarTermoDocumento } from './modeloDocumento.js';",
  "import { formatarTermoDocumento } from './modeloDocumento.js';\nimport { qualificacaoExecutado } from '../lib/modeloTermo.js';");
// Falha cedo, ANTES de copiar o modelo no Drive: sem qualificação completa não há minuta (sem lacuna).
trocar('src/server/documentoService.js',
  "  const copia = DriveApp.getFileById(parametro('template_acordo_id')).makeCopy(",
  "  qualificacaoExecutado(acordo); // QUALIFICACAO_INCOMPLETA antes de tocar no Drive (06/11/2026)\n" +
  "  const copia = DriveApp.getFileById(parametro('template_acordo_id')).makeCopy(");
if (falhas) process.exit(1);
