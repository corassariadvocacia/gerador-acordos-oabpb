// Qualificação completa do advogado executado e minuta tratada como PETIÇÃO (06/11/2026).
// Uso: node fix-qualificacao-acordo-20261106.mjs <raiz-do-projeto>
import fs from 'node:fs';
import path from 'node:path';

const raiz = process.argv[2];
let falhas = 0;
const pendentes = [];
function editar(rel, trocas) {
  const arq = path.join(raiz, rel);
  const original = fs.readFileSync(arq, 'utf8');
  const crlf = original.includes('\r\n');
  let s = original.replace(/\r\n/g, '\n');
  for (const [de, para] of trocas) {
    const n = s.split(de).length - 1;
    if (n !== 1) { console.error(`FALHA ${rel}: esperado 1x, achado ${n}x -> ${de.slice(0, 90)}`); falhas++; continue; }
    s = s.replace(de, () => para);
  }
  pendentes.push([arq, crlf ? s.replace(/\n/g, '\r\n') : s, rel]);
}

// ------------------------------------------------------------------ folhas.js (colunas no FIM)
editar('src/server/folhas.js', [
  [`    'prazo_status_paralelo', 'etapa_quadro'
  ],`,
  `    'prazo_status_paralelo', 'etapa_quadro',
    // Acrescentadas em 06/11/2026: qualificação completa do executado na petição do acordo.
    'endereco_executado', 'email_executado'
  ],`],
]);

// ------------------------------------------------------------------ acordoService.js
editar('src/server/acordoService.js', [
  [`    whatsapp: dados.whatsapp || '',
    vara: dados.vara || '10',`,
  `    whatsapp: dados.whatsapp || '',
    endereco_executado: String(dados.enderecoExecutado || '').trim(),
    email_executado: String(dados.emailExecutado || '').trim(),
    vara: dados.vara || '10',`],
]);

// ------------------------------------------------------------------ Index.html
editar('src/client/Index.html', [
  [`              <label class="campo campo-largo">WhatsApp
                <input name="whatsapp" inputmode="tel" placeholder="+55 (83) 99999-9999">
              </label>`,
  `              <label class="campo campo-largo">WhatsApp
                <input name="whatsapp" inputmode="tel" placeholder="+55 (83) 99999-9999">
              </label>
              <label class="campo campo-largo">Endereço completo
                <input name="enderecoExecutado" required autocomplete="off"
                  placeholder="Rua, nº, complemento, bairro, cidade/UF, CEP">
              </label>
              <label class="campo campo-largo">E-mail <small>opcional</small>
                <input name="emailExecutado" type="email" autocomplete="off" placeholder="nome@exemplo.com">
              </label>`],
]);

// ------------------------------------------------------------------ app.js
editar('src/client/app.js', [
  [`  definir('whatsapp', acordo.whatsapp);`,
  `  definir('whatsapp', acordo.whatsapp);
  definir('enderecoExecutado', acordo.endereco_executado);
  definir('emailExecutado', acordo.email_executado);`],
  [`  if (whats.classList.contains('invalido')) problemas.push('WhatsApp inválido: use +55 (XX) XXXXX-XXXX.');`,
  `  if (whats.classList.contains('invalido')) problemas.push('WhatsApp inválido: use +55 (XX) XXXXX-XXXX.');
  // Qualificação completa do executado na petição do acordo (06/11/2026).
  const cpfExecutado = document.querySelector('[name=cpf]');
  if (!String(cpfExecutado.value || '').replace(/\\D/g, '')) problemas.push('Informe o CPF do executado (qualificação na petição).');
  const enderecoExecutado = document.querySelector('[name=enderecoExecutado]');
  if (!String(enderecoExecutado.value || '').trim()) problemas.push('Informe o endereço completo do executado (qualificação na petição).');`],
]);

// ------------------------------------------------------------------ modeloTermo.js
editar('src/lib/modeloTermo.js', [
  [`// Preserva o texto juridico do template configurado; normaliza apenas os
// elementos fixos de apresentacao e o bloco institucional de assinaturas.
export function estruturarTermo(paragrafos, acordo) {`,
  `// PETIÇÃO DO ACORDO (06/11/2026). O documento é uma petição conjunta protocolada na execução, não
// um termo avulso: o preâmbulo traz a qualificação COMPLETA do advogado executado (antes só o nome
// e "qualificado nos autos") e nomeia o ato em negrito 14 pt; não há título centralizado solto.
// Referências à OAB em negrito e caixa alta; nome do executado em negrito.
export const ATO_ACORDO = 'TERMO DE CONFISSÃO DE DÍVIDA E ACORDO DE PAGAMENTO';
const OAB_EXTENSO = 'ORDEM DOS ADVOGADOS DO BRASIL – SECCIONAL DA PARAÍBA';

function formatarCpf(valor) {
  const d = String(valor || '').replace(/\\D/g, '');
  return d.length === 11 ? \`\${d.slice(0, 3)}.\${d.slice(3, 6)}.\${d.slice(6, 9)}-\${d.slice(9)}\` : String(valor || '').trim();
}

// Lança se faltar dado indispensável: peça de protocolo não sai com lacuna.
export function qualificacaoExecutado(acordo) {
  const nome = String(acordo.nome_executado || '').trim().toUpperCase();
  const oab = String(acordo.oab || '').trim();
  const cpf = formatarCpf(acordo.cpf);
  const endereco = String(acordo.endereco_executado || '').trim().replace(/[.;,\\s]+$/, '');
  const email = String(acordo.email_executado || '').trim();
  const faltando = [!nome && 'nome', !oab && 'inscrição na OAB', !cpf && 'CPF', !endereco && 'endereço']
    .filter(Boolean);
  if (faltando.length) {
    throw new Error(\`QUALIFICACAO_INCOMPLETA: informe \${faltando.join(', ')} do executado no cadastro do acordo antes de gerar a minuta\`);
  }
  return {
    nome,
    texto: \`\${nome}, brasileiro(a), advogado(a) inscrito(a) na OAB/PB sob o nº \${oab}, inscrito(a) no CPF \` +
      \`sob o nº \${cpf}, com endereço na \${endereco}\${email ? \`, endereço eletrônico \${email}\` : ''}\`,
  };
}

export function preambuloPeticao(acordo) {
  const executado = qualificacaoExecutado(acordo);
  const texto =
    \`A \${OAB_EXTENSO}, exequente, já qualificada nos autos, por seus advogados e bastantes procuradores ao \` +
    \`final assinados, e \${executado.texto}, executado(a), atuando em causa própria, vêm, respeitosamente, à \` +
    \`presença de Vossa Excelência, nos autos da execução em epígrafe, apresentar o presente \${ATO_ACORDO}, \` +
    \`nos termos das cláusulas a seguir expostas:\`;
  return {
    tipo: 'corpo', texto,
    destaques: [
      { trecho: OAB_EXTENSO },
      { trecho: executado.nome },
      { trecho: 'OAB/PB' },
      { trecho: ATO_ACORDO, tamanho: 14 },
    ],
  };
}

// Divide o texto do bloco em trechos com negrito/tamanho próprios — usado pelo Google Docs e pelo
// Word, para os dois saírem iguais. \`destaque\` (prefixo, ex.: "CLÁUSULA PRIMEIRA:") continua valendo.
export function segmentosDoBloco(bloco) {
  const f = formatoBloco(bloco);
  const texto = String(bloco.texto || '');
  const marcas = Array.from(texto, () => ({ negrito: f.negrito, tamanho: f.tamanho }));
  if (bloco.destaque && texto.startsWith(bloco.destaque)) {
    for (let i = 0; i < bloco.destaque.length; i++) marcas[i].negrito = true;
  }
  for (const { trecho, tamanho } of bloco.destaques || []) {
    if (!trecho) continue;
    let inicio = texto.indexOf(trecho);
    while (inicio >= 0) {
      for (let i = inicio; i < inicio + trecho.length; i++) {
        marcas[i].negrito = true;
        if (tamanho) marcas[i].tamanho = tamanho;
      }
      inicio = texto.indexOf(trecho, inicio + trecho.length);
    }
  }
  const segmentos = [];
  let inicio = 0;
  for (let i = 1; i <= texto.length; i++) {
    const mudou = i === texto.length || marcas[i].negrito !== marcas[i - 1].negrito || marcas[i].tamanho !== marcas[i - 1].tamanho;
    if (mudou) {
      segmentos.push({ inicio, fim: i, texto: texto.slice(inicio, i), negrito: marcas[inicio].negrito, tamanho: marcas[inicio].tamanho });
      inicio = i;
    }
  }
  return segmentos;
}

// Preserva o texto juridico do template configurado; normaliza apenas os
// elementos fixos de apresentacao e o bloco institucional de assinaturas.
export function estruturarTermo(paragrafos, acordo) {`],
  [`    } else if (/^TERMO DE CONFISS/i.test(texto)) {
      blocos.push({ tipo: 'titulo', texto: 'TERMO DE CONFISSÃO DE DÍVIDA E ACORDO DE PAGAMENTO' });
    } else if`,
  `    } else if (/^TERMO DE CONFISS/i.test(texto)) {
      // Petição: o ato vai nomeado no preâmbulo, sem título centralizado autônomo.
      continue;
    } else if (/^A ORDEM DOS ADVOGADOS/i.test(texto)) {
      blocos.push(preambuloPeticao(acordo));
    } else if`],
]);

// ------------------------------------------------------------------ modeloDocumento.js (Google Docs)
editar('src/server/modeloDocumento.js', [
  [`    if (bloco.texto) {
      const texto = p.editAsText().setFontFamily('Work Sans').setFontSize(f.tamanho).setBold(f.negrito);
      if (bloco.destaque) texto.setBold(0, bloco.destaque.length - 1, true);
    }`,
  `    if (bloco.texto) {
      const texto = p.editAsText().setFontFamily('Work Sans').setFontSize(f.tamanho).setBold(f.negrito);
      // Trechos com negrito/tamanho próprios (prefixo da cláusula, OAB, nome, ato em 14 pt).
      for (const s of segmentosDoBloco(bloco)) {
        if (s.negrito !== f.negrito) texto.setBold(s.inicio, s.fim - 1, s.negrito);
        if (s.tamanho !== f.tamanho) texto.setFontSize(s.inicio, s.fim - 1, s.tamanho);
      }
    }`],
]);

// ------------------------------------------------------------------ docx.js (Word)
editar('src/lib/docx.js', [
  [`  const inicio = bloco.destaque && conteudo.startsWith(bloco.destaque) ? bloco.destaque : '';
  const runs = inicio ? run(inicio, true, f.tamanho) + run(conteudo.slice(inicio.length), false, f.tamanho) : run(conteudo, f.negrito, f.tamanho);`,
  `  const runs = segmentosDoBloco({ ...bloco, texto: conteudo }).map((s) => run(s.texto, s.negrito, s.tamanho)).join('');`],
]);

if (falhas) { console.error(`${falhas} troca(s) falharam — NENHUM arquivo alterado`); process.exit(1); }
for (const [arq, conteudo, rel] of pendentes) { fs.writeFileSync(arq, conteudo, 'utf8'); console.log(`ok ${rel}`); }
console.log('TODAS AS TROCAS APLICADAS — confira os imports de segmentosDoBloco em modeloDocumento.js e docx.js');
