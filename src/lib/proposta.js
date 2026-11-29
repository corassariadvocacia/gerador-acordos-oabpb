import { formatarBRL, paraCentavos } from './dinheiro.js';
import { dataIso, formatarDataBr } from './data.js';
import { clausulaTerceira, rotuloMeio } from './clausulas.js';

const textoSimples = valor => String(valor || '').replace(/[\r\n*_~`]/g, ' ').trim();

// Usa as parcelas efetivamente calculadas/gravadas, inclusive o ajuste de centavos.
export function montarPropostaWhatsapp(dados, plano) {
  const linhas = ['*Proposta de acordo — OAB/PB*', '',
    `Advogado(a): ${textoSimples(dados.nomeExecutado)}`];
  if (dados.oab) linhas.push(`OAB: ${textoSimples(dados.oab)}`);
  linhas.push(`Processo(s): ${(dados.processos || []).map(textoSimples).join('; ')}`,
    `Anuidades: ${(dados.exercicios || []).map(e => textoSimples(e.ano)).join(', ')}`, '',
    '*Condições de pagamento*');
  const rotulos = { principal: 'Principal', taxas: 'Honorários e custas (pagamento separado)',
    honorarios: 'Honorários', custas: 'Custas' };
  for (const item of plano.condicoes) {
    const c = item.condicao;
    linhas.push('', `*${rotulos[c.tipo] || textoSimples(c.tipo)}${c.bloco ? ` — bloco ${textoSimples(c.bloco)}` : ''}: ${formatarBRL(c.valor)}*`,
      `Meio de pagamento: ${textoSimples(rotuloMeio(c.meio))}`);
    if (c.detalhe) linhas.push(`Honorários: ${formatarBRL(c.detalhe.honorarios)}`,
      `Custas: ${formatarBRL(c.detalhe.custas)}`);
    for (const p of item.parcelas) linhas.push(
      `• ${p.tipoParcela === 'entrada' ? 'Entrada' : `Parcela ${p.numero}`}: ${formatarBRL(p.valor)} — vencimento ${formatarDataBr(dataIso(p.vencimento))}`);
  }
  if (!(plano.condicoes || []).some(i => ['taxas', 'honorarios', 'custas'].includes(i.condicao.tipo))) {
    linhas.push('', 'Honorários e custas: não se aplicam nesta proposta.');
  }
  linhas.push('', `*Total proposto: ${formatarBRL(plano.totalGeral)}*`, '', '*Condição processual proposta*',
    clausulaTerceira(dados.desfecho).replace(/^CLÁUSULA TERCEIRA:\s*/, ''), '',
    'Esta proposta está sujeita à aceitação e formalização do acordo.',
    'Por favor, confirme se concorda com todas as condições acima para prepararmos a minuta.');
  return linhas.join('\n');
}

export function propostaDoRegistro(acordo, processos, exercicios, condicoes, parcelas) {
  const itens = condicoes.map(c => ({
    condicao: { tipo: c.tipo, meio: c.meio, valor: Number(c.valor), bloco: c.bloco,
      detalhe: c.tipo === 'taxas' ? { honorarios: Number(c.valor_honorarios), custas: Number(c.valor_custas) } : null },
    parcelas: parcelas.filter(p => String(p.id_condicao) === String(c.id_condicao))
      .sort((a, b) => Number(a.numero) - Number(b.numero))
      .map(p => ({ numero: p.numero, tipoParcela: Number(p.numero) === 0 ? 'entrada' : 'parcela',
        valor: Number(p.valor), vencimento: p.vencimento }))
  }));
  return montarPropostaWhatsapp({ nomeExecutado: acordo.nome_executado, oab: acordo.oab,
    processos: processos.map(p => p.cnj), exercicios, desfecho: acordo.desfecho }, {
    condicoes: itens, totalGeral: condicoes.reduce((s, c) => s + paraCentavos(Number(c.valor)), 0) / 100
  });
}
