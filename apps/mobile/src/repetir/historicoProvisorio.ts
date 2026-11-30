// PROVISÓRIO até a 1.9 entrar no main: o histórico das viagens do aparelho para o aprendizado (E1-11),
// com a mesma forma e as mesmas regras de `src/aprendizado/historico.ts` da 1.9 (P40 D2): só viagens
// `closed`, não apagadas, de qualquer tipo, da mais recente para a mais antiga pela data de ida (sem data,
// pela de criação). No rebase sobre a 1.9 este arquivo sai e `repetir.ts` passa a usar o da 1.9.
import { carregarCatalogo, type Catalogo, type ViagemAnterior } from '@campinguim/core';

import type { ContextoDeAcesso } from '../dados/acesso/contexto';
import { listarItens } from '../dados/acesso/itens';
import { listarViagens, type Familia, type Viagem } from '../dados/acesso/viagens';
import { deLinha, semId } from '../lista/conversao';
import { lerViagemParaLista } from '../lista/entrada';
import { mapaDeFamilias, trocarFamilias } from './familias';

function dataDaViagem(v: Viagem): string {
  return v.start_date ?? (v.created_at ?? '').slice(0, 10);
}

export async function viagensDoHistorico(ctx: ContextoDeAcesso, excluir?: string): Promise<Viagem[]> {
  const fechadas = (await listarViagens(ctx)).filter((v) => v.status === 'closed' && v.id !== excluir);
  return fechadas.sort(
    (a, b) => dataDaViagem(b).localeCompare(dataDaViagem(a)) || (b.created_at ?? '').localeCompare(a.created_at ?? '') || a.id.localeCompare(b.id),
  );
}

export async function historicoDoAparelho(
  ctx: ContextoDeAcesso,
  familiasNovas: readonly Familia[],
  { excluir, catalogo = carregarCatalogo() }: { excluir?: string; catalogo?: Catalogo } = {},
): Promise<ViagemAnterior[]> {
  const historico: ViagemAnterior[] = [];
  for (const viagem of await viagensDoHistorico(ctx, excluir)) {
    const lida = await lerViagemParaLista(ctx, viagem.id);
    if (!lida) continue;
    const troca = mapaDeFamilias(
      lida.familias.map((f) => f.id),
      familiasNovas.map((f) => f.id),
    );
    const linhas = await listarItens(ctx, viagem.id, { incluirRemovidos: true });
    historico.push({ itens: linhas.map((l) => trocarFamilias(semId(deLinha(l, catalogo, lida.entrada)), troca)) });
  }
  return historico;
}
