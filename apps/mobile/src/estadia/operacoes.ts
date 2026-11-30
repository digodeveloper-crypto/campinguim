// "Faltou" durante a estadia (PRD E1-09; SPEC, seção 7, "Durante a estadia"; decisões P15 e P35):
// marcar e desmarcar `missing` num item da lista, e anotar o que faltou e nem estava na lista
// reaproveitando o "adicionar item" da 1.3 (`adicionarNaLista`: catálogo ou escrito à mão). Tudo grava
// primeiro no aparelho, sem internet (SPEC, seção 4).
//
// Marcar "faltou" só liga `missing`: não mexe em `pack_state`, `need_buy` nem `qty` (o recálculo e a
// marcação da 1.4 seguem como estão). O item que não estava na lista entra como item manual, que o
// recálculo nunca apaga (L6), e já nasce marcado. Quem lê a marca é a 1.9 (aprendizado) e a 1.8 (fora
// da conferência da volta, P16).
//
// Medição (B6): `missing_marked` quando a pessoa marca (e só então), com `catalog_key` ou, no item
// escrito à mão, `is_custom: true` (P20, P35 D3); nunca o nome. Desmarcar não tem evento.
import type { ContextoDeAcesso } from '../dados/acesso/contexto';
import { alterarItem, listarItens, obterItem, type Item } from '../dados/acesso/itens';
import { obterViagem } from '../dados/acesso/viagens';
import { adicionarNaLista, propriedadesDoItem, type OpcoesDaEdicao } from '../lista/edicao/operacoes';
import { conferirNome } from '../lista/edicao/validacao';
import { textos } from '../textos';
import { faltouDisponivel } from './disponibilidade';

export type OpcoesDoFaltou = OpcoesDaEdicao & {
  /** O relógio, para a disponibilidade por data (os testes fixam o dia). */
  agora?: (() => Date) | undefined;
};

/** Um item que faltou: o que a tela mostra na lista de "faltou". */
export type ItemQueFaltou = { id: string; nome: string; catalogKey: string | null; categoria: string | null };

export type ResultadoDoFaltou = { ok: true; item: ItemQueFaltou; mudou: boolean } | { ok: false; erro: string };

const recusa = (erro: string): ResultadoDoFaltou => ({ ok: false, erro });

const paraItemQueFaltou = (linha: Pick<Item, 'id' | 'name' | 'catalog_key' | 'category'>): ItemQueFaltou => ({
  id: linha.id,
  nome: linha.name ?? '',
  catalogKey: linha.catalog_key,
  categoria: linha.category,
});

async function viagemLiberada(ctx: ContextoDeAcesso, tripId: string, agora: () => Date): Promise<boolean> {
  const viagem = await obterViagem(ctx, tripId);
  return viagem !== null && faltouDisponivel(viagem, agora());
}

async function medir(opcoes: OpcoesDoFaltou, linha: Pick<Item, 'catalog_key'>): Promise<void> {
  await opcoes.medicao?.registrar('missing_marked', propriedadesDoItem(linha.catalog_key));
}

/**
 * Liga "faltou" num item da lista (o do catálogo ou o que a pessoa escreveu). Item removido não se
 * marca (D4: ele não está na lista visível) e fora da data o botão não vale (D2). Marcar de novo o que já
 * está marcado não grava nem mede.
 */
export async function marcarFaltou(ctx: ContextoDeAcesso, itemId: string, opcoes: OpcoesDoFaltou = {}): Promise<ResultadoDoFaltou> {
  const linha = await obterItem(ctx, itemId);
  if (!linha || linha.removed === 1) return recusa(textos.item.naoEncontrado);
  if (!(await viagemLiberada(ctx, linha.trip_id ?? '', opcoes.agora ?? (() => new Date())))) return recusa(textos.estadia.indisponivel);
  const mudou = await alterarItem(ctx, itemId, { missing: true });
  if (mudou) await medir(opcoes, linha);
  return { ok: true, item: paraItemQueFaltou(linha), mudou };
}

/** Tira "faltou" do item. Sempre vale (o que a pessoa anotou sem querer sai a qualquer hora). */
export async function tirarDeFaltou(ctx: ContextoDeAcesso, itemId: string): Promise<ResultadoDoFaltou> {
  const linha = await obterItem(ctx, itemId);
  if (!linha) return recusa(textos.item.naoEncontrado);
  const mudou = await alterarItem(ctx, itemId, { missing: false });
  return { ok: true, item: paraItemQueFaltou(linha), mudou };
}

/** O que a pessoa pediu para anotar e não está na lista: um item do catálogo ou um nome escrito. */
export type NovoQueFaltou = { tipo: 'catalogo'; chave: string } | { tipo: 'livre'; nome: string; categoria: string };

/**
 * Anota "faltou" num item que não estava na lista. Cria o item manual pela mesma função da 1.3
 * (`adicionarNaLista`, quantidade 1: a pessoa pode mudar na tela do item) e o marca. Nome vazio é
 * recusado. O item do catálogo que já está na lista (e não foi removido) só é marcado: não se duplica.
 */
export async function anotarQueFaltou(ctx: ContextoDeAcesso, tripId: string, novo: NovoQueFaltou, opcoes: OpcoesDoFaltou = {}): Promise<ResultadoDoFaltou> {
  const agora = opcoes.agora ?? (() => new Date());
  if (!(await viagemLiberada(ctx, tripId, agora))) return recusa(textos.estadia.indisponivel);

  if (novo.tipo === 'livre') {
    const nome = conferirNome(novo.nome);
    if (!nome.ok) return recusa(nome.erro);
  } else {
    const jaNaLista = (await listarItens(ctx, tripId)).find((i) => i.catalog_key === novo.chave);
    if (jaNaLista) return marcarFaltou(ctx, jaNaLista.id, opcoes);
  }

  const adicionado = await adicionarNaLista(ctx, tripId, { ...novo, qty: 1 }, {
    medicao: opcoes.medicao,
    catalogo: opcoes.catalogo,
    depois: opcoes.depois,
  });
  if (!adicionado.ok) return recusa(adicionado.erro);
  return marcarFaltou(ctx, adicionado.itemId, opcoes);
}

/**
 * Os itens marcados "faltou" da viagem, na ordem em que foram anotados (a hora da última alteração do
 * item, que a marca costuma ser). Item removido não aparece. Lê só do aparelho.
 */
export async function lerQueFaltou(ctx: ContextoDeAcesso, tripId: string): Promise<ItemQueFaltou[]> {
  const linhas = (await listarItens(ctx, tripId)).filter((i) => i.missing === 1);
  linhas.sort((a, b) => (a.updated_at ?? '').localeCompare(b.updated_at ?? '') || a.id.localeCompare(b.id));
  return linhas.map(paraItemQueFaltou);
}
