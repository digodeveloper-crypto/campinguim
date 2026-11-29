// Gravar a marcação no aparelho (feature 1.4; PRD E1-05; SPEC, seção 4: "o app nunca espera a rede para
// responder a um toque"). A regra de estados é de `estados.ts`; aqui só se lê o item, aplica-se a
// regra e grava `pack_state` e `need_buy` numa transação só, pela camada da B4. A B4 grava o valor
// anterior de `pack_state` junto da alteração (SPEC, seção 4, regras de conflito) e não grava nem
// põe na fila a escrita que não muda nada.
//
// Medição (B6): `item_state_changed` a cada mudança de `pack_state` feita pela pessoa e
// `need_buy_marked` quando liga "preciso comprar", sempre com `catalog_key` ou, no item escrito à mão,
// com `is_custom: true` (decisão P20); nunca o nome.
import type { EstadoDeSeparacao } from '@campinguim/core';

import type { ContextoDeAcesso } from '../../dados/acesso/contexto';
import { alterarItem, obterItem, type Item } from '../../dados/acesso/itens';
import type { Medicao } from '../../medicao';
import { alternarPrecisoComprar, aplicarToque, podeMarcarComprar, type MarcaDoItem, type Toque } from './estados';

export type ResultadoDaMarcacao = {
  /** O que ficou gravado (a marca do item, igual à de antes se nada mudou). */
  marca: MarcaDoItem;
  /** Gravou alguma coisa. */
  mudou: boolean;
};

const SEM_MUDANCA = (marca: MarcaDoItem): ResultadoDaMarcacao => ({ marca, mudou: false });

export const marcaDaLinha = (linha: Pick<Item, 'pack_state' | 'need_buy'>): MarcaDoItem => ({
  packState: (linha.pack_state as EstadoDeSeparacao | null) ?? 'todo',
  needBuy: linha.need_buy === 1,
});

/** Quem o evento identifica: a chave do catálogo ou, no item escrito à mão, só "é meu" (P20). */
function quemNoEvento(linha: Pick<Item, 'catalog_key'>): { catalog_key: string } | { is_custom: true } {
  return linha.catalog_key ? { catalog_key: linha.catalog_key } : { is_custom: true };
}

/** Item que existe e não foi removido pela pessoa; só ele se marca. */
async function itemMarcavel(ctx: ContextoDeAcesso, itemId: string): Promise<Item | null> {
  const linha = await obterItem(ctx, itemId);
  return linha && linha.removed !== 1 ? linha : null;
}

/** Um toque num dos dois botões do item (o quadrado "separei" ou o carro). */
export async function tocarNoItem(ctx: ContextoDeAcesso, itemId: string, toque: Toque, medicao?: Medicao): Promise<ResultadoDaMarcacao> {
  const linha = await itemMarcavel(ctx, itemId);
  if (!linha) return SEM_MUDANCA({ packState: 'todo', needBuy: false });
  const antes = marcaDaLinha(linha);
  const depois = aplicarToque(antes, toque);
  const mudou = await alterarItem(ctx, itemId, { pack_state: depois.packState, need_buy: depois.needBuy });
  if (mudou && depois.packState !== antes.packState) {
    await medicao?.registrar('item_state_changed', { ...quemNoEvento(linha), to_state: depois.packState });
  }
  return { marca: depois, mudou };
}

/** Liga ou desliga "preciso comprar". Em item já separado a marca não existe e nada é gravado. */
export async function alternarCompra(ctx: ContextoDeAcesso, itemId: string, medicao?: Medicao): Promise<ResultadoDaMarcacao> {
  const linha = await itemMarcavel(ctx, itemId);
  if (!linha) return SEM_MUDANCA({ packState: 'todo', needBuy: false });
  const antes = marcaDaLinha(linha);
  if (!podeMarcarComprar(antes)) return SEM_MUDANCA(antes);
  const depois = alternarPrecisoComprar(antes);
  const mudou = await alterarItem(ctx, itemId, { need_buy: depois.needBuy });
  if (mudou && depois.needBuy) await medicao?.registrar('need_buy_marked', quemNoEvento(linha));
  return { marca: depois, mudou };
}
