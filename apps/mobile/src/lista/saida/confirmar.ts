// Confirmar a saída (feature 1.5; PRD E1-06; decisões P6 e P14): a viagem passa de `packing` a
// `traveling` (a única mudança de estado que esta feature faz) e o app registra `departure_checked`
// com `left_behind_count` = itens que não estão no carro (`regra.ts`). Tudo grava primeiro no aparelho
// (SPEC §4) e não depende de rede. "Sair assim mesmo" (com pendências) e "Confirmar saída" (sem)
// gravam o mesmo: só o rótulo muda (P30, D1).
import type { ContextoDeAcesso } from '../../dados/acesso/contexto';
import { alterarViagem, obterViagem } from '../../dados/acesso/viagens';
import { reavaliarLembretes, semFalhar, type DependenciasDoMotor } from '../../lembretes/motor';
import type { Medicao } from '../../medicao';
import { lerItens } from '../gravar';
import { secoesDaLista } from '../modelo';
import { deixadosParaTras, TETO_DA_CONTAGEM } from './regra';

export type ResultadoDaSaida =
  /** A viagem passou a `traveling` agora; `deixadosParaTras` foi o valor do evento. */
  | { confirmou: true; deixadosParaTras: number }
  /** Nada mudou: a viagem não existe, ou ainda não saiu da lista (`planning`), ou já saiu antes. */
  | { confirmou: false; motivo: 'inexistente' | 'sem-lista' | 'ja-saiu' };

/**
 * Confirma a saída da viagem. Só `packing` passa a `traveling`; confirmar de novo uma viagem que já
 * saiu não grava nem registra evento de novo (um segundo toque não conta duas saídas).
 */
export async function confirmarSaida(
  ctx: ContextoDeAcesso,
  tripId: string,
  medicao?: Medicao,
  /** O número que a pessoa viu na tela, quando há toques ainda na fila de gravação; sem ele, lê o aparelho. */
  vistoNaTela?: number,
  /** O sistema de avisos: depois de sair, os lembretes de antes da viagem saem dele (P33). */
  lembretes?: Pick<DependenciasDoMotor, 'sistema' | 'agora'>,
): Promise<ResultadoDaSaida> {
  const viagem = await obterViagem(ctx, tripId);
  if (!viagem) return { confirmou: false, motivo: 'inexistente' };
  if (viagem.status === 'traveling' || viagem.status === 'returning' || viagem.status === 'closed') return { confirmou: false, motivo: 'ja-saiu' };
  if (viagem.status !== 'packing') return { confirmou: false, motivo: 'sem-lista' };
  const deixados = Math.min(vistoNaTela ?? deixadosParaTras(secoesDaLista(await lerItens(ctx, tripId))), TETO_DA_CONTAGEM);
  await alterarViagem(ctx, tripId, { status: 'traveling' });
  // Quem saiu não recebe mais o aviso de 3 dias nem o da véspera; um erro do sistema de avisos nunca desfaz a saída.
  if (lembretes) await semFalhar(() => reavaliarLembretes({ ctx, ...lembretes }, tripId));
  // A medição nunca impede a gravação (B6).
  await medicao?.registrar('departure_checked', { left_behind_count: deixados });
  return { confirmou: true, deixadosParaTras: deixados };
}
