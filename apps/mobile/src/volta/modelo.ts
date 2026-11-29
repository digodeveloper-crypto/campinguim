// Regras do checklist da volta (feature 1.8; PRD E1-10 e §10, "Estados do item"; SPEC §3, `return_state`).
// Puro e testado: a tela só desenha o que sai daqui.
//
// - A lista de ida vira lista de conferência: entram os itens que não foram removidos pela pessoa e que
//   não foram marcados "faltou" (P16, P30 D6); o que foi adicionado durante a estadia entra. Item-tarefa
//   ("conferir documentos") entra como tarefa, com "feito" (P30 D6).
// - Três estados exclusivos (PRD §10): não conferido (`unchecked`), conferido (`checked`) e "secar ou
//   lavar em casa". O "secar ou lavar em casa" é um sinal só (P16): a tela grava `dry_at_home`; o
//   `wash_at_home` que vier do banco vale o mesmo.
// - "Conferidos" no progresso são os itens com qualquer estado diferente de não conferido: quem marcou
//   "secar ou lavar em casa" viu o item, e o item não pode ficar como pendente. Pendente é só o `unchecked`.
import type { Catalogo, EstadoDaVolta } from '@campinguim/core';
import { carregarCatalogo } from '@campinguim/core';

import type { Estado } from '../componentes';
import type { ItemGravado } from '../lista/conversao';
import { secoesDaLista } from '../lista/modelo';

/** O estado que a linha mostra: um dos três da volta (DESIGN.md 3.3). */
export type EstadoNaTelaDaVolta = Extract<Estado, 'conferido' | 'naoConferido' | 'secar'>;

/** O item faz parte da conferência: não foi removido e não foi marcado "faltou" (P16). */
export const naConferencia = (i: Pick<ItemGravado, 'removido' | 'estado'>): boolean => !i.removido && !i.estado.missing;

/** Item-tarefa ("conferir documentos"): entra como tarefa, com "feito" (P30 D6). */
export const eItemTarefa = (i: Pick<ItemGravado, 'tarefa'>): boolean => i.tarefa !== null;

/** "Secar ou lavar em casa": um sinal só (P16). */
export const temSinalDeSecar = (estado: EstadoDaVolta): boolean => estado === 'dry_at_home' || estado === 'wash_at_home';

/** Conferido de algum jeito: `checked` ou "secar ou lavar em casa". */
export const estaConferido = (estado: EstadoDaVolta): boolean => estado !== 'unchecked';

export function estadoNaTela(estado: EstadoDaVolta): EstadoNaTelaDaVolta {
  if (temSinalDeSecar(estado)) return 'secar';
  return estado === 'checked' ? 'conferido' : 'naoConferido';
}

/**
 * Toque em "conferido": liga ou desliga. Em item marcado "secar ou lavar em casa", o toque passa a
 * conferido simples (os estados são exclusivos, D2).
 */
export function aposConferido(atual: EstadoDaVolta): EstadoDaVolta {
  return atual === 'checked' ? 'unchecked' : 'checked';
}

/**
 * Toque em "secar ou lavar em casa": liga ou desliga o sinal. Desligar volta a conferido: a pessoa já
 * tinha olhado o item quando marcou o sinal.
 */
export function aposSecar(atual: EstadoDaVolta): EstadoDaVolta {
  return temSinalDeSecar(atual) ? 'checked' : 'dry_at_home';
}

export type Progresso = {
  /** Itens conferidos (conferido ou "secar ou lavar em casa"). */
  conferidos: number;
  total: number;
  faltam: number;
  /** Nada falta (e a lista não está vazia). */
  completo: boolean;
};

function montar(conferidos: number, total: number): Progresso {
  return { conferidos, total, faltam: total - conferidos, completo: total > 0 && conferidos === total };
}

/** A conferência de uma lista de itens (já filtrada ou não): conferidos sobre os que fazem parte dela. */
export function progressoDaVolta(itens: readonly ItemGravado[]): Progresso {
  const daConferencia = itens.filter(naConferencia);
  return montar(daConferencia.filter((i) => estaConferido(i.estado.returnState)).length, daConferencia.length);
}

/** Quantos itens ficaram sem conferir (o `unchecked_count` do evento, sem o teto). */
export function contarNaoConferidos(itens: readonly ItemGravado[]): number {
  return itens.filter((i) => naConferencia(i) && !estaConferido(i.estado.returnState)).length;
}

/** Quantos itens estão com "secar ou lavar em casa". */
export function contarParaSecar(itens: readonly ItemGravado[]): number {
  return itens.filter((i) => naConferencia(i) && temSinalDeSecar(i.estado.returnState)).length;
}

export type SecaoDaVolta = {
  categoria: string;
  nome: string;
  itens: ItemGravado[];
  /** Conferidos na categoria (o "x de y conferidos" do cabeçalho). */
  conferidos: number;
};

/** Os itens que se conferem, por categoria, na ordem da lista; o item-tarefa não entra aqui, vai para `tarefasDosItens`. */
export function secoesDaVolta(itens: readonly ItemGravado[], catalogo: Catalogo = carregarCatalogo()): SecaoDaVolta[] {
  const daConferencia = itens.filter((i) => naConferencia(i) && !eItemTarefa(i));
  return secoesDaLista(daConferencia, catalogo).map((s) => ({
    categoria: s.categoria,
    nome: s.nome,
    itens: s.itens,
    conferidos: s.itens.filter((i) => estaConferido(i.estado.returnState)).length,
  }));
}

/** Itens-tarefa, na ordem da lista: aparecem como tarefa, com "feito" (P30 D6). */
export function tarefasDosItens(itens: readonly ItemGravado[], catalogo: Catalogo = carregarCatalogo()): ItemGravado[] {
  const daConferencia = itens.filter((i) => naConferencia(i) && eItemTarefa(i));
  return secoesDaLista(daConferencia, catalogo).flatMap((s) => s.itens);
}

/** O item com o estado novo na memória da tela (não muda a entrada). */
export function comEstadoNovo(itens: readonly ItemGravado[], itemId: string, novo: EstadoDaVolta): ItemGravado[] {
  return itens.map((i) => (i.id === itemId ? { ...i, estado: { ...i.estado, returnState: novo } } : i));
}

export type TarefaDaVolta = { key: string; texto: string; feito: boolean };

/**
 * As tarefas da volta do catálogo (`tarefas.json`, bloco `volta`; P16: o texto vem do catálogo), com o
 * "feito" gravado em `tarefa_da_viagem` (1.2). As quatro de desmontagem têm "feito"; as duas "em casa"
 * (`emCasa`) são avisos para depois e ficam separadas, como no protótipo (tela 8).
 */
export function tarefasDaVolta(feitas: ReadonlySet<string>, catalogo: Catalogo = carregarCatalogo()): { desmontagem: TarefaDaVolta[]; emCasa: TarefaDaVolta[] } {
  const todas = catalogo.tarefas.volta.map((t) => ({ key: t.key, texto: t.texto, feito: feitas.has(t.key), emCasa: t.emCasa }));
  const sem = ({ emCasa: _emCasa, ...t }: (typeof todas)[number]): TarefaDaVolta => t;
  return { desmontagem: todas.filter((t) => !t.emCasa).map(sem), emCasa: todas.filter((t) => t.emCasa).map(sem) };
}
