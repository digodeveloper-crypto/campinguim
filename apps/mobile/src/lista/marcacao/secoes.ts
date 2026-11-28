// A marcação aplicada às categorias que a tela guarda na memória (feature 1.4). O toque responde na
// hora: a tela troca o estado do item aqui e só depois (e sem esperar) grava no aparelho.
import type { ItemGravado } from '../conversao';
import type { SecaoDaLista } from '../modelo';
import type { MarcaDoItem } from './estados';

export function marcaDoItem(item: Pick<ItemGravado, 'estado'>): MarcaDoItem {
  return { packState: item.estado.packState, needBuy: item.estado.needBuy };
}

/** O item de uma categoria, pelo `id`. */
export function acharItem(secoes: readonly SecaoDaLista[], itemId: string): ItemGravado | null {
  for (const secao of secoes) {
    const item = secao.itens.find((i) => i.id === itemId);
    if (item) return item;
  }
  return null;
}

/** As categorias com a marca nova no item (e o "x de y no carro" da categoria refeito). Não muda a entrada. */
export function comMarcaNova(secoes: readonly SecaoDaLista[], itemId: string, marca: MarcaDoItem): SecaoDaLista[] {
  return secoes.map((secao) => {
    if (!secao.itens.some((i) => i.id === itemId)) return secao;
    const itens = secao.itens.map((i) => (i.id === itemId ? { ...i, estado: { ...i.estado, packState: marca.packState, needBuy: marca.needBuy } } : i));
    return { ...secao, itens, noCarro: itens.filter((i) => i.estado.packState === 'in_car').length };
  });
}
