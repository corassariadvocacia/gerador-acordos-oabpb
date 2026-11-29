// Defeito de 06/11/2026: as anuidades selecionadas no formulário não apareciam no texto do acordo.
// O formulário envia só { ano } (sem rótulo nem bloco) — exatamente o caso coberto aqui.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clausulaPrimeira, descreverExercicios } from '../src/lib/clausulas.js';

const base = {
  nomeExecutado: 'FULANO DE TAL',
  valorPrincipal: 4250,
  condicoes: [{ tipo: 'principal', valor: 4250 }],
};

test('formulário real (só anos, sem rótulo): os exercícios aparecem na Cláusula Primeira', () => {
  const texto = clausulaPrimeira({ ...base, exercicios: [2020, 2021, 2022, 2023, 2024].map((ano) => ({ ano })) });
  assert.ok(texto.includes('referente às anuidades de 2020 a 2024, conforme'), texto);
  assert.ok(!texto.includes('anuidades inadimplidas'), texto);
});

test('anos fora de ordem e repetidos são ordenados e deduplicados', () => {
  const texto = clausulaPrimeira({ ...base, exercicios: [2024, 2022, 2023, 2022].map((ano) => ({ ano })) });
  assert.ok(texto.includes('referente às anuidades de 2022 a 2024,'), texto);
});

test('um único exercício: singular e artigo "à"', () => {
  const texto = clausulaPrimeira({ ...base, exercicios: [{ ano: 2021 }] });
  assert.ok(texto.includes('referente à anuidade de 2021,'), texto);
});

test('anos não consecutivos são listados; dois anos seguidos não viram intervalo', () => {
  assert.equal(descreverExercicios([2019, 2021]), 'anuidades de 2019 e 2021');
  assert.equal(descreverExercicios([2020, 2021]), 'anuidades de 2020 e 2021');
  assert.equal(descreverExercicios([2015, 2016, 2017, 2019, 2021, 2022, 2023]),
    'anuidades de 2015 a 2017, 2019 e 2021 a 2023');
  assert.equal(descreverExercicios([]), '');
});

test('rótulo explícito do bloco continua prevalecendo (compatibilidade)', () => {
  const texto = clausulaPrimeira({ ...base, exercicios: [{ ano: 2020, bloco: 1, rotulo: 'anuidades de 2020 a 2024' }] });
  assert.ok(texto.includes('referente às anuidades de 2020 a 2024,'), texto);
});

test('dois blocos sem rótulo: cada bloco é descrito pelos seus próprios anos', () => {
  const texto = clausulaPrimeira({
    ...base,
    exercicios: [
      { ano: 2022, bloco: 1 }, { ano: 2023, bloco: 1 }, { ano: 2024, bloco: 1 },
      { ano: 2018, bloco: 2 },
    ],
    condicoes: [{ tipo: 'principal', valor: 3000, bloco: 1 }, { tipo: 'principal', valor: 1250, bloco: 2 }],
  });
  assert.ok(texto.includes('referente às anuidades de 2022 a 2024, conforme'), texto);
  assert.ok(texto.includes('referente à anuidade de 2018.'), texto);
});

test('sem nenhum ano (dado antigo/incompleto) mantém o texto genérico, sem quebrar', () => {
  const texto = clausulaPrimeira({ ...base, exercicios: [] });
  assert.ok(texto.includes('referente às anuidades inadimplidas,'), texto);
});
