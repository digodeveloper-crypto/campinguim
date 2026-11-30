// Gravar as edições da lista no aparelho (feature 1.3; PRD E1-04; SPEC, seção 5, "Recálculo"): renomear,
// mudar a quantidade, escrever a nota, remover, restaurar e adicionar item. Tudo grava primeiro no
// banco local (camada de acesso da B4) e funciona sem internet. As regras do que o recálculo preserva
// moram no core (`removerItem`, `editarQuantidade`, `adicionarItemManual`, `recalcularLista`); aqui se
// grava o que elas pedem:
//   - quantidade mudada à mão grava `qty_edited` (L7: o recálculo não mexe mais nela);
//   - removido grava `removed` (L5: não volta por recálculo; restaura-se na seção "Removidos");
//   - item adicionado é `manual` (L6: o recálculo não o toca); o do catálogo guarda a `catalog_key` (P12).
// Eventos de medição (B6): só `item_removed` e `item_added_manual`, com `catalog_key` ou `is_custom`,
// nunca o nome digitado. Renomear, mudar quantidade e anotar não têm evento.
import { adicionarItemManual, carregarCatalogo, type Catalogo } from '@campinguim/core';

import type { ContextoDeAcesso } from '../../dados/acesso/contexto';
import { alterarItem, inserirItens, listarItens, obterItem, removerItem, restaurarItem } from '../../dados/acesso/itens';
import type { Medicao } from '../../medicao';
import { textos } from '../../textos';
import { paraNovoItem } from '../conversao';
import { lerViagemParaLista } from '../entrada';
import { conferirNome, conferirNota, conferirQuantidade } from './validacao';

export type Gravado = { ok: true } | { ok: false; erro: string };

const ok: Gravado = { ok: true };
const recusa = (erro: string): Gravado => ({ ok: false, erro });

/** Propriedades do evento de item: a chave do catálogo, ou `is_custom` no item escrito à mão. */
export function propriedadesDoItem(catalogKey: string | null): { catalog_key: string } | { is_custom: true } {
  return catalogKey ? { catalog_key: catalogKey } : { is_custom: true };
}

export async function renomearItem(ctx: ContextoDeAcesso, itemId: string, texto: string): Promise<Gravado> {
  const nome = conferirNome(texto);
  if (!nome.ok) return recusa(nome.erro);
  if (!(await obterItem(ctx, itemId))) return recusa(textos.item.naoEncontrado);
  await alterarItem(ctx, itemId, { name: nome.valor });
  return ok;
}

/** Muda a quantidade à mão. O valor que não muda não grava nada (e não marca o item como editado). */
export async function mudarQuantidade(ctx: ContextoDeAcesso, itemId: string, valor: number): Promise<Gravado> {
  const qty = conferirQuantidade(valor);
  if (!qty.ok) return recusa(qty.erro);
  const item = await obterItem(ctx, itemId);
  if (!item) return recusa(textos.item.naoEncontrado);
  if (item.qty === null) return recusa(textos.item.erroSemQuantidade);
  if (item.qty === qty.valor) return ok;
  await alterarItem(ctx, itemId, { qty: qty.valor, qty_edited: true });
  return ok;
}

/** Escreve a nota do item; texto em branco apaga a nota. */
export async function mudarNota(ctx: ContextoDeAcesso, itemId: string, texto: string): Promise<Gravado> {
  const nota = conferirNota(texto);
  if (!nota.ok) return recusa(nota.erro);
  if (!(await obterItem(ctx, itemId))) return recusa(textos.item.naoEncontrado);
  await alterarItem(ctx, itemId, { note: nota.valor });
  return ok;
}

export type OpcoesDaEdicao = {
  /** Registro de eventos; sem ele, grava sem medir (a medição nunca impede a gravação). */
  medicao?: Medicao | undefined;
  catalogo?: Catalogo | undefined;
  /**
   * Chamado depois de adicionar, remover ou restaurar (e só quando algo mudou): a tela liga aqui
   * `reavaliarLembretes` (1.6), porque a contagem de itens a separar do aviso de 3 dias mudou (RET-04).
   * Falha daqui nunca desfaz a gravação.
   */
  depois?: (() => void) | undefined;
};

function avisarDepois(opcoes: OpcoesDaEdicao): void {
  try {
    opcoes.depois?.();
  } catch {
    // Os lembretes nunca impedem a edição (como a medição).
  }
}

/** Tira o item da lista (E1-04). Fica guardado e pode voltar por `restaurarNaLista`. */
export async function removerDaLista(ctx: ContextoDeAcesso, itemId: string, opcoes: OpcoesDaEdicao = {}): Promise<Gravado> {
  const item = await obterItem(ctx, itemId);
  if (!item) return recusa(textos.item.naoEncontrado);
  if (item.removed === 1) return ok;
  await removerItem(ctx, itemId);
  await opcoes.medicao?.registrar('item_removed', propriedadesDoItem(item.catalog_key));
  avisarDepois(opcoes);
  return ok;
}

/** Traz de volta um item removido (sem evento: o catálogo da B6 não tem restauração). */
export async function restaurarNaLista(ctx: ContextoDeAcesso, itemId: string, opcoes: OpcoesDaEdicao = {}): Promise<Gravado> {
  const item = await obterItem(ctx, itemId);
  if (!item) return recusa(textos.item.naoEncontrado);
  await restaurarItem(ctx, itemId);
  if (item.removed === 1) avisarDepois(opcoes);
  return ok;
}

/** O que a pessoa escolheu na tela "adicionar item": um item do catálogo ou um nome escrito. */
export type NovoItemDaPessoa =
  | { tipo: 'catalogo'; chave: string; qty: number }
  | { tipo: 'livre'; nome: string; categoria: string; qty: number };

export type ItemAdicionado = { ok: true; itemId: string } | { ok: false; erro: string };

/**
 * Adiciona um item à lista da viagem (E1-04): origem `manual`, que o recálculo nunca apaga nem altera
 * (L6). O do catálogo leva nome, categoria e unidade do catálogo e guarda a chave (P12); o escrito à
 * mão leva o nome digitado e a categoria escolhida entre as do catálogo. Dois itens com o mesmo nome
 * ficam os dois: o app nunca junta sozinho (SPEC, seção 4). Reaproveitado pelo "faltou" (1.7) e pelo
 * aprendizado (1.9).
 */
export async function adicionarNaLista(
  ctx: ContextoDeAcesso,
  tripId: string,
  novo: NovoItemDaPessoa,
  opcoes: OpcoesDaEdicao = {},
): Promise<ItemAdicionado> {
  const catalogo = opcoes.catalogo ?? carregarCatalogo();
  const qty = conferirQuantidade(novo.qty);
  if (!qty.ok) return { ok: false, erro: qty.erro };
  const lida = await lerViagemParaLista(ctx, tripId);
  if (!lida) return { ok: false, erro: textos.viagem.naoEncontrada };
  const familia = lida.familias[0] ?? null;

  let nome: string;
  let categoria: string;
  let unidade: string | null = null;
  let familiaId: string | null = familia?.id ?? null;
  let catalogKey: string | null = null;
  if (novo.tipo === 'catalogo') {
    const doCatalogo = catalogo.porChave.get(novo.chave);
    if (!doCatalogo) return { ok: false, erro: textos.adicionarItem.erroEscolha };
    const jaNaLista = (await listarItens(ctx, tripId, { incluirRemovidos: true })).some((i) => i.catalog_key === novo.chave);
    if (jaNaLista) return { ok: false, erro: textos.adicionarItem.jaNaLista };
    nome = doCatalogo.name;
    categoria = doCatalogo.category;
    unidade = doCatalogo.unit;
    catalogKey = doCatalogo.key;
    // Como a referência do gerado: o item de escopo grupo é do grupo, os outros da família.
    if (doCatalogo.scope === 'grupo') familiaId = null;
  } else {
    const nomeConferido = conferirNome(novo.nome);
    if (!nomeConferido.ok) return { ok: false, erro: nomeConferido.erro };
    if (!catalogo.categorias.some((c) => c.key === novo.categoria)) return { ok: false, erro: textos.adicionarItem.erroCategoria };
    nome = nomeConferido.valor;
    categoria = novo.categoria;
  }

  // A regra do core confere de novo (nome, quantidade) e monta o item manual; a referência é o próprio
  // `id` da linha (sem `item_ref`, `inserirItens` usa o `id`).
  const [manual] = adicionarItemManual([], { ref: 'novo', nome, categoria, familiaId, qty: qty.valor, unidade, catalogKey });
  if (!manual) throw new Error('adicionarItemManual não devolveu o item');
  const { item_ref: _referencia, ...linha } = paraNovoItem(manual);
  const [itemId] = await inserirItens(ctx, tripId, [linha]);
  if (!itemId) throw new Error('o item não foi gravado');
  await opcoes.medicao?.registrar('item_added_manual', propriedadesDoItem(catalogKey));
  avisarDepois(opcoes);
  return { ok: true, itemId };
}
