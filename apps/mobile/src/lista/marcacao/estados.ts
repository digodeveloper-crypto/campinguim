// Regra pura da marcação em dois passos (feature 1.4; PRD E1-05 e §10 "Estados do item"; decisão P13).
// Sem banco, sem tela: a 1.5 (aviso de saída), a 1.7, a 1.8 e a 1.6 só LEEM esta regra.
//
// Estados de ida: a separar (`todo`), separei (`set_aside`, fora do carro) e está no carro (`in_car`).
// "Preciso comprar" é uma marca à parte (`need_buy`), que sai quando o item é separado.
//
// O que cada toque faz (tabela completa, decisão P13; D1 do cartão):
//
//   estado atual      toque no quadrado "separei"     toque no carro "está no carro"
//   a separar         separei, fora do carro          está no carro
//   separei           a separar                       está no carro
//   está no carro     a separar                       separei, fora do carro
//
// Novo toque no estado atual volta ao anterior; o carro ligado volta a "separei" (o item continua
// separado). O quadrado ligado, dentro ou fora do carro, tira a separação inteira.
// `need_buy` só liga e fica em item a separar: "sai quando o item é separado" (PRD §10). Separar o
// item, em qualquer dos dois passos, desliga a marca.
import type { EstadoDeSeparacao } from '@campinguim/core';

import type { EstadoItem } from '../../componentes';

export type Toque = 'separei' | 'carro';
export const TOQUES: readonly Toque[] = ['separei', 'carro'];

/** O que a marcação guarda do item: o estado de separação e "preciso comprar". */
export type MarcaDoItem = { packState: EstadoDeSeparacao; needBuy: boolean };

/** O estado seguinte de `pack_state` para cada toque (a tabela acima). */
const SEGUINTE: Record<EstadoDeSeparacao, Record<Toque, EstadoDeSeparacao>> = {
  todo: { separei: 'set_aside', carro: 'in_car' },
  set_aside: { separei: 'todo', carro: 'in_car' },
  in_car: { separei: 'todo', carro: 'set_aside' },
};

/** Aplica um toque: o novo estado e, se o item foi separado, sem "preciso comprar". */
export function aplicarToque(marca: MarcaDoItem, toque: Toque): MarcaDoItem {
  const packState = SEGUINTE[marca.packState][toque];
  return { packState, needBuy: packState === 'todo' ? marca.needBuy : false };
}

/** "Preciso comprar" só se marca em item a separar (decisão P13 com o PRD §10). */
export function podeMarcarComprar(marca: MarcaDoItem): boolean {
  return marca.packState === 'todo';
}

/** Liga ou desliga "preciso comprar". Em item já separado nada muda (a marca saiu ao separar). */
export function alternarPrecisoComprar(marca: MarcaDoItem): MarcaDoItem {
  if (!podeMarcarComprar(marca)) return marca;
  return { ...marca, needBuy: !marca.needBuy };
}

// ---- Ponte com o vocabulário da tela (B2) --------------------------------------------------------

const DA_TELA: Record<EstadoItem, EstadoDeSeparacao> = { aSeparar: 'todo', separei: 'set_aside', carro: 'in_car' };
const NA_TELA: Record<EstadoDeSeparacao, EstadoItem> = { todo: 'aSeparar', set_aside: 'separei', in_car: 'carro' };

export const estadoDoBanco = (estado: EstadoItem): EstadoDeSeparacao => DA_TELA[estado];
export const estadoDaTela = (packState: EstadoDeSeparacao): EstadoItem => NA_TELA[packState];

/**
 * O toque que leva do estado atual ao estado que a linha pediu (`ItemLista` entrega só o destino).
 * Nulo se nenhum toque leva até lá: a tela não grava nada que a regra não permita.
 */
export function toqueQueLeva(atual: EstadoDeSeparacao, destino: EstadoDeSeparacao): Toque | null {
  return TOQUES.find((toque) => SEGUINTE[atual][toque] === destino) ?? null;
}
