// A porta para o sistema de avisos do aparelho. No app, `avisosDoSistema.ts` (expo-notifications);
// nos testes, um sistema de mentira em memória. O motor e o fluxo da permissão só falam com isto.
import type { LembretePlanejado } from './regras';

/** Um aviso que o sistema tem agendado: o id e o que foi gravado nele. */
export type AvisoAgendado = { id: string; titulo: string | null; corpo: string | null; dados: unknown };

/**
 * Permissão de aviso do Android 13 ou mais novo (POST_NOTIFICATIONS):
 *   - `concedida`: os avisos aparecem;
 *   - `nao-pedida`: o app ainda não pediu, o sistema mostra o pedido;
 *   - `negada`: a pessoa recusou (o sistema pode não perguntar mais; resolve nas configurações).
 */
export type PermissaoDeAviso = 'concedida' | 'nao-pedida' | 'negada';

export type SistemaDeAvisos = {
  agendar(lembrete: LembretePlanejado): Promise<void>;
  cancelar(id: string): Promise<void>;
  listarAgendados(): Promise<AvisoAgendado[]>;
  lerPermissao(): Promise<PermissaoDeAviso>;
  /** Mostra o pedido do sistema (ou devolve o estado, se o sistema não pergunta mais). */
  pedirPermissao(): Promise<PermissaoDeAviso>;
  /** Alarme exato (SCHEDULE_EXACT_ALARM, decisão D2). Sem ele, o aviso chega aproximado. */
  lerAlarmeExato(): Promise<boolean>;
  /** Abre a tela do sistema "Alarmes e lembretes" e devolve o estado quando a pessoa volta. */
  pedirAlarmeExato(): Promise<boolean>;
  /** Abre as configurações do app no sistema (atalho do estado "negada", P19). */
  abrirConfiguracoes(): Promise<void>;
};
