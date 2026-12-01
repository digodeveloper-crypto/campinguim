// O que as telas da 1.10 leem, fora do React para rodar nos testes do Node: a última viagem concluída
// (Início), a viagem repetida com o resumo do que mudou, e os modelos com o detalhe de cada um.
import type { ContextoDeAcesso } from '../dados/acesso/contexto';
import { listarModelos, type Modelo } from '../dados/acesso/modelos';
import { obterViagem, type Viagem } from '../dados/acesso/viagens';
import { t } from '../textos';
import { textoDasNoites } from '../viagens/descricao';
import { totalDePessoas } from '../viagens/formulario';
import { deColunas } from './modelo';
import { oQueMudou, type MudancaDaRepeticao } from './oQueMudou';
import { itensDaViagem, ultimaViagemFechada } from './repetir';

export type DadosDoInicio = { ultima: Viagem | null; modelos: number };

export async function lerRepeticaoDoInicio(ctx: ContextoDeAcesso): Promise<DadosDoInicio> {
  const [ultima, modelos] = await Promise.all([ultimaViagemFechada(ctx), listarModelos(ctx)]);
  return { ultima, modelos: modelos.length };
}

export type ViagemRepetida = { viagem: Viagem; anterior: Viagem | null; mudanca: MudancaDaRepeticao };

/** A viagem nova com a de origem e o que mudou; nula se a viagem nova não existe mais. */
export async function lerViagemRepetida(ctx: ContextoDeAcesso, tripId: string): Promise<ViagemRepetida | null> {
  const viagem = await obterViagem(ctx, tripId);
  if (!viagem) return null;
  // A viagem de origem pode ter sido apagada depois: o resumo fica só com o aprendizado.
  const anterior = viagem.source_trip_id ? await obterViagem(ctx, viagem.source_trip_id) : null;
  const [nova, velha] = await Promise.all([itensDaViagem(ctx, tripId), anterior ? itensDaViagem(ctx, anterior.id) : Promise.resolve(null)]);
  return { viagem, anterior, mudanca: oQueMudou(nova ?? [], velha) };
}

export type LinhaDoModelo = { id: string; nome: string; /** Nulo: o conteúdo não confere (a linha avisa). */ detalhe: string | null };

/** "2 noites · 4 pessoas", das respostas guardadas; nulo se o modelo não abre. */
export function detalheDoModelo(modelo: Pick<Modelo, 'respostas' | 'itens'>): string | null {
  try {
    const { respostas } = deColunas(modelo);
    return t('novaViagem.detalheDoModelo', { noites: textoDasNoites(respostas.noites), pessoas: t('novaViagem.pessoas', { n: totalDePessoas(respostas) }) });
  } catch {
    return null;
  }
}

export async function lerModelos(ctx: ContextoDeAcesso): Promise<LinhaDoModelo[]> {
  return (await listarModelos(ctx)).map((m) => ({ id: m.id, nome: m.nome, detalhe: detalheDoModelo(m) }));
}
