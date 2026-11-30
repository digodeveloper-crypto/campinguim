// Regra pura do aviso de saída (feature 1.5; PRD E1-06; decisões P6, P13, P14 e P30 do piloto).
// Sem banco, sem tela: lê os estados que a marcação da 1.4 já define (`pack_state`) e não os reescreve.
//
// "Vou sair" lista o que ainda não está no carro, em dois blocos, e as tarefas da véspera não feitas:
//
//   separados e fora do carro   `set_aside` ("separei"), por categoria
//   não separados               `todo` ("a separar"), por categoria
//   tarefas da véspera          as que ainda não estão "feitas", num grupo próprio
//
// `left_behind_count` (D2 = P30) é o número de itens a separar mais o de separados fora do carro: tudo
// o que não está no carro. Item removido não entra. Item "preciso comprar" entra se não está no carro
// (ele é `todo`). As tarefas contam à parte e não entram no `left_behind_count`.
//
// "Carga fechada" = nenhum item fora do carro; só isso troca o botão para "Confirmar saída" e a pose do
// mascote (D5). Sem pendência nenhuma (nenhum item fora do carro e nenhuma tarefa da véspera por fazer),
// "Vou sair" confirma direto, sem a tela (D4).
import type { SecaoDaLista } from '../modelo';
import type { TarefaDaLista } from '../tarefas';
import { secoesNoEstado, type SecaoDaSaida } from './secoes';

/** O teto de `left_behind_count` no catálogo de eventos (B6): inteiro de 0 a 9999. */
export const TETO_DA_CONTAGEM = 9999;

export type AvisoDeSaida = {
  /** `set_aside`: separados e fora do carro, por categoria. */
  separadosFora: SecaoDaSaida[];
  /** `todo`: ainda não separados, por categoria. */
  naoSeparados: SecaoDaSaida[];
  /** As tarefas da véspera que ainda não estão feitas. */
  tarefas: TarefaDaLista[];
  contagem: {
    separadosFora: number;
    naoSeparados: number;
    /** Tudo o que não está no carro (`separadosFora` + `naoSeparados`): o `left_behind_count`. */
    foraDoCarro: number;
    tarefas: number;
    /** Itens no carro e itens da lista (sem os removidos): o "x de y no carro" da tela. */
    noCarro: number;
    total: number;
  };
  /** Nenhum item fora do carro: o botão vira "Confirmar saída" e a pose do mascote comemora. */
  cargaFechada: boolean;
  /** Nada a avisar (carga fechada e nenhuma tarefa da véspera por fazer): "Vou sair" confirma direto. */
  semPendencia: boolean;
};

function contar(secoes: readonly Pick<SecaoDaLista, 'itens'>[]): number {
  return secoes.reduce((soma, s) => soma + s.itens.length, 0);
}

/** O aviso de saída a partir das categorias da lista e das tarefas da véspera. */
export function montarAviso(secoes: readonly SecaoDaLista[], tarefas: readonly TarefaDaLista[]): AvisoDeSaida {
  const separadosFora = secoesNoEstado(secoes, 'set_aside');
  const naoSeparados = secoesNoEstado(secoes, 'todo');
  const pendentes = tarefas.filter((t) => !t.feito);
  const total = contar(secoes);
  const fora = contar(separadosFora) + contar(naoSeparados);
  const cargaFechada = fora === 0;
  return {
    separadosFora,
    naoSeparados,
    tarefas: pendentes,
    contagem: {
      separadosFora: contar(separadosFora),
      naoSeparados: contar(naoSeparados),
      foraDoCarro: fora,
      tarefas: pendentes.length,
      noCarro: total - fora,
      total,
    },
    cargaFechada,
    semPendencia: cargaFechada && pendentes.length === 0,
  };
}

/** O valor do evento `departure_checked`: itens fora do carro, limitado ao teto do catálogo. */
export function deixadosParaTras(secoes: readonly SecaoDaLista[]): number {
  return Math.min(montarAviso(secoes, []).contagem.foraDoCarro, TETO_DA_CONTAGEM);
}
