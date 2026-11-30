// "Em casa": o que sobrou e o que faltou (feature 1.9; PRD E1-11 e §10 "Pós-viagem: sobrou, faltou";
// SPEC §7, etapa 1, item 9; protótipo Rumo, tela 9, passo 1; decisões P6, P17, P40 D1, D3 e D4).
// Regra pura (o que perguntar, a resposta de cada item, o próximo toque) e gravação pela camada da B4,
// sem rede (SPEC §4).
//
// - Quem é perguntado (P17): os consumíveis que estavam na lista (os itens com `consumivel` no catálogo:
//   água, gás, gelo, carvão, sacos de lixo, papel higiênico, papel-toalha, fraldas, lenços e ração), sem os
//   removidos. Mais os itens que a pessoa marcou "faltou" na estadia (1.7), que aparecem já respondidos
//   "faltou" e podem mudar (P40 D3), mesmo quando não são consumíveis.
// - Todos num passo só, como no protótipo (P17; a SPEC §7 diz "uma pergunta por tela": divergência em
//   `docs/MUDANCAS.md`).
// - "Sobrou" e "faltou" são excludentes por item (P40 D3); tocar de novo na resposta escolhida desmarca.
//   Cada toque grava na hora: sair no meio e voltar guarda o que foi respondido (SPEC §7: "pode sair a
//   qualquer momento").
// - Concluir fecha a viagem (`returning` → `closed`, P6, P40 D4). Sair no meio deixa em `returning`, e a
//   viagem só entra no histórico do aprendizado depois de fechada.
// - Medição (B6): `leftover_marked` e `missing_marked` quando a marca liga (nunca ao desligar), com
//   `catalog_key` ou, no item escrito à mão, `is_custom: true` (P20); nunca o nome.
import { carregarCatalogo, type Catalogo } from '@campinguim/core';

import type { ContextoDeAcesso } from '../dados/acesso/contexto';
import { alterarItem, obterItem } from '../dados/acesso/itens';
import { alterarViagem, obterViagem, type Viagem } from '../dados/acesso/viagens';
import type { ItemGravado } from '../lista/conversao';
import { propriedadesDoItem } from '../lista/edicao/operacoes';
import { lerItens } from '../lista/gravar';
import { secoesDaLista } from '../lista/modelo';
import type { Medicao } from '../medicao';
import { voltaConcluida } from '../volta/estado';

export type Resposta = 'sobrou' | 'faltou';

/** A resposta gravada do item. Os dois ligados (dado de fora da regra) leem como "faltou". */
export function respostaDoItem(item: Pick<ItemGravado, 'estado'>): Resposta | null {
  if (item.estado.missing) return 'faltou';
  if (item.estado.leftover) return 'sobrou';
  return null;
}

/** O toque numa opção: escolhe; tocar de novo na escolhida desmarca (protótipo Rumo, tela 9). */
export function respostaDepoisDoToque(atual: Resposta | null, tocada: Resposta): Resposta | null {
  return atual === tocada ? null : tocada;
}

export function ehConsumivel(item: Pick<ItemGravado, 'catalogKey'>, catalogo: Catalogo = carregarCatalogo()): boolean {
  return item.catalogKey !== null && catalogo.porChave.get(item.catalogKey)?.consumivel === true;
}

/**
 * Os itens perguntados em Em casa, na ordem da lista (categoria e catálogo): os consumíveis não
 * removidos e os itens com "faltou" da estadia (P17, P40 D3).
 */
export function itensDeEmCasa(itens: readonly ItemGravado[], catalogo: Catalogo = carregarCatalogo()): ItemGravado[] {
  return secoesDaLista(itens, catalogo)
    .flatMap((s) => s.itens)
    .filter((i) => ehConsumivel(i, catalogo) || i.estado.missing);
}

/** Em casa abre depois do checklist da volta concluído (P33) e mostra o fim depois de fechada. */
export type SituacaoDeEmCasa = 'antesDaVolta' | 'aberta' | 'fechada';

export function situacaoDeEmCasa(status: Viagem['status'], volta: boolean): SituacaoDeEmCasa {
  if (status === 'closed') return 'fechada';
  return status === 'returning' && volta ? 'aberta' : 'antesDaVolta';
}

export type DadosDeEmCasa = { viagem: Viagem; itens: ItemGravado[]; situacao: SituacaoDeEmCasa };

export async function lerEmCasa(ctx: ContextoDeAcesso, tripId: string, catalogo: Catalogo = carregarCatalogo()): Promise<DadosDeEmCasa | null> {
  const viagem = await obterViagem(ctx, tripId);
  if (!viagem) return null;
  const [itens, volta] = await Promise.all([lerItens(ctx, tripId, catalogo), voltaConcluida(ctx, tripId)]);
  return { viagem, itens: itensDeEmCasa(itens, catalogo), situacao: situacaoDeEmCasa(viagem.status, volta) };
}

/** A ação principal da Lista em `returning` (P33): "Em casa" depois da volta concluída. */
export async function emCasaDisponivel(ctx: ContextoDeAcesso, viagem: Pick<Viagem, 'id' | 'status'>): Promise<boolean> {
  return viagem.status === 'returning' && (await voltaConcluida(ctx, viagem.id));
}

/**
 * Grava a resposta de um item (nula: sem resposta). "Sobrou" desliga "faltou" e o contrário (P40 D3).
 * Devolve falso se o item não existe ou nada mudou.
 */
export async function responder(ctx: ContextoDeAcesso, itemId: string, resposta: Resposta | null, medicao?: Medicao): Promise<boolean> {
  const linha = await obterItem(ctx, itemId);
  if (!linha) return false;
  const missing = resposta === 'faltou';
  const leftover = resposta === 'sobrou';
  const mudou = await alterarItem(ctx, itemId, { missing, leftover });
  // `registrar` nunca lança erro (B6). Só a marca que liga conta.
  if (missing && linha.missing !== 1) await medicao?.registrar('missing_marked', propriedadesDoItem(linha.catalog_key));
  if (leftover && linha.leftover !== 1) await medicao?.registrar('leftover_marked', propriedadesDoItem(linha.catalog_key));
  return mudou;
}

/**
 * Conclui Em casa: a viagem fecha (`returning` → `closed`, P6) e passa a contar no aprendizado. Em outro
 * estado não muda nada. Devolve se fechou agora.
 */
export async function concluirEmCasa(ctx: ContextoDeAcesso, tripId: string): Promise<boolean> {
  const viagem = await obterViagem(ctx, tripId);
  if (!viagem || viagem.status !== 'returning') return false;
  return alterarViagem(ctx, tripId, { status: 'closed' });
}
