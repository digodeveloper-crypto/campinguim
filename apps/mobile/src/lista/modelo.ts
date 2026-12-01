// Modelo da tela Lista (feature 1.2; protótipo Rumo, tela 4; SPEC, seção 7, "Lista"): a lista
// agrupada por categoria e o texto de cada quantidade. Puro e testado; a tela só desenha.
//
// - Categorias na ordem do catálogo; categoria sem item não aparece (E1-02). O nome vem do arquivo de
//   textos (`categorias.*`, as 11 chaves do catálogo; decisão P8).
// - Itens na ordem do catálogo; os escritos à mão (sem chave do catálogo, 1.3) no fim da categoria.
// - Quantidade no formato de `design/prototipos/direcao/telas.md`, seção 3: "2 sacos de 5 kg",
//   "36 L em 8 galões de 5 L", "12 (3 por pessoa)", "tarefa: conferir". As unidades vêm de `unidades`
//   em `itens.json` (singular e plural). Quantidade editada à mão mostra só o número e a unidade
//   (decisão P12: o detalhe some).
import { carregarCatalogo, type Catalogo, type ItemDaLista } from '@campinguim/core';
import { formatarNumero } from '@campinguim/core/formato';

import type { EstadoItem } from '../componentes';
import { t, textos } from '../textos';
import type { ItemGravado } from './conversao';

function unidade(catalogo: Catalogo, chave: string, n: number): string {
  const u = catalogo.unidades[chave];
  if (!u) return chave;
  return n === 1 ? u.singular : u.plural;
}

function comUnidade(catalogo: Catalogo, n: number, chave: string | null): string {
  const numero = formatarNumero(n);
  return chave ? t('lista.quantidadeComUnidade', { n: numero, unidade: unidade(catalogo, chave, n) }) : numero;
}

function textoDaTarefa(item: ItemDaLista): string {
  const tarefa = item.tarefa;
  if (!tarefa || tarefa.tipo !== 'planejar_refeicoes') return textos.lista.tarefaConferir;
  const parte = (nome: string) => tarefa.partes[nome] ?? 0;
  return t('lista.tarefaRefeicoes', {
    cafes: t('lista.cafes', { n: parte('cafes') }),
    almocos: t('lista.almocos', { n: parte('almocos') }),
    jantares: t('lista.jantares', { n: parte('jantares') }),
  });
}

/** A quantidade do item como a pessoa lê. Item-tarefa sem quantidade: "tarefa: conferir". */
export function quantidadeDoItem(item: ItemDaLista, catalogo: Catalogo = carregarCatalogo()): string {
  if (item.qty === null) return item.tarefa ? textoDaTarefa(item) : '';
  const base = comUnidade(catalogo, item.qty, item.unidade);
  // A quantidade reduzida por "sobrou" (1.9) também mostra só o número: o detalhe era da quantidade cheia.
  if (item.qtyEditada || item.aprendizado?.tipo === 'reduzido') return base;
  if (item.detalhe) {
    const detalhe = comUnidade(catalogo, item.detalhe.qty, item.detalhe.unidade);
    return item.detalhe.unidade === 'litro'
      ? t('lista.quantidadeComDetalhe', { detalhe, quantidade: base })
      : t('lista.quantidadeComComprimento', { quantidade: base, detalhe });
  }
  if (item.porPessoa !== null && item.porPessoa !== 1) {
    return t('lista.quantidadePorPessoa', { quantidade: base, porPessoa: formatarNumero(item.porPessoa) });
  }
  return base;
}

/** Estado de separação no vocabulário dos componentes da B2. */
export function estadoNaTela(item: Pick<ItemDaLista, 'estado'>): EstadoItem {
  if (item.estado.packState === 'in_car') return 'carro';
  if (item.estado.packState === 'set_aside') return 'separei';
  return 'aSeparar';
}

export type SecaoDaLista = {
  categoria: string;
  nome: string;
  itens: ItemGravado[];
  /** Itens com "está no carro" (o "x de y no carro" do cabeçalho da categoria). */
  noCarro: number;
};

type ChaveDeCategoria = keyof typeof textos.categorias;

/** Nome da categoria no arquivo de textos; chave desconhecida cai no nome do catálogo. */
export function nomeDaCategoria(chave: string, catalogo: Catalogo = carregarCatalogo()): string {
  if (chave in textos.categorias) return textos.categorias[chave as ChaveDeCategoria];
  return catalogo.categorias.find((c) => c.key === chave)?.nome ?? chave;
}

/** A lista que a pessoa vê: sem removidos, por categoria, na ordem do catálogo. */
export function secoesDaLista(itens: readonly ItemGravado[], catalogo: Catalogo = carregarCatalogo()): SecaoDaLista[] {
  const ordemDoItem = new Map(catalogo.itens.map((i, n) => [i.key, n]));
  const posicao = (i: ItemGravado) => (i.catalogKey !== null ? (ordemDoItem.get(i.catalogKey) ?? catalogo.itens.length) : catalogo.itens.length);
  const visiveis = itens.filter((i) => !i.removido);
  const conhecidas = catalogo.categorias.map((c) => c.key);
  const fora = [...new Set(visiveis.map((i) => i.categoria))].filter((c) => !conhecidas.includes(c)).sort();
  return [...conhecidas, ...fora]
    .map((categoria) => {
      const daCategoria = visiveis
        .filter((i) => i.categoria === categoria)
        .sort((a, b) => posicao(a) - posicao(b) || a.nome.localeCompare(b.nome, 'pt-BR') || a.ref.localeCompare(b.ref));
      return {
        categoria,
        nome: nomeDaCategoria(categoria, catalogo),
        itens: daCategoria,
        noCarro: daCategoria.filter((i) => i.estado.packState === 'in_car').length,
      };
    })
    .filter((s) => s.itens.length > 0);
}

// ---- "N entraram, M saíram" (SPEC, seção 7, "Lista") --------------------------------------------

export type MudancaDaLista = { entraram: number; sairam: number; quantidades: number };

/** A frase que a tela anuncia depois de mudar uma resposta. */
export function textoDaMudanca(m: MudancaDaLista): string {
  if (m.entraram === 0 && m.sairam === 0 && m.quantidades === 0) return textos.lista.semMudanca;
  const mudanca = t('lista.mudancaDaResposta', { entraram: m.entraram, sairam: m.sairam });
  if (m.quantidades === 0) return mudanca;
  return t('lista.mudancaEQuantidades', { mudanca, quantidades: t('lista.quantidadesMudaram', { n: m.quantidades }) });
}

// A tela "editar respostas" grava e volta para a lista; a lista mostra a frase uma vez, quando volta
// ao primeiro plano. Fica na memória do app (não é dado da viagem).
const pendentes = new Map<string, MudancaDaLista>();

export function guardarMudanca(tripId: string, m: MudancaDaLista): void {
  pendentes.set(tripId, m);
}

/** A mudança guardada para a viagem, que sai da memória ao ser lida. */
export function tirarMudanca(tripId: string): MudancaDaLista | null {
  const m = pendentes.get(tripId) ?? null;
  pendentes.delete(tripId);
  return m;
}

// ---- Resumo das respostas (o cartão "Respostas da viagem" no alto da lista) ----------------------

export type RespostasResumidas = { tipo: string; pessoas: number; pets: number; clima: string; chuva: boolean };

/** "Barraca com carro · 4 pessoas · 1 pet · Frio · sem chuva" (sem pet, a parte do pet não entra). */
export function resumoDasRespostas(r: RespostasResumidas): string {
  const partes = [
    r.tipo,
    t('lista.resumoPessoas', { n: r.pessoas }),
    ...(r.pets > 0 ? [t('lista.resumoPets', { n: r.pets })] : []),
    r.clima,
    r.chuva ? textos.lista.comChuva : textos.lista.semChuva,
  ];
  return partes.filter((p) => p !== '').join(' · ');
}
