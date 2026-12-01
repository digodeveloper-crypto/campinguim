// Nova viagem a partir da anterior e modelos (feature 1.10; PRD E1-12; SPEC §7, "Nova viagem a partir da
// anterior"; §5, "Aprendizado"; decisões P18 e P44 do piloto). Fora do React, para rodar nos testes do Node.
//
// Repetir a última (um toque no Início):
//   - "a última" é a viagem `closed` mais recente do aparelho (P18, P44 D5; a mesma ordem do histórico do
//     aprendizado, P40 D2); viagem apagada não conta; sem ela, não há o que repetir;
//   - a viagem nova herda as respostas (tipo, noites, pessoas, pets, clima, chuva, destino), os itens
//     manuais, as quantidades editadas e os removidos; NÃO herda datas, nome nem estados (P18): nasce sem
//     data (RET-02), com o nome automático da R2/P23 e `source_trip_id` = a anterior (SPEC §3);
//   - a lista sai de `repetirViagem` (core) com o aprendizado do histórico (E1-11) e já nasce gravada, em
//     `packing` (P6: a lista existe); a pessoa edita depois pela "Editar respostas" (1.2);
//   - medição: `trip_created` com `from_previous` verdadeiro e `trip_repeated` (P44 D4), mais o
//     `list_generated` de toda lista gerada (1.2).
// A viagem original não muda (só é lida).
//
// Modelos (tabela só local `modelo`, P18/P44 D3): salvar a partir da viagem, listar, renomear, apagar e
// criar uma viagem a partir do modelo. Criar de modelo aplica o aprendizado como toda viagem nova (P44 D6)
// e não conta como viagem repetida: `trip_created` com `from_previous` falso, sem `trip_repeated` (P44 D4).
//
// Gravar é feito em passos da B4 (viagem; itens; removidos; estado). Se o app cair no meio, a viagem fica
// em `planning` e a lista abre pelo caminho comum (`garantirLista`, 1.2): nada se perde nem duplica.
import { carregarCatalogo, repetirViagem, type AvisoDeAprendizado, type Catalogo, type ItemDaLista } from '@campinguim/core';

import { historicoDoAparelho, viagensDoHistorico } from '../aprendizado/historico';
import { chaveDoResumo } from '../aprendizado/mudancas';
import type { ContextoDeAcesso } from '../dados/acesso/contexto';
import { inserirItens, listarItens, removerItem } from '../dados/acesso/itens';
import { gravarEstado } from '../dados/acesso/local';
import { apagarModelo, criarModelo, listarModelos, obterModelo, renomearModelo, type Modelo } from '../dados/acesso/modelos';
import { alterarViagem, criarViagem, type Familia, type Viagem } from '../dados/acesso/viagens';
import { deLinha, paraNovoItem, semId } from '../lista/conversao';
import { lerViagemParaLista } from '../lista/entrada';
import type { Medicao } from '../medicao';
import { propriedadesDoEvento, respostasDaViagem, validar, type RespostasDaViagem } from '../viagens/formulario';
import { mapaDeFamilias, trocarFamilias } from './familias';
import { conteudoDaViagem, deColunas, familiaDoModelo, paraColunas, respostasDaViagemDoModelo } from './modelo';

export type OpcoesDaRepeticao = {
  /** Registro de eventos; sem ele, grava sem medir (a medição nunca impede a gravação). */
  medicao?: Medicao | undefined;
  catalogo?: Catalogo | undefined;
};

export type ViagemNova = { tripId: string; avisos: AvisoDeAprendizado[] };

export type ResultadoDaRepeticao = { ok: true; viagem: ViagemNova } | { ok: false; motivo: 'sem_anterior' | 'invalida' };

/** Teto das contagens do evento (B6: inteiro de 0 a 9999). */
const contagem = (n: number) => Math.min(n, 9999);

/** A última viagem: a `closed` mais recente do aparelho (P18). Nula se nenhuma viagem foi concluída. */
export async function ultimaViagemFechada(ctx: ContextoDeAcesso): Promise<Viagem | null> {
  return (await viagensDoHistorico(ctx))[0] ?? null;
}

type Origem = {
  respostas: RespostasDaViagem;
  /** Os itens de origem, com as famílias de `familias`. */
  itens: readonly ItemDaLista[];
  familias: readonly string[];
  sourceTripId: string | null;
};

/** Cria a viagem nova e a lista, como descrito no alto. */
async function criarAPartirDe(ctx: ContextoDeAcesso, origem: Origem, opcoes: OpcoesDaRepeticao): Promise<ViagemNova | null> {
  const catalogo = opcoes.catalogo ?? carregarCatalogo();
  const conferida = validar({ ...origem.respostas, dataDeIda: '' });
  if (!conferida.ok) return null;
  const novaViagem = { ...conferida.viagem, source_trip_id: origem.sourceTripId };
  const { tripId } = await criarViagem(ctx, novaViagem);
  await opcoes.medicao?.registrar('trip_created', propriedadesDoEvento(novaViagem, origem.sourceTripId !== null));
  if (origem.sourceTripId !== null) await opcoes.medicao?.registrar('trip_repeated', {});

  const lida = await lerViagemParaLista(ctx, tripId);
  if (!lida) return null;
  const troca = mapaDeFamilias(
    origem.familias,
    lida.familias.map((f: Familia) => f.id),
  );
  const anterior = origem.itens.map((i) => trocarFamilias(i, troca));
  // Ponto das quantidades aprendidas (E1-11): o histórico do aparelho, da viagem fechada mais recente
  // para trás, com as famílias já trocadas pelas da viagem nova.
  const historico = await historicoDoAparelho(ctx, lida.familias, { excluir: tripId, catalogo });
  const { lista, avisos } = repetirViagem(lida.entrada, anterior, historico, catalogo);

  const ids = await inserirItens(ctx, tripId, lista.map(paraNovoItem));
  // A B4 grava todo item novo como não removido; os removidos herdados são marcados logo em seguida.
  for (const [i, item] of lista.entries()) {
    const id = ids[i];
    if (item.removido && id) await removerItem(ctx, id);
  }
  // A viagem repetida mostra o que mudou na própria tela (`app/viagem/repetir.tsx`): a faixa da 1.9 não se
  // repete na primeira abertura da lista (complemento da P44). Criada de modelo, a lista abre direto e a
  // faixa aparece como em toda viagem nova (P40 D5).
  if (origem.sourceTripId !== null) await gravarEstado(ctx, chaveDoResumo(tripId), ctx.agora());
  await alterarViagem(ctx, tripId, { status: 'packing' });
  await opcoes.medicao?.registrar('list_generated', { items_added: contagem(lista.filter((i) => !i.removido).length), items_removed: 0 });
  return { tripId, avisos };
}

/** Lê uma viagem gravada como origem: respostas, itens (com os removidos) e famílias. */
async function lerOrigem(ctx: ContextoDeAcesso, tripId: string, catalogo: Catalogo): Promise<Omit<Origem, 'sourceTripId'> | null> {
  const lida = await lerViagemParaLista(ctx, tripId);
  if (!lida) return null;
  const linhas = await listarItens(ctx, tripId, { incluirRemovidos: true });
  return {
    respostas: respostasDaViagem(lida.viagem, lida.familias[0] ?? null, lida.pessoas),
    itens: linhas.map((l) => semId(deLinha(l, catalogo, lida.entrada))),
    familias: lida.familias.map((f) => f.id),
  };
}

/** "Repetir a última" (E1-12): um toque cria a viagem nova a partir da última concluída. */
export async function repetirAUltima(ctx: ContextoDeAcesso, opcoes: OpcoesDaRepeticao = {}): Promise<ResultadoDaRepeticao> {
  const catalogo = opcoes.catalogo ?? carregarCatalogo();
  const ultima = await ultimaViagemFechada(ctx);
  if (!ultima) return { ok: false, motivo: 'sem_anterior' };
  const origem = await lerOrigem(ctx, ultima.id, catalogo);
  if (!origem) return { ok: false, motivo: 'sem_anterior' };
  const viagem = await criarAPartirDe(ctx, { ...origem, sourceTripId: ultima.id }, { ...opcoes, catalogo });
  return viagem ? { ok: true, viagem } : { ok: false, motivo: 'invalida' };
}

/** Os itens de uma viagem como itens do motor (sem o `id`), com os removidos; nulo se a viagem não existe. */
export async function itensDaViagem(ctx: ContextoDeAcesso, tripId: string, catalogo: Catalogo = carregarCatalogo()): Promise<ItemDaLista[] | null> {
  const lida = await lerViagemParaLista(ctx, tripId);
  if (!lida) return null;
  return (await listarItens(ctx, tripId, { incluirRemovidos: true })).map((l) => semId(deLinha(l, catalogo, lida.entrada)));
}

// ---- Modelos ----------------------------------------------------------------------------------------

/** Salva a viagem como modelo (respostas sem data e os ajustes da lista). Nulo se a viagem não existe. */
export async function salvarComoModelo(ctx: ContextoDeAcesso, tripId: string, nome: string, catalogo: Catalogo = carregarCatalogo()): Promise<string | null> {
  const origem = await lerOrigem(ctx, tripId, catalogo);
  if (!origem) return null;
  return criarModelo(ctx, { nome, ...paraColunas(conteudoDaViagem(origem.respostas, origem.itens, origem.familias)) });
}

/** Cria a viagem nova a partir de um modelo. `invalida`: o modelo sumiu ou o conteúdo não confere. */
export async function criarDeModelo(ctx: ContextoDeAcesso, modeloId: string, opcoes: OpcoesDaRepeticao = {}): Promise<ResultadoDaRepeticao> {
  const modelo = await obterModelo(ctx, modeloId);
  if (!modelo) return { ok: false, motivo: 'invalida' };
  let conteudo;
  try {
    conteudo = deColunas(modelo);
  } catch {
    return { ok: false, motivo: 'invalida' };
  }
  // Na etapa 1 a viagem tem uma família só: a do modelo vira a nova (outra família cai na primeira).
  const origem: Origem = { respostas: respostasDaViagemDoModelo(conteudo.respostas), itens: conteudo.itens, familias: [familiaDoModelo(0)], sourceTripId: null };
  const viagem = await criarAPartirDe(ctx, origem, opcoes);
  return viagem ? { ok: true, viagem } : { ok: false, motivo: 'invalida' };
}

export { apagarModelo, listarModelos, renomearModelo, type Modelo };
