// Medição no app: registro de eventos (SPEC, seção 12) por uma porta de armazenamento.
export type { ArmazenamentoDeEventos } from './porta';
export { criarArmazenamentoEmMemoria } from './memoria';
export {
  criarMedicao,
  type DependenciasDaMedicao,
  type Medicao,
  type ResultadoDoRegistro,
} from './registrador';
export { criarArmazenamentoDoApp, abrirArmazenamentoDoApp } from './armazenamentoDoApp';
export { criarMedicaoAdiada, criarMedicaoDoApp, MEDICAO_VAZIA, type OpcoesDaMedicaoDoApp } from './medicaoDoApp';
export { CANAL_NA_ETAPA_1, CHAVE_DA_PRIMEIRA_ABERTURA, registrarAberturaDoApp, type OrigemDaAbertura } from './abertura';
// O provedor e o gancho `useMedicao()` (React) ficam em './ProvedorDaMedicao', fora deste índice:
// este índice roda também nos testes do Node, sem o React Native.
