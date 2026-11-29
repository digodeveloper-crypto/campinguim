// Leitura da lista de uma viagem para a tela (feature 1.2), fora do React para rodar nos testes do
// Node. Garante que a lista existe (viagem em `planning`: gera e passa a `packing`, decisão P6) e lê
// os itens e as tarefas de véspera. Tudo no aparelho.
import type { ContextoDeAcesso } from '../dados/acesso/contexto';
import type { Familia, Pessoa, Viagem } from '../dados/acesso/viagens';
import type { Medicao } from '../medicao';
import type { ItemGravado } from './conversao';
import { lerViagemParaLista } from './entrada';
import { garantirLista, lerItens } from './gravar';
import { secoesDaLista, type SecaoDaLista } from './modelo';
import { tarefasDaVespera, type TarefaDaLista } from './tarefas';

export type DadosDaLista = {
  viagem: Viagem;
  familia: Familia | null;
  pessoas: Pessoa[];
  secoes: SecaoDaLista[];
  /** Itens que a pessoa removeu (a seção "Removidos" da 1.3 os restaura). */
  removidos: ItemGravado[];
  tarefas: TarefaDaLista[];
};

type OpcoesDaLeitura = {
  medicao: Medicao;
  /**
   * A lista acabou de nascer, com `itens` itens em `ms` milissegundos: a tela registra o tempo (NF-04)
   * e a 1.6 agenda o aviso de 3 dias com o número de itens a separar (RET-04).
   */
  aoGerar?: (geracao: { itens: number; ms: number }) => void;
};

export async function lerDadosDaLista(ctx: ContextoDeAcesso, tripId: string, { medicao, aoGerar }: OpcoesDaLeitura): Promise<DadosDaLista | null> {
  if (!(await lerViagemParaLista(ctx, tripId))) return null;
  // A medição nunca impede a gravação (B6); `list_generated` sai uma vez, quando a lista é gerada.
  const inicio = Date.now();
  const g = await garantirLista(ctx, tripId, { medicao });
  if (g.gerada) {
    try {
      aoGerar?.({ itens: g.itens, ms: Date.now() - inicio });
    } catch {
      // O registro do tempo e os lembretes nunca impedem a lista de abrir.
    }
  }
  const lida = await lerViagemParaLista(ctx, tripId);
  if (!lida) return null;
  const [itens, tarefas] = await Promise.all([lerItens(ctx, tripId), tarefasDaVespera(ctx, tripId)]);
  return { viagem: lida.viagem, familia: lida.familias[0] ?? null, pessoas: lida.pessoas, secoes: secoesDaLista(itens), removidos: itens.filter((i) => i.removido), tarefas };
}
