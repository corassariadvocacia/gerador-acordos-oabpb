// Le o diagnostico de ?teste=bootstrap e prova que o carregamento entrega
// payload plano, com os acordos. Foi o payload com datas e colunas cruas que
// derrubou o quadro em 17/09/2026.
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const evidencias = resolve(process.argv[2] || '.');

function falhar(mensagem) {
  console.error(`BOOTSTRAP FALHOU: ${mensagem}`);
  process.exit(1);
}

function diagnostico() {
  const arquivos = readdirSync(evidencias).filter(
    (nome) => nome.startsWith('DIAGNOSTICO') && nome.endsWith('.json')
  );
  if (!arquivos.length) falhar(`nenhum diagnostico em ${evidencias}`);
  const caminhos = arquivos.map((nome) => join(evidencias, nome));
  caminhos.sort((a, b) => readFileSync(b).length - readFileSync(a).length);
  for (const caminho of caminhos) {
    const conteudo = JSON.parse(readFileSync(caminho, 'utf8'));
    if (conteudo.modo === 'bootstrap') return conteudo;
  }
  return falhar('nenhum diagnostico do modo bootstrap');
}

const relatorio = diagnostico();
const resultado = relatorio.resultado || {};

if (relatorio.modo === 'bootstrap' && resultado.modo_falhou) {
  falhar(`o carregamento falhou: ${resultado.erro}`);
}
if (!resultado.usuario || !resultado.usuario.email) falhar('o carregamento nao trouxe o usuario');
if (!Array.isArray(resultado.acordos)) falhar('o carregamento nao trouxe a lista de acordos');

const total = Number(resultado.total_acordos);
if (!Number.isFinite(total) || total !== resultado.acordos.length) {
  falhar(`total_acordos (${resultado.total_acordos}) nao confere com a lista (${resultado.acordos.length})`);
}

// O contrato do quadro: so estes campos, so tipos primitivos. Campo de data e
// coluna crua da planilha nao podem voltar para ca.
const CAMPOS = [
  'arquivado',
  'id_acordo',
  'nome_executado',
  'processos',
  'status',
  'status_paralelo',
  'valor_principal'
];
for (const acordo of resultado.acordos) {
  const chaves = Object.keys(acordo).sort();
  if (chaves.join(',') !== CAMPOS.join(',')) {
    falhar(`acordo ${acordo.id_acordo || '?'} traz campos fora do contrato: ${chaves.join(',')}`);
  }
  for (const [campo, valor] of Object.entries(acordo)) {
    if (!['string', 'number'].includes(typeof valor)) {
      falhar(`acordo ${acordo.id_acordo}: campo ${campo} veio como ${typeof valor}`);
    }
  }
}

console.log(
  `BOOTSTRAP OK: usuario=${resultado.usuario.email} acordos=${total} ` +
    `payload plano conferido`
);
