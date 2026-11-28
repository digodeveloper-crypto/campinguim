// Filtros da lista (feature 1.4; PRD E1-05; decisão P13): todos, a separar, separados, no carro e
// preciso comprar. Escolha única: tocar no filtro ligado volta a "todos" (protótipo Rumo, tela 4).
//
//   todos           todos os itens
//   a separar       `todo`
//   separados       `set_aside` e `in_car` (separei, dentro ou fora do carro; P13)
//   no carro        `in_car`
//   preciso comprar `need_buy`
//
// As contagens do rótulo "{filtro} · {n}" saem da mesma regra, sobre os itens que não foram removidos.
import type { EstadoDeSeparacao } from '@campinguim/core';

import type { SecaoDaLista } from '../modelo';

export const FILTROS = ['todos', 'aSeparar', 'separados', 'noCarro', 'comprar'] as const;
export type Filtro = (typeof FILTROS)[number];

/** O que os filtros leem do item: só o estado de separação e "preciso comprar". */
type ComEstado = { estado: { packState: EstadoDeSeparacao; needBuy: boolean } };

/** O item aparece neste filtro? */
export function itemNoFiltro(item: ComEstado, filtro: Filtro): boolean {
  const { packState, needBuy } = item.estado;
  switch (filtro) {
    case 'todos':
      return true;
    case 'aSeparar':
      return packState === 'todo';
    case 'separados':
      return packState !== 'todo';
    case 'noCarro':
      return packState === 'in_car';
    case 'comprar':
      return needBuy;
  }
}

export type Contagens = Record<Filtro, number>;

/** Quantos itens cada filtro mostra. `todos` é o total da lista (sem os removidos). */
export function contarPorFiltro(itens: readonly (ComEstado & { removido?: boolean })[]): Contagens {
  const visiveis = itens.filter((i) => !i.removido);
  const contagem: Contagens = { todos: 0, aSeparar: 0, separados: 0, noCarro: 0, comprar: 0 };
  for (const filtro of FILTROS) contagem[filtro] = visiveis.filter((i) => itemNoFiltro(i, filtro)).length;
  return contagem;
}

/** Uma categoria como a tela a mostra com um filtro ligado: os itens do filtro e o total da categoria. */
export type SecaoNoFiltro = SecaoDaLista & { total: number };

/**
 * As categorias com só os itens do filtro; categoria sem item no filtro some. O `noCarro` e o `total`
 * seguem sendo os da categoria inteira (o "x de y no carro" do cabeçalho não muda com o filtro).
 */
export function secoesNoFiltro(secoes: readonly SecaoDaLista[], filtro: Filtro): SecaoNoFiltro[] {
  return secoes
    .map((s) => ({ ...s, itens: s.itens.filter((i) => itemNoFiltro(i, filtro)), total: s.itens.length }))
    .filter((s) => s.itens.length > 0);
}
