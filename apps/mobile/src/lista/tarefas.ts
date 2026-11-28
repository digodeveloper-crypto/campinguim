// Tarefas do catálogo na lista (feature 1.2, decisão P10 do piloto): as tarefas de véspera de
// `tarefas.json` aparecem na lista como linha com um único estado, "feito" (protótipo Rumo, tela 4,
// faixa de tarefas). O "feito" fica na tabela só local `tarefa_da_viagem` (migração 3), que nunca
// sincroniza. As da volta (`tarefas.volta`) são da 1.8, com a mesma tabela.
import { carregarCatalogo, type Catalogo, type Tarefa } from '@campinguim/core';

import type { ContextoDeAcesso } from '../dados/acesso/contexto';
import { textoObrigatorio, ValorInvalido } from '../dados/valores';

export type TarefaDaLista = { key: string; texto: string; feito: boolean };

function existe(catalogo: Catalogo, key: string): boolean {
  const todas: readonly Tarefa[] = [...catalogo.tarefas.vespera, ...catalogo.tarefas.volta];
  return todas.some((t) => t.key === key);
}

/** Chaves das tarefas feitas nesta viagem. */
export async function tarefasFeitas(ctx: ContextoDeAcesso, tripId: string): Promise<Set<string>> {
  const linhas = await ctx.db.getAll<{ task_key: string }>('select task_key from tarefa_da_viagem where trip_id = ?', [tripId]);
  return new Set(linhas.map((l) => l.task_key));
}

/** As tarefas de véspera da viagem, na ordem do catálogo, com o "feito". */
export async function tarefasDaVespera(ctx: ContextoDeAcesso, tripId: string, catalogo: Catalogo = carregarCatalogo()): Promise<TarefaDaLista[]> {
  const feitas = await tarefasFeitas(ctx, tripId);
  return catalogo.tarefas.vespera.map((t) => ({ key: t.key, texto: t.texto, feito: feitas.has(t.key) }));
}

/** Marca ou desmarca "feito". Devolve false se nada mudou. Tarefa fora do catálogo é recusada. */
export async function marcarTarefa(
  ctx: ContextoDeAcesso,
  tripId: string,
  key: string,
  feito: boolean,
  catalogo: Catalogo = carregarCatalogo(),
): Promise<boolean> {
  const viagem = textoObrigatorio('trip_id', tripId);
  if (!existe(catalogo, key)) throw new ValorInvalido('task_key', 'tarefa fora do catálogo');
  return ctx.db.writeTransaction(async (tx) => {
    const atual = await tx.getOptional<{ task_key: string }>('select task_key from tarefa_da_viagem where trip_id = ? and task_key = ?', [viagem, key]);
    if (Boolean(atual) === feito) return false;
    if (feito) await tx.execute('insert into tarefa_da_viagem (trip_id, task_key, done_at) values (?, ?, ?)', [viagem, key, ctx.agora()]);
    else await tx.execute('delete from tarefa_da_viagem where trip_id = ? and task_key = ?', [viagem, key]);
    return true;
  });
}
