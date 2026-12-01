// O que um modelo guarda (feature 1.10; PRD E1-12; decisões P18 e P44 D3 do piloto), puro e sem banco:
//   - as respostas da viagem, sem data (tipo, noites, pessoas por faixa, pets, clima, chuva, destino);
//   - os ajustes que a pessoa fez na lista: os itens escritos ou adicionados à mão (não removidos), as
//     quantidades editadas e os itens removidos. Os demais itens gerados saem de novo do catálogo.
// Nada de estado (separei, no carro, faltou, sobrou) nem de marca do aprendizado: a lista nova começa
// zerada e o aprendizado é refeito com o histórico do aparelho ao criar a viagem (P44 D6).
//
// As famílias não têm identificador fixo fora da viagem: no modelo, a família da posição i vira
// `familia-<i>` (na etapa 1 há uma só, a organizadora) e, ao criar a viagem, vira a família nova.
import { ESTADO_INICIAL, type ItemDaLista } from '@campinguim/core';

import { TAMANHO_MAXIMO_DO_NOME } from '../dados/acesso/modelos';
import { CLIMAS, TIPOS_DE_VIAGEM, type Clima, type TipoDeViagem } from '../dados/valores';
import { t, textos } from '../textos';
import type { RespostasDaViagem } from '../viagens/formulario';
import { trocarFamilias } from './familias';

/** As respostas guardadas: as do formulário, sem a data (a viagem nova nasce sem data, RET-02). */
export type RespostasDoModelo = Omit<RespostasDaViagem, 'dataDeIda' | 'tipo'> & { tipo: TipoDeViagem };

export type ConteudoDoModelo = { respostas: RespostasDoModelo; itens: ItemDaLista[] };

export class ModeloInvalido extends Error {
  override name = 'ModeloInvalido';
}

/** A família da posição `i` dentro do modelo. */
export const familiaDoModelo = (i: number): string => `familia-${String(i)}`;

/** O item entra no modelo? Só o que `repetirViagem` (core) leva: removidos, editados e manuais. */
export function entraNoModelo(item: ItemDaLista): boolean {
  if (item.origem === 'generated') return item.removido || item.qtyEditada;
  return item.origem === 'manual' && !item.removido;
}

/** As respostas da viagem como o modelo guarda (sem data). Viagem sem tipo não vira modelo. */
export function respostasDoModelo(r: RespostasDaViagem): RespostasDoModelo {
  if (r.tipo === null) throw new ModeloInvalido('viagem sem tipo');
  const { dataDeIda: _data, ...resto } = r;
  return { ...resto, tipo: r.tipo };
}

/** As respostas do modelo como respostas do formulário, sem data. */
export function respostasDaViagemDoModelo(r: RespostasDoModelo): RespostasDaViagem {
  return { ...r, dataDeIda: '' };
}

/**
 * O conteúdo do modelo a partir da viagem: `familias` são os ids das famílias da viagem, na ordem de
 * `listarFamilias` (a organizadora primeiro).
 */
export function conteudoDaViagem(respostas: RespostasDaViagem, itens: readonly ItemDaLista[], familias: readonly string[]): ConteudoDoModelo {
  const troca = new Map(familias.map((id, i) => [id, familiaDoModelo(i)]));
  return {
    respostas: respostasDoModelo(respostas),
    itens: itens.filter(entraNoModelo).map((item) => ({ ...trocarFamilias(item, troca), estado: ESTADO_INICIAL, aprendizado: null })),
  };
}

/** As colunas `respostas` e `itens` da tabela `modelo`. */
export function paraColunas(c: ConteudoDoModelo): { respostas: string; itens: string } {
  return { respostas: JSON.stringify(c.respostas), itens: JSON.stringify(c.itens) };
}

// ---- Leitura conferida (o JSON vem do banco do aparelho, mas pode ser de outra versão do app) ----------

const ORIGENS = ['generated', 'manual', 'camping_adjust'] as const;

const ehInteiro = (v: unknown, min = 0): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= min;
const ehTexto = (v: unknown): v is string => typeof v === 'string';
const ehTextoOuNulo = (v: unknown): v is string | null => v === null || typeof v === 'string';

function lerRespostas(bruto: unknown): RespostasDoModelo {
  const r = bruto as Partial<Record<keyof RespostasDoModelo, unknown>> | null;
  if (typeof r !== 'object' || r === null) throw new ModeloInvalido('respostas');
  const { tipo, noites, adultos, adolescentes, criancas, menoresDe5, pets, clima, chuva, destino } = r;
  if (!(TIPOS_DE_VIAGEM as readonly unknown[]).includes(tipo)) throw new ModeloInvalido('respostas.tipo');
  if (!(CLIMAS as readonly unknown[]).includes(clima)) throw new ModeloInvalido('respostas.clima');
  if (!ehInteiro(noites, 1) || ![adultos, adolescentes, criancas, menoresDe5, pets].every((n) => ehInteiro(n))) throw new ModeloInvalido('respostas: contagens');
  if (typeof chuva !== 'boolean' || !ehTexto(destino)) throw new ModeloInvalido('respostas: chuva ou destino');
  return {
    tipo: tipo as TipoDeViagem,
    noites,
    adultos: adultos as number,
    adolescentes: adolescentes as number,
    criancas: criancas as number,
    menoresDe5: menoresDe5 as number,
    pets: pets as number,
    clima: clima as Clima,
    chuva,
    destino,
  };
}

function lerItem(bruto: unknown, i: number): ItemDaLista {
  const item = bruto as Partial<Record<keyof ItemDaLista, unknown>> | null;
  const erro = (campo: string) => new ModeloInvalido(`itens[${String(i)}].${campo}`);
  if (typeof item !== 'object' || item === null) throw erro('item');
  if (!ehTexto(item.ref) || item.ref === '') throw erro('ref');
  if (!ehTextoOuNulo(item.catalogKey)) throw erro('catalogKey');
  if (!ehTexto(item.nome) || item.nome.trim() === '') throw erro('nome');
  if (!ehTexto(item.categoria)) throw erro('categoria');
  if (!ehTextoOuNulo(item.familiaId)) throw erro('familiaId');
  if (item.qty !== null && !ehInteiro(item.qty)) throw erro('qty');
  if (!ehTextoOuNulo(item.unidade)) throw erro('unidade');
  if (item.porPessoa !== null && !ehInteiro(item.porPessoa)) throw erro('porPessoa');
  if (!(ORIGENS as readonly unknown[]).includes(item.origem)) throw erro('origem');
  if (typeof item.removido !== 'boolean' || typeof item.qtyEditada !== 'boolean' || typeof item.dependeDoCamping !== 'boolean') throw erro('marcas');
  if (!ehTextoOuNulo(item.nota)) throw erro('nota');
  const detalhe = item.detalhe as { qty?: unknown; unidade?: unknown } | null | undefined;
  if (detalhe !== null && (typeof detalhe !== 'object' || !ehInteiro(detalhe.qty) || !ehTexto(detalhe.unidade))) throw erro('detalhe');
  return {
    ref: item.ref,
    catalogKey: item.catalogKey,
    nome: item.nome,
    categoria: item.categoria,
    familiaId: item.familiaId,
    qty: item.qty,
    unidade: item.unidade,
    porPessoa: item.porPessoa,
    detalhe: detalhe === null ? null : { qty: detalhe.qty as number, unidade: detalhe.unidade as string },
    // A tarefa sai do catálogo e das respostas quando a lista nova é gerada; o modelo não a guarda.
    tarefa: null,
    origem: item.origem as ItemDaLista['origem'],
    removido: item.removido,
    qtyEditada: item.qtyEditada,
    dependeDoCamping: item.dependeDoCamping,
    nota: item.nota,
    estado: ESTADO_INICIAL,
    aprendizado: null,
  };
}

/** Lê as colunas gravadas. Conteúdo que não confere vira `ModeloInvalido` (a tela avisa; nada é criado). */
export function deColunas(colunas: { respostas: string; itens: string }): ConteudoDoModelo {
  let respostas: unknown;
  let itens: unknown;
  try {
    respostas = JSON.parse(colunas.respostas);
    itens = JSON.parse(colunas.itens);
  } catch {
    throw new ModeloInvalido('JSON');
  }
  if (!Array.isArray(itens)) throw new ModeloInvalido('itens');
  return { respostas: lerRespostas(respostas), itens: itens.map(lerItem) };
}

// ---- Nome do modelo (o que a pessoa digita) ---------------------------------------------------------

/** Nome do modelo: sem espaço nas pontas, de 1 a 120 letras (o limite da camada de acesso). */
export function conferirNomeDoModelo(texto: string): { ok: true; valor: string } | { ok: false; erro: string } {
  const nome = texto.trim();
  if (nome === '') return { ok: false, erro: textos.novaViagem.erroNomeDoModelo };
  if (nome.length > TAMANHO_MAXIMO_DO_NOME) return { ok: false, erro: t('novaViagem.erroNomeLongo', { max: TAMANHO_MAXIMO_DO_NOME }) };
  return { ok: true, valor: nome };
}
