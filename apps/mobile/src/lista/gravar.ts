// Gerar e recalcular a lista e gravar no aparelho (feature 1.2; PRD E1-02, E1-03, NF-04; SPEC, seção 5,
// "Recálculo"; seção 9, casos L1 a L8). O motor da B3 decide o que entra; aqui só se lê a viagem,
// chama o motor e grava a diferença pela camada da B4. Tudo no aparelho, sem rede (SPEC, seção 4).
//
// - Gerar: a lista inteira numa transação (`inserirItens`); a viagem passa de `planning` a `packing`
//   (decisão P6). Registra `list_generated` com `items_added` = total e `items_removed` = 0.
// - Recalcular: só itens `generated` mudam. Os que entram viram linhas novas; os que saem são
//   apagados com `deleted_at` (decisão P7), sem virar "removido pela pessoa"; as quantidades mudam
//   onde a pessoa não editou. Removidos, manuais e quantidades editadas ficam (L5, L6, L7).
//   Registra `list_generated` com o que entrou e saiu.
//
// Gravar a lista e mudar o estado são duas transações da B4. Se a segunda falhar, a próxima abertura
// acha a viagem em `planning` com itens e só muda o estado (`garantirLista`); o recálculo também
// converge: rodar de novo com as mesmas respostas não muda mais nada.
import { aplicarAprendizado, carregarCatalogo, gerarLista, recalcularLista, type Catalogo, type ItemDaLista } from '@campinguim/core';

import { historicoDoAparelho } from '../aprendizado/historico';
import type { ContextoDeAcesso } from '../dados/acesso/contexto';
import { alterarItem, apagarItens, inserirItens, listarItens } from '../dados/acesso/itens';
import { alterarViagem } from '../dados/acesso/viagens';
import type { Medicao } from '../medicao';
import { deLinha, paraNovoItem, type ItemGravado } from './conversao';
import { lerViagemParaLista } from './entrada';

export type OpcoesDaLista = {
  /** Registro de eventos; sem ele, grava sem medir (a medição nunca impede a gravação). */
  medicao?: Medicao | undefined;
  catalogo?: Catalogo | undefined;
};

export class ViagemNaoEncontrada extends Error {
  override name = 'ViagemNaoEncontrada';
}

/** Teto das contagens do evento (B6: inteiro de 0 a 9999). */
const contagem = (n: number) => Math.min(n, 9999);

async function medir(opcoes: OpcoesDaLista, entraram: number, sairam: number) {
  // `registrar` nunca lança erro (B6).
  await opcoes.medicao?.registrar('list_generated', { items_added: contagem(entraram), items_removed: contagem(sairam) });
}

async function lerOuFalhar(ctx: ContextoDeAcesso, tripId: string) {
  const lida = await lerViagemParaLista(ctx, tripId);
  if (!lida) throw new ViagemNaoEncontrada(`viagem ${tripId}`);
  return lida;
}

/** Itens gravados da viagem (inclusive os removidos pela pessoa), como itens do motor. */
export async function lerItens(ctx: ContextoDeAcesso, tripId: string, catalogo: Catalogo = carregarCatalogo()): Promise<ItemGravado[]> {
  const { entrada } = await lerOuFalhar(ctx, tripId);
  const linhas = await listarItens(ctx, tripId, { incluirRemovidos: true });
  return linhas.map((l) => deLinha(l, catalogo, entrada));
}

export type ResultadoDaGeracao = { gerada: boolean; itens: number };

/**
 * Gera a lista da viagem e grava (E1-02, E1-03), com o aprendizado das viagens anteriores (E1-11). Só
 * para viagem sem itens; a viagem passa a `packing` (P6). Devolve quantos itens entraram.
 */
export async function gerarEGravar(ctx: ContextoDeAcesso, tripId: string, opcoes: OpcoesDaLista = {}): Promise<ResultadoDaGeracao> {
  const catalogo = opcoes.catalogo ?? carregarCatalogo();
  const { entrada, familias } = await lerOuFalhar(ctx, tripId);
  // Aprendizado das viagens anteriores deste aparelho (1.9; E1-11, P40 D6): o que faltou entra e o que
  // sobrou em viagens seguidas vem reduzido, com a marca na linha para a pessoa ver e desfazer.
  const historico = await historicoDoAparelho(ctx, familias, { excluir: tripId, catalogo });
  const { lista } = aplicarAprendizado(gerarLista(entrada, catalogo), historico, catalogo);
  await inserirItens(ctx, tripId, lista.map(paraNovoItem));
  await alterarViagem(ctx, tripId, { status: 'packing' });
  await medir(opcoes, lista.length, 0);
  return { gerada: true, itens: lista.length };
}

/**
 * A lista existe quando a tela abre (E1-01: "na primeira abertura, a lista aparece sem pedir conta").
 * Viagem em `planning`: gera (sem itens) ou só passa a `packing` (itens já gravados). Nos outros
 * estados, não faz nada.
 */
export async function garantirLista(ctx: ContextoDeAcesso, tripId: string, opcoes: OpcoesDaLista = {}): Promise<ResultadoDaGeracao> {
  const { viagem } = await lerOuFalhar(ctx, tripId);
  if (viagem.status !== 'planning') return { gerada: false, itens: 0 };
  const existentes = await listarItens(ctx, tripId, { incluirRemovidos: true });
  if (existentes.length === 0) return gerarEGravar(ctx, tripId, opcoes);
  await alterarViagem(ctx, tripId, { status: 'packing' });
  return { gerada: false, itens: existentes.length };
}

export type ResultadoDoRecalculoGravado = {
  entraram: ItemDaLista[];
  sairam: ItemDaLista[];
  /** Itens cuja quantidade mudou (gás, água, gelo...), com o antes e o depois. */
  quantidadesAlteradas: { ref: string; de: number | null; para: number | null }[];
};

/**
 * Recalcula a lista com as respostas gravadas da viagem e grava a diferença (E1-02: "mostra quantos
 * itens entraram e saíram"; E1-03: "as quantidades mudam ao alterar pessoas ou noites").
 */
export async function recalcularEGravar(ctx: ContextoDeAcesso, tripId: string, opcoes: OpcoesDaLista = {}): Promise<ResultadoDoRecalculoGravado> {
  const catalogo = opcoes.catalogo ?? carregarCatalogo();
  const { entrada } = await lerOuFalhar(ctx, tripId);
  const atuais = (await listarItens(ctx, tripId, { incluirRemovidos: true })).map((l) => deLinha(l, catalogo, entrada));
  const idPorRef = new Map(atuais.map((i) => [i.ref, i.id]));
  const r = recalcularLista(atuais, entrada, catalogo);

  if (r.entraram.length > 0) await inserirItens(ctx, tripId, r.entraram.map(paraNovoItem));
  await apagarItens(ctx, r.sairam.flatMap((i) => idPorRef.get(i.ref) ?? []));

  // Itens que ficaram: grava o que o recálculo mudou (só onde a pessoa não editou; o motor já decide).
  const entrou = new Set(r.entraram.map((i) => i.ref));
  const antes = new Map(atuais.map((i) => [i.ref, i]));
  for (const novo of r.lista) {
    const id = idPorRef.get(novo.ref);
    const velho = antes.get(novo.ref);
    if (!id || !velho || entrou.has(novo.ref) || novo.origem !== 'generated') continue;
    const mudouDetalhe = (velho.detalhe?.qty ?? null) !== (novo.detalhe?.qty ?? null) || (velho.detalhe?.unidade ?? null) !== (novo.detalhe?.unidade ?? null);
    const mudouAprendizado = velho.aprendizado?.tipo === 'reduzido' && novo.aprendizado?.tipo === 'reduzido' && velho.aprendizado.qtyAnterior !== novo.aprendizado.qtyAnterior;
    if (velho.qty === novo.qty && velho.porPessoa === novo.porPessoa && !mudouDetalhe && !mudouAprendizado) continue;
    const paraLinha = paraNovoItem(novo);
    await alterarItem(ctx, id, {
      qty: novo.qty,
      qty_per_person: novo.porPessoa,
      detalhe: paraLinha.detalhe ?? null,
      ...(mudouAprendizado ? { aprendizado: paraLinha.aprendizado ?? null } : {}),
    });
  }

  await medir(opcoes, r.entraram.length, r.sairam.length);
  return { entraram: r.entraram, sairam: r.sairam, quantidadesAlteradas: r.quantidadesAlteradas };
}

/** Quantos itens da lista ainda estão "a separar" (gancho da 1.6: lembrete "faltam itens para separar"). */
export async function contarItensASeparar(ctx: ContextoDeAcesso, tripId: string): Promise<number> {
  return (await listarItens(ctx, tripId)).filter((i) => i.pack_state === 'todo').length;
}
