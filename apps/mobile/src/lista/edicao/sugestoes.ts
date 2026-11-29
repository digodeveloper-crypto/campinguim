// Busca e sugestões do catálogo na tela "adicionar item" (SPEC, seção 7, "Adicionar item"; PRD E1-04):
// o catálogo inteiro menos o que já está na lista (inclusive o que a pessoa removeu: esse volta pela
// seção "Removidos", não por aqui). A busca ignora acento, caixa e espaço sobrando.
import { carregarCatalogo, type Catalogo, type ItemDaLista } from '@campinguim/core';

import { nomeDaCategoria } from '../modelo';

/** Texto para comparar: sem acento, em minúsculas, espaços únicos. */
export function normalizarBusca(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export type Sugestao = {
  chave: string;
  nome: string;
  categoria: string;
  nomeDaCategoria: string;
  /** Unidade do catálogo (`jogo`, `rolo`...), nula quando o item conta só em unidades. */
  unidade: string | null;
};

/**
 * Itens do catálogo que não estão na lista, na ordem do catálogo, que contêm todas as palavras do
 * termo no nome. Sem termo, todos os que faltam.
 */
export function sugestoesDoCatalogo(
  itensDaLista: readonly Pick<ItemDaLista, 'catalogKey'>[],
  termo: string,
  catalogo: Catalogo = carregarCatalogo(),
): Sugestao[] {
  const naLista = new Set(itensDaLista.flatMap((i) => (i.catalogKey ? [i.catalogKey] : [])));
  const palavras = normalizarBusca(termo).split(' ').filter(Boolean);
  return catalogo.itens
    .filter((item) => !naLista.has(item.key))
    .filter((item) => {
      const nome = normalizarBusca(item.name);
      return palavras.every((p) => nome.includes(p));
    })
    .map((item) => ({
      chave: item.key,
      nome: item.name,
      categoria: item.category,
      nomeDaCategoria: nomeDaCategoria(item.category, catalogo),
      unidade: item.unit,
    }));
}
