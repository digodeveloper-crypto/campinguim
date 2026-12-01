// "O que mudou pela última viagem" na viagem repetida (feature 1.10; SPEC §7, "Nova viagem a partir da
// anterior": "Mostra o que mudou por aprendizado"; texto `novaViagem.oQueMudou`, o mesmo da 1.9). Puro.
//
// A lista nova sai das mesmas respostas, com os ajustes da pessoa; o que muda é o aprendizado (E1-11),
// que fica marcado em cada item:
//   - entrou: o item faltou na última viagem e entra (ou volta, se tinha sido removido);
//   - reduzido: sobrou em viagens seguidas e vem com a quantidade menor ("de 10 para 8");
//   - sinalizado: sobrou, mas já estava em 1.
// E saiu: o que estava na lista anterior (não removido) e não está na nova (os ajustes do camping, que a
// repetição não leva).
import type { ItemDaLista } from '@campinguim/core';

export type MudancaDaRepeticao = {
  entraram: { nome: string }[];
  sairam: { nome: string }[];
  reduzidos: { nome: string; de: number; para: number }[];
  sinalizados: { nome: string }[];
};

/** Identidade de um item entre duas viagens: a chave do catálogo e se é do grupo, ou a referência do manual. */
function identidade(item: ItemDaLista): string {
  if (item.catalogKey !== null) return `${item.catalogKey}@${item.familiaId === null ? 'grupo' : 'familia'}`;
  return `ref:${item.ref}`;
}

export function oQueMudou(nova: readonly ItemDaLista[], anterior: readonly ItemDaLista[] | null): MudancaDaRepeticao {
  const ativos = nova.filter((i) => !i.removido);
  const naNova = new Set(ativos.map(identidade));
  const entraram: MudancaDaRepeticao['entraram'] = [];
  const reduzidos: MudancaDaRepeticao['reduzidos'] = [];
  const sinalizados: MudancaDaRepeticao['sinalizados'] = [];
  for (const item of ativos) {
    const a = item.aprendizado;
    if (a?.tipo === 'faltou') entraram.push({ nome: item.nome });
    else if (a?.tipo === 'reduzido') reduzidos.push({ nome: item.nome, de: a.qtyAnterior, para: item.qty ?? a.qtyAnterior });
    else if (a?.tipo === 'sinalizado') sinalizados.push({ nome: item.nome });
  }
  const sairam = (anterior ?? []).filter((i) => !i.removido && !naNova.has(identidade(i))).map((i) => ({ nome: i.nome }));
  return { entraram, sairam, reduzidos, sinalizados };
}

export const nadaMudou = (m: MudancaDaRepeticao): boolean =>
  m.entraram.length + m.sairam.length + m.reduzidos.length + m.sinalizados.length === 0;
