// Conversão sem perda entre o item do motor (`ItemDaLista`, B3) e a linha gravada (`trip_item`, B4,
// com os campos da B3 em `docs/regras.md`, seção 6). Feature 1.2; usada pela 1.3 (editar), 1.4
// (marcar) e 1.9 e 1.10 (aprendizado e repetição).
//
// O que não é guardado volta do catálogo: o tipo de tarefa e as partes das refeições (cafés,
// almoços, jantares) saem da `catalog_key` e das respostas da viagem (regras.md, seção 6, `qty`).
import {
  variaveisDaFamilia,
  variaveisDoGrupo,
  type Aprendizado as AprendizadoDoMotor,
  type Catalogo,
  type EntradaDaViagem,
  type EstadoDaVolta,
  type EstadoDeSeparacao,
  type ItemDaLista,
  type Origem,
  type TarefaDoItem,
} from '@campinguim/core';

import type { Aprendizado, Item, NovoItem } from '../dados/acesso/itens';
import type { UnidadeDoDetalhe } from '../dados/valores';

/** Item da lista com o `id` da linha gravada ao lado (a tela abre, marca e edita pelo `id`). */
export type ItemGravado = ItemDaLista & { readonly id: string };

function aprendizadoParaLinha(a: AprendizadoDoMotor | null): Aprendizado | null {
  if (!a) return null;
  if (a.tipo === 'faltou') return { kind: 'missing' };
  if (a.tipo === 'sinalizado') return { kind: 'flagged' };
  return { kind: 'reduced', qty_before: a.qtyAnterior, percent: a.percentual, steps: a.reducoes };
}

/** O item do motor como linha nova de `trip_item` (para `inserirItens`). */
export function paraNovoItem(item: ItemDaLista): NovoItem {
  return {
    family_id: item.familiaId,
    catalog_key: item.catalogKey,
    name: item.nome,
    category: item.categoria,
    qty: item.qty,
    unit: item.unidade,
    note: item.nota,
    origin: item.origem,
    depends_on_camping: item.dependeDoCamping,
    item_ref: item.ref,
    qty_edited: item.qtyEditada,
    qty_per_person: item.porPessoa,
    detalhe: item.detalhe ? { qty: item.detalhe.qty, unit: item.detalhe.unidade as UnidadeDoDetalhe } : null,
    aprendizado: aprendizadoParaLinha(item.aprendizado),
  };
}

/** Tarefa do item, refeita pelo catálogo e pelas respostas da viagem (não é gravada). */
export function tarefaDaLinha(linha: Pick<Item, 'catalog_key' | 'family_id'>, catalogo: Catalogo, entrada: EntradaDaViagem): TarefaDoItem | null {
  const doCatalogo = linha.catalog_key ? catalogo.porChave.get(linha.catalog_key) : undefined;
  if (!doCatalogo?.tarefa) return null;
  if (doCatalogo.tarefa.tipo === 'conferir') return { tipo: 'conferir' };
  const familia = entrada.familias.find((f) => f.id === linha.family_id);
  const variaveis = familia ? variaveisDaFamilia(entrada, familia) : variaveisDoGrupo(entrada);
  const partes: Record<string, number> = {};
  for (const [nome, expressao] of Object.entries(doCatalogo.tarefa.partes)) partes[nome] = expressao.avaliar(variaveis) as number;
  return { tipo: 'planejar_refeicoes', partes };
}

function aprendizadoDaLinha(linha: Item): AprendizadoDoMotor | null {
  if (linha.learning_kind === 'missing') return { tipo: 'faltou' };
  if (linha.learning_kind === 'flagged') return { tipo: 'sinalizado' };
  if (linha.learning_kind === 'reduced') {
    return {
      tipo: 'reduzido',
      qtyAnterior: linha.learning_qty_before ?? linha.qty ?? 0,
      percentual: linha.learning_percent ?? 0,
      // `learning_steps` (1.9, P42): a redução acumula; linha sem o valor vale uma.
      reducoes: linha.learning_steps ?? 1,
    };
  }
  return null;
}

/** A linha gravada como item do motor, com o `id` ao lado. */
export function deLinha(linha: Item, catalogo: Catalogo, entrada: EntradaDaViagem): ItemGravado {
  const detalhe = linha.detail_qty !== null && linha.detail_unit !== null ? { qty: linha.detail_qty, unidade: linha.detail_unit } : null;
  return {
    id: linha.id,
    ref: linha.item_ref ?? linha.id,
    catalogKey: linha.catalog_key,
    nome: linha.name ?? '',
    categoria: linha.category ?? '',
    familiaId: linha.family_id,
    qty: linha.qty,
    unidade: linha.unit,
    porPessoa: linha.qty_per_person,
    detalhe,
    tarefa: tarefaDaLinha(linha, catalogo, entrada),
    origem: (linha.origin as Origem | null) ?? 'manual',
    removido: linha.removed === 1,
    qtyEditada: linha.qty_edited === 1,
    dependeDoCamping: linha.depends_on_camping === 1,
    nota: linha.note,
    estado: {
      packState: (linha.pack_state as EstadoDeSeparacao | null) ?? 'todo',
      needBuy: linha.need_buy === 1,
      returnState: (linha.return_state as EstadoDaVolta | null) ?? 'unchecked',
      missing: linha.missing === 1,
      leftover: linha.leftover === 1,
    },
    aprendizado: aprendizadoDaLinha(linha),
  };
}

/** Tira o `id` (para comparar com o que o motor gera). */
export function semId({ id: _id, ...item }: ItemGravado): ItemDaLista {
  return item;
}
