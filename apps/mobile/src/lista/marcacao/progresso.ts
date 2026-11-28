// Progresso da lista (feature 1.4; PRD E1-05; decisões P10 e P13): "x de y no carro", no total e por
// categoria. O total conta os itens que não foram removidos e as tarefas de véspera ("feito", P10);
// "feitos" são os itens no carro mais as tarefas feitas. Item removido fica fora da conta.
// A categoria só tem itens (a tarefa não é de nenhuma categoria).
import type { EstadoDeSeparacao } from '@campinguim/core';

import type { SecaoDaLista } from '../modelo';
import type { TarefaDaLista } from '../tarefas';

export type Progresso = {
  /** Itens no carro mais tarefas feitas. */
  feitos: number;
  /** Itens da lista (sem os removidos) mais tarefas. */
  total: number;
  /** O que falta para o carro. */
  faltam: number;
  /** Nada falta (e a lista não está vazia): "Tudo no carro. Parada 2 concluída." */
  completo: boolean;
};

function montar(feitos: number, total: number): Progresso {
  return { feitos, total, faltam: total - feitos, completo: total > 0 && feitos === total };
}

type Item = { estado: { packState: EstadoDeSeparacao }; removido?: boolean };

/** Progresso da lista inteira: itens no carro e tarefas feitas sobre itens e tarefas. */
export function progressoDaLista(itens: readonly Item[], tarefas: readonly Pick<TarefaDaLista, 'feito'>[]): Progresso {
  const visiveis = itens.filter((i) => !i.removido);
  const noCarro = visiveis.filter((i) => i.estado.packState === 'in_car').length;
  const feitas = tarefas.filter((t) => t.feito).length;
  return montar(noCarro + feitas, visiveis.length + tarefas.length);
}

/** Progresso de uma categoria: itens no carro sobre os itens dela. */
export function progressoDaCategoria(secao: Pick<SecaoDaLista, 'itens'>): Progresso {
  const noCarro = secao.itens.filter((i) => i.estado.packState === 'in_car').length;
  return montar(noCarro, secao.itens.length);
}

/** Todos os itens das categorias (a tela guarda as categorias, não a lista plana). */
export function itensDasSecoes(secoes: readonly Pick<SecaoDaLista, 'itens'>[]) {
  return secoes.flatMap((s) => s.itens);
}
