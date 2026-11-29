// Entrada do bundle de DIAGNOSTICO.
//
// O bundle de producao continua saindo de `src/server/Code.js` e nao alcanca
// este arquivo: assim o harness nao entra no que roda em producao. Esta entrada
// expoe a superficie de producao inteira mais `executarDiagnostico`.

export * from './Code.js';
export { executarDiagnostico } from '../tools/diagnostico.js';
