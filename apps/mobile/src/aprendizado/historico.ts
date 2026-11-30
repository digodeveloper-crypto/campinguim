// O histórico das viagens deste aparelho para o aprendizado de "faltou e sobrou" (feature 1.9; PRD E1-11;
// SPEC §5, "Aprendizado"; decisões P17 e P40 D2). O app escolhe as viagens e o core decide o resto
// (`aplicarAprendizado`, `packages/core/src/aprendizado.ts`): faltou na última, sobras seguidas, redução.
//
// Quais viagens contam (P40 D2):
//   - só as `closed` (a pessoa concluiu "Em casa"; quem parou antes não entra no histórico, P40 D4);
//   - viagem apagada não conta (`listarViagens` já tira);
//   - de qualquer tipo (barraca, mochila, motorhome);
//   - da mais recente para a mais antiga pela data de ida; sem data, pela data de criação.
//
// "Daquela pessoa": sem conta na etapa 1, é o aparelho.
//
// As famílias da viagem antiga viram as da viagem nova (o core pede: "as famílias mantêm os mesmos
// identificadores; o app troca pelos da viagem nova"). Na etapa 1 toda viagem tem uma família só (a
// organizadora); com mais de uma, a troca é pela ordem (`listarFamilias`) e a que sobra vai para a
// primeira. Sem a troca, o "faltou" de um item por família entraria com a família de outra viagem.
import { carregarCatalogo, type Catalogo, type ItemDaLista, type ViagemAnterior } from '@campinguim/core';

import type { ContextoDeAcesso } from '../dados/acesso/contexto';
import { listarItens } from '../dados/acesso/itens';
import { listarViagens, type Familia, type Viagem } from '../dados/acesso/viagens';
import { deLinha, semId } from '../lista/conversao';
import { lerViagemParaLista } from '../lista/entrada';

/** A data que ordena o histórico: a de ida ou, sem ela, a de criação (P40 D2). */
function dataDaViagem(v: Viagem): string {
  return v.start_date ?? (v.created_at ?? '').slice(0, 10);
}

/** As viagens fechadas do aparelho, da mais recente para a mais antiga (P40 D2), sem a viagem `excluir`. */
export async function viagensDoHistorico(ctx: ContextoDeAcesso, excluir?: string): Promise<Viagem[]> {
  const fechadas = (await listarViagens(ctx)).filter((v) => v.status === 'closed' && v.id !== excluir);
  return fechadas.sort(
    (a, b) => dataDaViagem(b).localeCompare(dataDaViagem(a)) || (b.created_at ?? '').localeCompare(a.created_at ?? '') || a.id.localeCompare(b.id),
  );
}

/** A referência do item com a família trocada (só gerados e ajustes; o manual guarda a própria). */
function comFamilia(item: ItemDaLista, familiaId: string | null): ItemDaLista {
  if (item.origem === 'manual' || item.catalogKey === null) return { ...item, familiaId };
  const base = `${item.catalogKey}@${familiaId ?? 'grupo'}`;
  return { ...item, familiaId, ref: item.origem === 'camping_adjust' ? `ajuste:${base}` : base };
}

async function lerViagemAnterior(ctx: ContextoDeAcesso, viagem: Viagem, familiasNovas: readonly Familia[], catalogo: Catalogo): Promise<ViagemAnterior | null> {
  const lida = await lerViagemParaLista(ctx, viagem.id);
  if (!lida) return null;
  const troca = new Map(lida.familias.map((f, i) => [f.id, (familiasNovas[i] ?? familiasNovas[0])?.id ?? null]));
  // Inclusive os removidos: o "faltou" de um item removido também conta (o core decide).
  const linhas = await listarItens(ctx, viagem.id, { incluirRemovidos: true });
  const itens = linhas.map((l) => {
    const item = semId(deLinha(l, catalogo, lida.entrada));
    return item.familiaId === null ? item : comFamilia(item, troca.get(item.familiaId) ?? null);
  });
  return { itens };
}

const sobrasDe = (v: ViagemAnterior): Set<string> =>
  new Set(v.itens.filter((i) => i.estado.leftover && i.catalogKey !== null).map((i) => i.catalogKey as string));

/**
 * O histórico que o core recebe, da viagem fechada mais recente para a mais antiga. Lê só o que conta:
 * a mais recente (o "faltou") e, para trás, enquanto alguma sobra continua seguida (uma viagem sem a
 * sobra quebra a sequência, e as mais antigas não mudam mais nada).
 */
export async function historicoDoAparelho(
  ctx: ContextoDeAcesso,
  familiasNovas: readonly Familia[],
  { excluir, catalogo = carregarCatalogo() }: { excluir?: string; catalogo?: Catalogo } = {},
): Promise<ViagemAnterior[]> {
  const historico: ViagemAnterior[] = [];
  let seguidas: Set<string> | null = null;
  for (const viagem of await viagensDoHistorico(ctx, excluir)) {
    const anterior = await lerViagemAnterior(ctx, viagem, familiasNovas, catalogo);
    if (!anterior) continue;
    historico.push(anterior);
    const sobras = sobrasDe(anterior);
    const antes: ReadonlySet<string> = seguidas ?? sobras;
    seguidas = new Set([...antes].filter((k) => sobras.has(k)));
    if (seguidas.size === 0) break;
  }
  return historico;
}
