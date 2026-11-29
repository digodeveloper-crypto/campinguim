// O checklist da volta no aparelho (feature 1.8; PRD E1-10; SPEC §3, §7, §10, §12). Lê e grava pela
// camada da B4, sem rede (SPEC §4). A regra de cada toque é de `modelo.ts`; aqui só se lê, grava e mede.
//
// Onde fica cada coisa:
//   - estado de cada item: `trip_item.return_state` (`alterarItem`), que sincroniza na 2.2;
//   - "feito" das tarefas de desmontagem: `tarefa_da_viagem` (1.2, `marcarTarefa`), só local (D3, P10);
//   - estado da viagem: `trip.status` passa de `traveling` a `returning` ao abrir o checklist (P6);
//   - o dia em que a volta abriu e a conclusão: `estado_local` (só do aparelho, não sincroniza), com a
//     chave `volta_aberta:<trip_id>` (data local `YYYY-MM-DD`) e `volta_concluida:<trip_id>` (instante).
//     Não há coluna de "volta concluída" na SPEC §3; a 1.9 lê daqui (`voltaConcluida`).
import { carregarCatalogo, type Catalogo, type EstadoDaVolta } from '@campinguim/core';

import type { ContextoDeAcesso } from '../dados/acesso/contexto';
import { alterarItem, obterItem } from '../dados/acesso/itens';
import { gravarEstado, lerEstado } from '../dados/acesso/local';
import { alterarViagem, obterViagem, type Viagem } from '../dados/acesso/viagens';
import type { ItemGravado } from '../lista/conversao';
import { lerItens } from '../lista/gravar';
import { marcarTarefa, tarefasFeitas } from '../lista/tarefas';
import type { Medicao } from '../medicao';
import type { SituacaoDaVolta } from '../lembretes/regras';
import { aposConferido, aposSecar, contarNaoConferidos, temSinalDeSecar } from './modelo';

export const chaveDaAbertura = (tripId: string): string => `volta_aberta:${tripId}`;
export const chaveDaConclusao = (tripId: string): string => `volta_concluida:${tripId}`;

/** Teto das contagens do evento (B6: inteiro de 0 a 9999). */
const TETO_DA_CONTAGEM = 9999;

/** A data local do instante (`YYYY-MM-DD`), pelo calendário do aparelho. */
export function dataLocalDe(instante: number): string {
  const d = new Date(instante);
  const dois = (n: number) => String(n).padStart(2, '0');
  return `${String(d.getFullYear())}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}`;
}

export class ViagemDaVoltaNaoEncontrada extends Error {
  override name = 'ViagemDaVoltaNaoEncontrada';
}

export type DadosDaVolta = {
  viagem: Viagem;
  /** Todos os itens gravados da viagem (a tela filtra pela regra de `modelo.ts`). */
  itens: ItemGravado[];
  /** Chaves das tarefas feitas (`tarefa_da_viagem`). */
  feitas: ReadonlySet<string>;
  concluida: boolean;
};

/** A volta da viagem como a tela mostra. Viagem que não existe: nulo. */
export async function lerVolta(ctx: ContextoDeAcesso, tripId: string, catalogo: Catalogo = carregarCatalogo()): Promise<DadosDaVolta | null> {
  const viagem = await obterViagem(ctx, tripId);
  if (!viagem) return null;
  const [itens, feitas, concluida] = await Promise.all([lerItens(ctx, tripId, catalogo), tarefasFeitas(ctx, tripId), voltaConcluida(ctx, tripId)]);
  return { viagem, itens, feitas, concluida };
}

/** A pessoa concluiu o checklist da volta (a 1.9 lê daqui). */
export async function voltaConcluida(ctx: ContextoDeAcesso, tripId: string): Promise<boolean> {
  return (await lerEstado(ctx, chaveDaConclusao(tripId))) !== null;
}

/** Grava o dia da volta uma vez, na primeira vez que a volta precisa dele (abrir ou marcar "secar"). */
async function garantirDiaDaAbertura(ctx: ContextoDeAcesso, tripId: string, agora: number): Promise<string> {
  const gravado = await lerEstado(ctx, chaveDaAbertura(tripId));
  if (gravado) return gravado;
  const hoje = dataLocalDe(agora);
  await gravarEstado(ctx, chaveDaAbertura(tripId), hoje);
  return hoje;
}

export type ResultadoDaAbertura = {
  /** A viagem passou de `traveling` a `returning` agora. */
  mudouDeEstado: boolean;
  /** O dia local em que a volta abriu pela primeira vez. */
  abertaEm: string | null;
};

/**
 * A tela da volta abre (P6): a viagem em `traveling` passa a `returning`, e o dia em que a volta abriu
 * fica gravado (é o dia da volta quando a viagem não tem data ou já passou do fim). Em qualquer outro
 * estado, não muda o estado: a volta só se abre depois da saída confirmada (P16).
 */
export async function abrirVolta(ctx: ContextoDeAcesso, tripId: string, agora: () => number = Date.now): Promise<ResultadoDaAbertura> {
  const viagem = await obterViagem(ctx, tripId);
  if (!viagem) throw new ViagemDaVoltaNaoEncontrada(`viagem ${tripId}`);
  const aberta = viagem.status === 'traveling' || viagem.status === 'returning';
  if (!aberta) return { mudouDeEstado: false, abertaEm: await lerEstado(ctx, chaveDaAbertura(tripId)) };
  const abertaEm = await garantirDiaDaAbertura(ctx, tripId, agora());
  const mudouDeEstado = viagem.status === 'traveling' ? await alterarViagem(ctx, tripId, { status: 'returning' }) : false;
  return { mudouDeEstado, abertaEm };
}

export type ResultadoDoToque = {
  /** O estado que ficou gravado; nulo se o item não existe, foi removido ou não faz parte da conferência. */
  estado: EstadoDaVolta | null;
  /** Algum item passou a ter ou deixou de ter "secar ou lavar em casa" (os avisos precisam reavaliar). */
  mudouOSinalDeSecar: boolean;
};

async function gravarEstadoDoItem(
  ctx: ContextoDeAcesso,
  itemId: string,
  proximo: (atual: EstadoDaVolta) => EstadoDaVolta,
  agora: () => number,
): Promise<ResultadoDoToque> {
  const linha = await obterItem(ctx, itemId);
  if (!linha || linha.removed === 1 || linha.missing === 1) return { estado: null, mudouOSinalDeSecar: false };
  const antes = (linha.return_state as EstadoDaVolta | null) ?? 'unchecked';
  const depois = proximo(antes);
  if (depois === antes) return { estado: antes, mudouOSinalDeSecar: false };
  // O dia da volta precisa estar gravado antes do primeiro sinal: o aviso "já secou?" nasce dele.
  if (temSinalDeSecar(depois) && linha.trip_id) await garantirDiaDaAbertura(ctx, linha.trip_id, agora());
  await alterarItem(ctx, itemId, { return_state: depois });
  return { estado: depois, mudouOSinalDeSecar: temSinalDeSecar(antes) !== temSinalDeSecar(depois) };
}

/** Toque em "conferido" (ou em "feito" de um item-tarefa). */
export function tocarEmConferido(ctx: ContextoDeAcesso, itemId: string, agora: () => number = Date.now): Promise<ResultadoDoToque> {
  return gravarEstadoDoItem(ctx, itemId, aposConferido, agora);
}

/** Toque em "secar ou lavar em casa". */
export function tocarEmSecar(ctx: ContextoDeAcesso, itemId: string, agora: () => number = Date.now): Promise<ResultadoDoToque> {
  return gravarEstadoDoItem(ctx, itemId, aposSecar, agora);
}

/** "Feito" numa tarefa da volta (a mesma tabela das tarefas de véspera, 1.2). */
export function marcarTarefaDaVolta(ctx: ContextoDeAcesso, tripId: string, key: string, feito: boolean): Promise<boolean> {
  return marcarTarefa(ctx, tripId, key, feito);
}

export type ResultadoDaConclusao = {
  /** Itens que ficaram sem conferir quando a volta foi concluída. */
  naoConferidos: number;
  /** A primeira conclusão desta viagem: só ela registra o evento. */
  primeiraVez: boolean;
};

/**
 * Concluir a volta (P16: permitido com itens não conferidos; a tela avisa antes). Grava a conclusão e
 * registra `return_checklist_done` com `unchecked_count` (B6), uma vez por viagem. Não muda o estado da
 * viagem: ela já está em `returning` desde que o checklist abriu, e fecha na 1.9 (P6).
 */
export async function concluirVolta(ctx: ContextoDeAcesso, tripId: string, medicao?: Medicao): Promise<ResultadoDaConclusao> {
  const itens = await lerItens(ctx, tripId);
  const naoConferidos = contarNaoConferidos(itens);
  if (await voltaConcluida(ctx, tripId)) return { naoConferidos, primeiraVez: false };
  await gravarEstado(ctx, chaveDaConclusao(tripId), ctx.agora());
  // `registrar` nunca lança erro (B6).
  await medicao?.registrar('return_checklist_done', { unchecked_count: Math.min(naoConferidos, TETO_DA_CONTAGEM) });
  return { naoConferidos, primeiraVez: true };
}

/**
 * O que o motor dos lembretes precisa da volta (`lembretes/motor.ts`): se foi concluída, o dia da volta
 * e quantos itens têm "secar ou lavar em casa". O dia da volta é o último dos dois, o fim da viagem e o
 * dia em que o checklist abriu: abrir antes do fim não adianta o aviso, e abrir depois do fim (ou numa
 * viagem sem data) conta a partir da abertura. Sem abertura, não há dia da volta.
 */
export async function situacaoDaVolta(ctx: ContextoDeAcesso, viagem: Pick<Viagem, 'id' | 'end_date' | 'status'>): Promise<SituacaoDaVolta> {
  const [aberta, concluidaGravada, secar] = await Promise.all([
    lerEstado(ctx, chaveDaAbertura(viagem.id)),
    voltaConcluida(ctx, viagem.id),
    ctx.db.getOptional<{ n: number }>(
      `select count(*) as n from trip_item
        where trip_id = ? and deleted_at is null and removed = 0 and missing = 0 and return_state in ('dry_at_home', 'wash_at_home')`,
      [viagem.id],
    ),
  ]);
  const diaDaVolta = aberta ? (viagem.end_date && viagem.end_date > aberta ? viagem.end_date : aberta) : null;
  return { concluida: concluidaGravada || viagem.status === 'closed', diaDaVolta, itensParaSecar: secar?.n ?? 0 };
}
