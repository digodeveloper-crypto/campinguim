// Só para o ambiente local (jornadas e conferência do QA): quantos eventos de cada nome estão
// guardados no aparelho. Só nomes de evento e números; nenhuma propriedade, nenhum dado da pessoa.
import type { ContextoDeAcesso } from '../dados/acesso/contexto';
import { lerLoteDeEventos } from '../dados/acesso/local';

const LIMITE_DA_LEITURA = 100_000;

export async function contarEventosPorNome(ctx: ContextoDeAcesso): Promise<Record<string, number>> {
  const contagem: Record<string, number> = {};
  for (const e of await lerLoteDeEventos(ctx, LIMITE_DA_LEITURA)) contagem[e.name] = (contagem[e.name] ?? 0) + 1;
  return contagem;
}
