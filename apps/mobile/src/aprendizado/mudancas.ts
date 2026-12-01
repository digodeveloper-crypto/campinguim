// O que mudou na lista nova pelo aprendizado, e o "desfazer" (feature 1.9; PRD E1-11: "A mudança é
// mostrada ao usuário"; SPEC §5: "O usuário pode desfazer"; decisões P17 e P40 D5 e D7).
//
// A marca fica gravada no item (`learning_kind`, `learning_qty_before`, `learning_percent`), então a lista
// sabe o que mudou sem guardar os avisos do core:
//   - `faltou`: "faltou na última viagem" (o item entrou na lista, ou voltou depois de removido);
//   - `reduzido`: "sobrou da última vez, de 10 para 8" (P40 D7; o texto "sobrou da última vez" é o do
//     catálogo, `alertas.json`, `avisos.sobrou_da_ultima_vez`);
//   - `sinalizado`: "sobrou da última vez" (o item já estava em 1).
// O item que faltou e já estava na lista não muda e não ganha marca (o core não a põe).
//
// Desfazer é o do core (`desfazerAprendizado`): a quantidade reduzida volta e a marca some. No item que
// entrou por "faltou", só a marca some; tirar o item é o "Remover da lista" da tela do item.
//
// A faixa de resumo no alto da lista aparece só na primeira abertura da viagem nova (P40 D5): o app grava
// em `estado_local` (só do aparelho) a chave `aprendizado_mostrado:<trip_id>`.
import { carregarCatalogo, desfazerAprendizado, type Catalogo } from '@campinguim/core';
import { formatarNumero } from '@campinguim/core/formato';

import type { ContextoDeAcesso } from '../dados/acesso/contexto';
import { alterarItem } from '../dados/acesso/itens';
import { gravarEstado, lerEstado } from '../dados/acesso/local';
import type { ItemGravado } from '../lista/conversao';
import { lerItens } from '../lista/gravar';
import { t, textos } from '../textos';

/** "sobrou da última vez", do catálogo (o mesmo texto do aviso do core). */
export function textoSobrou(catalogo: Catalogo = carregarCatalogo()): string {
  return catalogo.alertas.avisos['sobrou_da_ultima_vez'] ?? textos.estados.sobrou;
}

/** A marca do item como aparece na linha; nula se o item não mudou pelo aprendizado. */
export function marcaDoItem(item: Pick<ItemGravado, 'aprendizado' | 'qty'>, catalogo: Catalogo = carregarCatalogo()): string | null {
  const a = item.aprendizado;
  if (!a) return null;
  if (a.tipo === 'faltou') return textos.aprendizado.faltouNaUltima;
  if (a.tipo === 'sinalizado') return textoSobrou(catalogo);
  return t('aprendizado.reduzido', {
    sobrou: textoSobrou(catalogo),
    de: formatarNumero(a.qtyAnterior),
    para: formatarNumero(item.qty ?? a.qtyAnterior),
  });
}

/** A linha da faixa de resumo: o nome do item e a marca ("Lanterna: faltou na última viagem."). */
export function linhaDoResumo(item: Pick<ItemGravado, 'aprendizado' | 'qty' | 'nome'>, catalogo: Catalogo = carregarCatalogo()): string | null {
  const marca = marcaDoItem(item, catalogo);
  return marca === null ? null : t('aprendizado.linha', { nome: item.nome, marca });
}

/** Os itens da lista que mudaram pelo aprendizado (sem os removidos), na ordem recebida. */
export function itensQueMudaram(itens: readonly ItemGravado[]): ItemGravado[] {
  return itens.filter((i) => !i.removido && i.aprendizado !== null);
}

export const chaveDoResumo = (tripId: string): string => `aprendizado_mostrado:${tripId}`;

/**
 * A faixa de resumo abre agora? Só na primeira abertura da lista com mudanças (P40 D5). A primeira
 * pergunta já grava que foi mostrada: a próxima abertura não mostra de novo.
 */
export async function abrirResumo(ctx: ContextoDeAcesso, tripId: string, mudaram: number): Promise<boolean> {
  if (mudaram === 0 || (await lerEstado(ctx, chaveDoResumo(tripId))) !== null) return false;
  await gravarEstado(ctx, chaveDoResumo(tripId), ctx.agora());
  return true;
}

/**
 * Desfaz o aprendizado de um item (SPEC §5; `desfazerAprendizado` do core): a quantidade reduzida volta e
 * a marca some. Devolve falso se o item não existe ou não tem marca.
 */
export async function desfazer(ctx: ContextoDeAcesso, tripId: string, itemId: string, catalogo: Catalogo = carregarCatalogo()): Promise<boolean> {
  const itens = await lerItens(ctx, tripId, catalogo);
  const item = itens.find((i) => i.id === itemId);
  if (!item?.aprendizado) return false;
  const depois = desfazerAprendizado(itens, item.ref).find((i) => i.ref === item.ref);
  if (!depois) return false;
  return alterarItem(ctx, itemId, { qty: depois.qty, aprendizado: null });
}
