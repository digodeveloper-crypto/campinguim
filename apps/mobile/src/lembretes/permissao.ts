// Pedido de permissão (SPEC §10; PRD RET-03; decisões D2 de 26/11/2026 e P19):
//   - o pedido só acontece quando a primeira viagem com data é criada (ou ganha data na edição),
//     nunca na abertura nem antes; a tela própria explica o motivo ANTES do pedido do sistema;
//   - a tela aparece uma vez só. Depois, o estado fica nos Ajustes, sem insistir;
//   - negada: mensagem na tela com o atalho às configurações do sistema; o app segue normal;
//   - alarme exato (D2): pedido dentro da mesma tela, só se o aparelho não o concedeu. Recusado, o
//     app segue com o lembrete aproximado e não pede de novo.
// O estado do app fica em `estado_local` (nunca sincroniza).
import type { ContextoDeAcesso } from '../dados/acesso/contexto';
import { gravarEstado, lerEstado } from '../dados/acesso/local';
import type { PermissaoDeAviso, SistemaDeAvisos } from './sistema';

/** A tela de explicação já foi mostrada (o resultado não importa: ela não volta). */
export const CHAVE_PERMISSAO_EXPLICADA = 'lembretes_permissao_explicada';
/** A pessoa recusou o alarme exato: o app não pede de novo (D2). */
export const CHAVE_ALARME_RECUSADO = 'lembretes_alarme_exato_recusado';

export type DependenciasDaPermissao = { ctx: ContextoDeAcesso; sistema: SistemaDeAvisos };

/** Etapas da tela: explicar e pedir o aviso; pedir o alarme exato; aviso negado; pronto (segue). */
export type EtapaDaPermissao = 'explicar' | 'alarme' | 'negada' | 'pronto';

export type EstadoDaPermissao = { permissao: PermissaoDeAviso; alarmeExato: boolean; alarmeRecusado: boolean };

export async function lerEstadoDaPermissao({ ctx, sistema }: DependenciasDaPermissao): Promise<EstadoDaPermissao> {
  const [permissao, alarmeExato, recusado] = await Promise.all([sistema.lerPermissao(), sistema.lerAlarmeExato(), lerEstado(ctx, CHAVE_ALARME_RECUSADO)]);
  return { permissao, alarmeExato, alarmeRecusado: recusado !== null };
}

const precisaDoAlarme = (e: EstadoDaPermissao) => !e.alarmeExato && !e.alarmeRecusado;

/** Onde a tela começa (e para onde vai quando a pessoa volta das configurações do sistema). */
export function etapaPeloEstado(e: EstadoDaPermissao): EtapaDaPermissao {
  if (e.permissao === 'nao-pedida') return 'explicar';
  if (e.permissao === 'negada') return 'negada';
  return precisaDoAlarme(e) ? 'alarme' : 'pronto';
}

/**
 * A tela de explicação aparece? Só se ainda não apareceu e há algo a pedir (aviso não concedido, ou
 * alarme exato não concedido e não recusado). Quem chama já sabe que a viagem tem data (RET-02).
 */
export async function precisaExplicarPermissao(deps: DependenciasDaPermissao): Promise<boolean> {
  if ((await lerEstado(deps.ctx, CHAVE_PERMISSAO_EXPLICADA)) !== null) return false;
  return etapaPeloEstado(await lerEstadoDaPermissao(deps)) !== 'pronto';
}

/** "Permitir avisos": o pedido do sistema, depois da explicação. */
export async function permitirAvisos(deps: DependenciasDaPermissao): Promise<EtapaDaPermissao> {
  const permissao = await deps.sistema.pedirPermissao();
  const estado = await lerEstadoDaPermissao(deps);
  return etapaPeloEstado({ ...estado, permissao });
}

/**
 * Resposta ao alarme exato. `abrir`: abre a tela do sistema e lê o resultado na volta. Recusado (ou
 * "seguir sem isso"), grava a recusa: o app não pede de novo (D2).
 */
export async function responderAlarmeExato(deps: DependenciasDaPermissao, abrir: boolean): Promise<EtapaDaPermissao> {
  const concedido = abrir ? await deps.sistema.pedirAlarmeExato() : false;
  if (!concedido) await gravarEstado(deps.ctx, CHAVE_ALARME_RECUSADO, deps.ctx.agora());
  return 'pronto';
}

/** Fim da tela (qualquer caminho, inclusive "agora não"): ela não aparece de novo. */
export async function concluirExplicacao(ctx: ContextoDeAcesso): Promise<void> {
  await gravarEstado(ctx, CHAVE_PERMISSAO_EXPLICADA, ctx.agora());
}
