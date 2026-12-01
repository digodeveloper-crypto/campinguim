// Troca das famílias de uma lista por outras (feature 1.10). O core pede: "as famílias mantêm os mesmos
// identificadores; o app troca pelos da viagem nova" (`repetirViagem`, packages/core). A referência dos
// itens gerados leva a família (`chave@família`, B3), então ela muda junto; a do item manual é dele e fica.
import type { ItemDaLista } from '@campinguim/core';

/** O item com a família trocada pelo mapa (família fora do mapa: a primeira do mapa; nula fica nula). */
export function trocarFamilias(item: ItemDaLista, troca: ReadonlyMap<string, string>): ItemDaLista {
  if (item.familiaId === null) return item;
  const primeira = troca.values().next().value ?? null;
  const familiaId = troca.get(item.familiaId) ?? primeira;
  if (item.origem === 'manual' || item.catalogKey === null) return { ...item, familiaId };
  const base = `${item.catalogKey}@${familiaId ?? 'grupo'}`;
  return { ...item, familiaId, ref: item.origem === 'camping_adjust' ? `ajuste:${base}` : base };
}

/** Mapa da família da posição i de `de` para a da posição i de `para` (a que sobra vai para a primeira). */
export function mapaDeFamilias(de: readonly string[], para: readonly string[]): Map<string, string> {
  const primeira = para[0];
  return new Map(de.flatMap((id, i) => {
    const nova = para[i] ?? primeira;
    return nova === undefined ? [] : [[id, nova] as [string, string]];
  }));
}
