// Le a evidencia das rodadas de ?teste=fluxo e prova o invariante que a trava
// protege: cada salvamento simultaneo recebe o proprio identificador e deixa
// exatamente um Google Docs, um DOCX e um PDF.
//
// Uma rodada que reutilizasse identificador ja usado registraria contagem
// inflada no proprio arquivo, porque a leitura acontece depois das insercoes.
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const pasta = resolve(process.argv[2] || 'docs/qa/evidencia');
const ESPERADO = { doc_editavel: 1, docx: 1, pdf_minuta: 1 };

function falhar(mensagem) {
  console.error(`CORRIDA FALHOU: ${mensagem}`);
  process.exit(1);
}

const arquivos = readdirSync(pasta)
  .filter((nome) => nome.startsWith('EVIDENCIA-FLUXO-') && nome.endsWith('.json'))
  .sort();

if (arquivos.length < 2) {
  falhar(`precisa de pelo menos 2 rodadas para provar concorrencia, encontrei ${arquivos.length}`);
}

const rodadas = arquivos.map((nome) => ({
  nome,
  dados: JSON.parse(readFileSync(join(pasta, nome), 'utf8'))
}));

const ids = rodadas.map((rodada) => String(rodada.dados.id_acordo));
const distintos = new Set(ids);
if (distintos.size !== rodadas.length) {
  const repetidos = ids.filter((id, indice) => ids.indexOf(id) !== indice);
  falhar(`identificador repetido entre rodadas: ${[...new Set(repetidos)].join(', ')}`);
}

for (const rodada of rodadas) {
  const contagem = rodada.dados.arquivos || {};
  const chaves = Object.keys(contagem).sort().join(',');
  if (chaves !== Object.keys(ESPERADO).sort().join(',')) {
    falhar(`${rodada.nome}: tipos inesperados (${chaves})`);
  }
  for (const [tipo, quantidade] of Object.entries(ESPERADO)) {
    if (Number(contagem[tipo]) !== quantidade) {
      falhar(`${rodada.nome}: ${tipo} saiu ${contagem[tipo]} vez(es), esperado ${quantidade}`);
    }
  }
  if (rodada.dados.evidencia_erro) {
    falhar(`${rodada.nome}: nao conseguiu gravar evidencia (${rodada.dados.evidencia_erro})`);
  }
  const sonda = rodada.dados.sonda_identificador || {};
  if (sonda.avancou !== true) {
    falhar(
      `${rodada.nome}: duas alocacoes seguidas devolveram ${sonda.primeiro} e ${sonda.segundo}; ` +
        'o identificador ainda depende da leitura da planilha'
    );
  }
}

// Prova de que a concorrencia foi real, e nao teste em fila: a sonda aloca dois
// identificadores seguidos, sem nada entre eles. Se o segundo nao for o
// sucessor imediato do primeiro, outra execucao alocou no meio — ou seja, as
// execucoes se sobrepuseram de fato. O tempo de espera na trava fica apenas
// informativo, porque depois da correcao a secao critica encurtou.
const sufixo = (id) => Number(String(id).split('-')[1]);
const sobrepostas = rodadas.filter((rodada) => {
  const sonda = rodada.dados.sonda_identificador || {};
  return sufixo(sonda.segundo) > sufixo(sonda.primeiro) + 1;
});

if (!sobrepostas.length) {
  falhar(
    'nenhuma rodada teve alocacao de outra execucao entre as duas chamadas da sonda: ' +
      'as execucoes nao se sobrepuseram, e a prova de concorrencia nao foi estabelecida'
  );
}

const esperas = rodadas.map((rodada) => Number(rodada.dados.espera_trava_ms || 0));
console.log(
  `CORRIDA OK: rodadas=${rodadas.length} ids=${[...distintos].sort().join(',')} ` +
    `sobrepostas=${sobrepostas.length} espera_max_ms=${Math.max(...esperas)}`
);
