// Conferencia unica do .docx gerado pelo projeto.
//
// Fonte unica desde 18/09/2026. Antes havia dois arquivos para a mesma
// finalidade: este `.mjs` montava as partes OOXML e chamava um `.py`, que
// compactava e conferia com python-docx. Agora o proprio script faz o ciclo
// inteiro, sem dependencia npm nova:
//
//   1. monta as partes com `montarPartesDocx` (src/lib/docx.js);
//   2. escreve o ZIP do pacote OOXML (escritor minimo sobre node:zlib) e le o
//      pacote de volta, conferindo CRC e conteudo de cada parte;
//   3. se o python-docx estiver instalado, abre o arquivo com ele para provar
//      que um leitor de Word aceita o pacote.
//
// Uso:
//   node scripts/verificar-docx.mjs               # conferencia completa
//   node scripts/verificar-docx.mjs --sem-python  # so o que o Node prova
//   node scripts/verificar-docx.mjs --autoteste   # inclui o controle negativo
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { montarPartesDocx } from '../src/lib/docx.js';
import { estruturarTermo } from '../src/lib/modeloTermo.js';

const PARAGRAFOS = [
  'AO JUIZO FEDERAL DA 10a VARA DA SUBSEÇÃO JUDICIÁRIA DE CG',
  '0937798-52.2025.4.05.8201',
  'TERMO DE CONFISSÃO DE DÍVIDA E ACORDO DE PAGAMENTO',
  'CLAUSULA PRIMEIRA: dívida de R$ 5.075,77 (cinco mil e setenta e cinco reais).',
  'CLAUSULA SEGUNDA: 6 parcelas de R$ 845,96 & taxas no mesmo boleto.',
  '',
  'João Pessoa, 01/04/2026.'
];

// No XML o & vira &amp;; no texto lido pelo Word volta a ser &.
const ESPERADOS_NO_PACOTE = [
  'SUBSEÇÃO JUDICIÁRIA DE CG',
  'TERMO DE CONFISSÃO DE DÍVIDA',
  'R$ 5.075,77',
  'R$ 845,96 &amp; taxas',
  'João Pessoa, 01/04/2026.'
];
const ESPERADOS_NO_WORD = ESPERADOS_NO_PACOTE.map((trecho) => trecho.replace('&amp;', '&'));

// ------------------------------------------------------------------ ZIP minimo

function tabelaCrc32() {
  const tabela = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    tabela[n] = c >>> 0;
  }
  return tabela;
}

const TABELA_CRC32 = tabelaCrc32();

function crc32(buffer) {
  let c = 0xffffffff;
  for (const byte of buffer) c = TABELA_CRC32[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// Data/hora fixa: o mesmo conteudo gera sempre o mesmo arquivo (conferencia
// reproduzivel). O ZIP exige o formato MS-DOS, que comeca em 1980.
function seloDos(quando) {
  const ano = Math.max(quando.getFullYear(), 1980);
  return {
    hora: (quando.getHours() << 11) | (quando.getMinutes() << 5) | Math.floor(quando.getSeconds() / 2),
    data: ((ano - 1980) << 9) | ((quando.getMonth() + 1) << 5) | quando.getDate()
  };
}

export function montarZip(partes, quando = new Date(Date.UTC(2026, 0, 1))) {
  const selo = seloDos(quando);
  const locais = [];
  const centrais = [];
  let deslocamento = 0;

  for (const parte of partes) {
    const nome = Buffer.from(parte.nome, 'utf8');
    const conteudo = parte.conteudoBase64 ? Buffer.from(parte.conteudoBase64, 'base64') : Buffer.from(parte.conteudo, 'utf8');
    const comprimido = deflateRawSync(conteudo);
    const crc = crc32(conteudo);

    const cabecalho = Buffer.alloc(30);
    cabecalho.writeUInt32LE(0x04034b50, 0);
    cabecalho.writeUInt16LE(20, 4);
    cabecalho.writeUInt16LE(0x0800, 6); // nome em UTF-8
    cabecalho.writeUInt16LE(8, 8); // deflate
    cabecalho.writeUInt16LE(selo.hora, 10);
    cabecalho.writeUInt16LE(selo.data, 12);
    cabecalho.writeUInt32LE(crc, 14);
    cabecalho.writeUInt32LE(comprimido.length, 18);
    cabecalho.writeUInt32LE(conteudo.length, 22);
    cabecalho.writeUInt16LE(nome.length, 26);
    cabecalho.writeUInt16LE(0, 28);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(selo.hora, 12);
    central.writeUInt16LE(selo.data, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(comprimido.length, 20);
    central.writeUInt32LE(conteudo.length, 24);
    central.writeUInt16LE(nome.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(deslocamento, 42);

    locais.push(cabecalho, nome, comprimido);
    centrais.push(central, nome);
    deslocamento += cabecalho.length + nome.length + comprimido.length;
  }

  const diretorio = Buffer.concat(centrais);
  const fim = Buffer.alloc(22);
  fim.writeUInt32LE(0x06054b50, 0);
  fim.writeUInt16LE(0, 4);
  fim.writeUInt16LE(0, 6);
  fim.writeUInt16LE(partes.length, 8);
  fim.writeUInt16LE(partes.length, 10);
  fim.writeUInt32LE(diretorio.length, 12);
  fim.writeUInt32LE(deslocamento, 16);
  fim.writeUInt16LE(0, 20);

  return Buffer.concat([...locais, diretorio, fim]);
}

// Le o pacote pelo diretorio central e confere o CRC de cada parte: e o
// equivalente do `testzip` que o script Python fazia.
export function lerZip(buffer) {
  let posicao = buffer.length - 22;
  while (posicao >= 0 && buffer.readUInt32LE(posicao) !== 0x06054b50) posicao -= 1;
  if (posicao < 0) throw new Error('ZIP_INVALIDO: assinatura final ausente');

  const total = buffer.readUInt16LE(posicao + 10);
  let ponteiro = buffer.readUInt32LE(posicao + 16);
  const partes = new Map();

  for (let i = 0; i < total; i += 1) {
    if (buffer.readUInt32LE(ponteiro) !== 0x02014b50) throw new Error('ZIP_INVALIDO: diretorio central truncado');
    const metodo = buffer.readUInt16LE(ponteiro + 10);
    const crcEsperado = buffer.readUInt32LE(ponteiro + 16);
    const tamanhoComprimido = buffer.readUInt32LE(ponteiro + 20);
    const tamanhoNome = buffer.readUInt16LE(ponteiro + 28);
    const tamanhoExtra = buffer.readUInt16LE(ponteiro + 30);
    const tamanhoComentario = buffer.readUInt16LE(ponteiro + 32);
    const deslocamento = buffer.readUInt32LE(ponteiro + 42);
    const nome = buffer.toString('utf8', ponteiro + 46, ponteiro + 46 + tamanhoNome);
    const inicioDados =
      deslocamento + 30 + buffer.readUInt16LE(deslocamento + 26) + buffer.readUInt16LE(deslocamento + 28);
    const dados = buffer.subarray(inicioDados, inicioDados + tamanhoComprimido);
    const conteudo = metodo === 0 ? Buffer.from(dados) : inflateRawSync(dados);
    if (crc32(conteudo) !== crcEsperado) throw new Error(`ZIP_INVALIDO: CRC divergente em ${nome}`);
    partes.set(nome, conteudo.toString('utf8'));
    ponteiro += 46 + tamanhoNome + tamanhoExtra + tamanhoComentario;
  }

  return partes;
}

// ------------------------------------------------------- conferencia profunda

const PROGRAMA_PYTHON = [
  'import json',
  'import sys',
  'import docx',
  'documento = docx.Document(sys.argv[1])',
  'texto = "\\n".join(paragrafo.text for paragrafo in documento.paragraphs)',
  'esperados = json.loads(sys.argv[2])',
  'faltando = [trecho for trecho in esperados if trecho not in texto]',
  'if faltando:',
  '    raise SystemExit("FALHA: trechos ausentes no .docx: %s" % faltando)',
  'secao = documento.sections[0]',
  'assert b"headerReference" in documento._element.xml.encode()',
  'assert b"footerReference" in documento._element.xml.encode()',
  'assert len(secao.header.part.rels) == 1 and len(secao.footer.part.rels) == 0',
  'rodape = "\\n".join(p.text for p in secao.footer.paragraphs)',
  'assert "Cirilo da Silva, 4041" in rodape and "Rodrigues de Aquino" not in rodape, rodape',
  'assert all(run.font.name == "Work Sans" for p in documento.paragraphs for run in p.runs if run.text)',
  'assert abs(secao.top_margin.pt - 127.55) < 0.1',
  'print("CONFERENCIA PROFUNDA: ok - %d paragrafos, pagina %.1f x %.1f cm" % (',
  '    len(documento.paragraphs), secao.page_width.cm, secao.page_height.cm))'
].join('\n');

function conferirComWord(caminho) {
  return execFileSync('python', ['-', caminho, JSON.stringify(ESPERADOS_NO_WORD)], {
    input: PROGRAMA_PYTHON,
    encoding: 'utf8'
  }).trim();
}

// --------------------------------------------------------------------- script

const semPython = process.argv.includes('--sem-python');
const destino = mkdtempSync(join(tmpdir(), 'docx-check-'));
const arquivo = join(destino, 'acordo-verificacao.docx');

try {
  const termo = process.argv.includes('--termo');
  const partes = montarPartesDocx({ titulo: 'Acordo ACO-00026',
    ...(termo ? { blocos: estruturarTermo(PARAGRAFOS, { vara: '10', subsecao: 'CG', data_envio: '2026-04-01', nome_executado: 'Advogado de Teste', oab: '12345-B' }) } : { paragrafos: PARAGRAFOS }) });
  const pacote = montarZip(partes);
  writeFileSync(arquivo, pacote);

  const lidas = lerZip(readFileSync(arquivo));
  const ausentes = partes.map((parte) => parte.nome).filter((nome) => !lidas.has(nome));
  if (ausentes.length) throw new Error(`FALHA: partes ausentes no pacote: ${ausentes.join(', ')}`);
  if (lidas.size !== partes.length) throw new Error(`FALHA: pacote com ${lidas.size} partes, esperado ${partes.length}`);

  const documento = lidas.get('word/document.xml');
  const faltando = (termo ? ['TERMO DE CONFISSÃO DE DÍVIDA', 'R$ 5.075,77', 'Advogado EXECUTADO', 'ADVOGADO DE TESTE', '1 de abril de 2026'] : ESPERADOS_NO_PACOTE)
    .filter((trecho) => !documento.includes(trecho));
  if (faltando.length) throw new Error(`FALHA: trechos ausentes no XML: ${faltando.join(' | ')}`);

  console.log(`DOCX VALIDO: ${pacote.length} bytes`);
  console.log(`partes no pacote: ${lidas.size}`);
  console.log(`paragrafos no XML: ${(documento.match(/<w:p[ />]/g) || []).length}`);
  console.log('acentuacao preservada: sim');
  const posicaoSaida = process.argv.indexOf('--saida');
  if (posicaoSaida > -1) {
    writeFileSync(process.argv[posicaoSaida + 1], pacote);
    console.log('Amostra salva: ' + process.argv[posicaoSaida + 1]);
  }

  if (semPython) {
    console.log('CONFERENCIA PROFUNDA: ignorada (--sem-python)');
  } else {
    try {
      console.log(termo ? execFileSync('python', ['-', arquivo, JSON.stringify(['TERMO DE CONFISSÃO DE DÍVIDA', 'R$ 5.075,77', 'Advogado EXECUTADO'])],
        { input: PROGRAMA_PYTHON, encoding: 'utf8' }).trim() : conferirComWord(arquivo));
    } catch (erro) {
      const detalhe = `${erro.stderr || ''}${erro.message || ''}`;
      if (erro.code === 'ENOENT' || /ModuleNotFoundError|No module named 'docx'/.test(detalhe)) {
        console.log('CONFERENCIA PROFUNDA: ignorada (python-docx ausente)');
      } else {
        throw erro;
      }
    }
  }

  // Controle negativo: um pacote corrompido NAO pode passar. Sem isto, uma
  // conferencia que sempre aprova pareceria igual a uma conferencia que mede.
  if (process.argv.includes('--autoteste')) {
    // Posicoes dentro do fluxo compactado do primeiro item (o cabecalho local
    // tem 30 bytes e o nome de "[Content_Types].xml" tem 19): corromper aqui e
    // corromper dado, nao metadado.
    const posicoes = [50, 80, 120, Math.floor(pacote.length / 2)].filter(
      (posicao) => posicao > 0 && posicao < pacote.length
    );
    let recusados = 0;
    for (const posicao of posicoes) {
      const corrompido = Buffer.from(pacote);
      corrompido[posicao] ^= 0xff;
      try {
        lerZip(corrompido);
      } catch {
        recusados += 1;
      }
    }
    if (!recusados) throw new Error('FALHA: pacote corrompido foi aceito pela conferencia');
    console.log(`CONTROLE NEGATIVO: ${recusados} de ${posicoes.length} copias corrompidas recusadas`);
  }
} finally {
  rmSync(destino, { recursive: true, force: true });
}
