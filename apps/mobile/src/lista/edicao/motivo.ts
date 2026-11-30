// "Motivo de estar na lista" (SPEC, seção 7, "Item"; PRD E1-04; decisão P11): a frase curta que a tela
// do item mostra, derivada da regra do catálogo que pôs o item na lista, com as respostas da viagem.
//
// A regra é a coluna "Entra quando" (`when`), lida pelo interpretador da B3. Quando ela dá verdadeiro,
// as condições que de fato deram verdadeiro (as partes de um "ou" que valem, todas as de um "e") viram
// as razões: "porque vai chover", "porque há crianças na viagem", "porque a viagem tem 3 noites". Regra
// "sempre" é a lista básica. O texto de cada condição está em `item.motivos` no arquivo de textos; uma
// condição nova no catálogo sem texto aqui faz o teste falhar (`motivo.test.ts`), e a tela nunca mostra
// uma razão que não é a verdadeira.
import {
  avaliar,
  carregarCatalogo,
  variaveisDaFamilia,
  variaveisDoGrupo,
  type Catalogo,
  type EntradaDaViagem,
  type ItemDaLista,
  type No,
  type Variaveis,
} from '@campinguim/core';

import { t, textos } from '../../textos';

/** A condição escrita como no catálogo, sem espaços (a chave da tabela de razões). */
function escrever(no: No): string {
  switch (no.tipo) {
    case 'numero':
      return String(no.valor);
    case 'texto':
      return `'${no.valor}'`;
    case 'logico':
      return no.valor ? 'sempre' : 'nunca';
    case 'variavel':
      return no.nome;
    case 'funcao':
      return `${no.nome}(${no.argumentos.map(escrever).join(',')})`;
    case 'unario':
      return `${no.operador === 'nao' ? 'nao ' : no.operador}${escrever(no.operando)}`;
    case 'binario':
      return `${escrever(no.esquerda)}${no.operador}${escrever(no.direita)}`;
  }
}

/** Condições que deram verdadeiro numa expressão verdadeira. */
function condicoesVerdadeiras(no: No, valores: Variaveis): string[] {
  if (no.tipo === 'binario' && no.operador === 'ou') {
    return [no.esquerda, no.direita].filter((lado) => avaliar(lado, valores) === true).flatMap((lado) => condicoesVerdadeiras(lado, valores));
  }
  if (no.tipo === 'binario' && no.operador === 'e') return [...condicoesVerdadeiras(no.esquerda, valores), ...condicoesVerdadeiras(no.direita, valores)];
  return [escrever(no)];
}

/** Texto de cada condição conhecida do catálogo (sem o "porque"). */
const RAZOES: Record<string, (valores: Variaveis) => string> = {
  chuva: () => textos.item.motivos.chuva,
  "clima=='frio'": () => textos.item.motivos.climaFrio,
  "clima=='ameno'": () => textos.item.motivos.climaAmeno,
  "clima=='calor'": () => textos.item.motivos.climaCalor,
  "tipo=='barraca_carro'": () => textos.item.motivos.barracaCarro,
  "tipo=='motorhome'": () => textos.item.motivos.motorhome,
  'N>=2': (valores) => t('item.motivos.noites', { n: Number(valores.N) }),
  'C+T>0': () => textos.item.motivos.criancas,
  'T>0': () => textos.item.motivos.menoresDe5,
  'pets>0': () => textos.item.motivos.pets,
  destino: () => textos.item.motivos.destino,
  piscina: () => textos.item.motivos.piscina,
  semDadosDoCamping: () => textos.item.motivos.semDadosDoCamping,
};

/** As condições do catálogo que ainda não têm texto de motivo (vazio quando tudo está coberto). */
export function condicoesSemTexto(catalogo: Catalogo = carregarCatalogo()): string[] {
  const todas = new Set<string>();
  const juntar = (no: No) => {
    if (no.tipo === 'binario' && (no.operador === 'ou' || no.operador === 'e')) {
      juntar(no.esquerda);
      juntar(no.direita);
    } else todas.add(escrever(no));
  };
  for (const item of catalogo.itens) juntar(item.when.arvore);
  return [...todas].filter((c) => c !== 'sempre' && !(c in RAZOES)).sort();
}

function unir(razoes: readonly string[]): string {
  return razoes.reduce((todas, razao) => t('item.motivoUnir', { a: todas, b: razao }));
}

type ItemParaMotivo = Pick<ItemDaLista, 'origem' | 'catalogKey' | 'familiaId'>;

/**
 * A frase do motivo, ou nulo quando não há o que dizer (ajuste do camping, que é da etapa 3, ou item
 * cuja regra não vale mais com as respostas de agora).
 */
export function motivoDoItem(item: ItemParaMotivo, entrada: EntradaDaViagem, catalogo: Catalogo = carregarCatalogo()): string | null {
  if (item.origem === 'manual') return textos.item.motivoManual;
  if (item.origem !== 'generated' || item.catalogKey === null) return null;
  const doCatalogo = catalogo.porChave.get(item.catalogKey);
  if (!doCatalogo) return null;
  const familia = entrada.familias.find((f) => f.id === item.familiaId);
  const valores = doCatalogo.scope === 'grupo' || !familia ? variaveisDoGrupo(entrada) : variaveisDaFamilia(entrada, familia);
  const arvore = doCatalogo.when.arvore;
  if (avaliar(arvore, valores) !== true) return null;
  const condicoes = [...new Set(condicoesVerdadeiras(arvore, valores))];
  if (condicoes.length === 1 && condicoes[0] === 'sempre') return textos.item.motivoBasico;
  const razoes = condicoes.flatMap((c) => RAZOES[c]?.(valores) ?? []);
  return razoes.length === 0 ? null : t('item.motivoGerado', { razoes: unir(razoes) });
}
