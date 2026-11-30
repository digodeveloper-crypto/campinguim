// Categorias do aviso de saída (feature 1.5): só os itens de um estado de separação, na ordem da lista.
// O `noCarro` e o `total` da categoria seguem sendo os da categoria inteira (como nos filtros da 1.4):
// o cabeçalho "x de y no carro" da categoria não muda com o recorte.
import type { EstadoDeSeparacao } from '@campinguim/core';

import type { SecaoDaLista } from '../modelo';

export type SecaoDaSaida = SecaoDaLista & { total: number };

/** As categorias com os itens que estão neste estado; categoria sem item neste estado some. */
export function secoesNoEstado(secoes: readonly SecaoDaLista[], estado: EstadoDeSeparacao): SecaoDaSaida[] {
  return secoes
    .map((s) => ({ ...s, itens: s.itens.filter((i) => i.estado.packState === estado), total: s.itens.length }))
    .filter((s) => s.itens.length > 0);
}
