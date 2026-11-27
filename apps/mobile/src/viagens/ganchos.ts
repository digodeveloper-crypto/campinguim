// Ganchos de leitura das viagens para as telas (feature 1.1; usados pela 1.2 em diante).
// Leem pela camada de acesso da B4 quando o banco está pronto e releem sempre que a tela volta ao
// primeiro plano (depois de criar ou mudar uma viagem noutra tela).
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import type { ContextoDeAcesso } from '../dados/acesso/contexto';
import { listarFamilias, listarPessoas, listarViagens, obterViagem, type Familia, type Pessoa, type Viagem } from '../dados/acesso/viagens';
import { useBanco } from '../dados/ProvedorDoBanco';

export type Leitura<T> = { estado: 'carregando' } | { estado: 'pronto'; dados: T } | { estado: 'erro' };

/** Lê com o `ctx` do banco; `recarregar` lê de novo (a ação "Tentar de novo" da mensagem de erro). */
function useLeitura<T>(ler: (ctx: ContextoDeAcesso) => Promise<T>): Leitura<T> & { recarregar: () => void } {
  const banco = useBanco();
  const ctx = banco.estado === 'pronto' ? banco.banco.ctx : null;
  const [leitura, setLeitura] = useState<Leitura<T>>({ estado: 'carregando' });
  const [vez, setVez] = useState(0);

  useFocusEffect(
    useCallback(() => {
      if (!ctx) return undefined;
      let vivo = true;
      ler(ctx)
        .then((dados) => {
          if (vivo) setLeitura({ estado: 'pronto', dados });
        })
        .catch((erro: unknown) => {
          console.error(`[campinguim:viagens] erro ao ler: ${erro instanceof Error ? erro.message : String(erro)}`);
          if (vivo) setLeitura({ estado: 'erro' });
        });
      return () => {
        vivo = false;
      };
      // `vez` relê quando a pessoa toca em "Tentar de novo".
    }, [ctx, ler, vez]),
  );

  const recarregar = useCallback(() => {
    setLeitura({ estado: 'carregando' });
    setVez((n) => n + 1);
  }, []);
  // Banco que não abriu é erro da tela também.
  if (banco.estado === 'erro') return { estado: 'erro', recarregar };
  return { ...leitura, recarregar };
}

/** Todas as viagens do aparelho (não apagadas), da mais nova para a mais antiga. */
export function useViagens() {
  return useLeitura(listarViagens);
}

export type ViagemCompleta = { viagem: Viagem; familia: Familia | null; pessoas: Pessoa[] };

/** Uma viagem com a família organizadora e as pessoas; `dados` nulo se a viagem não existe mais. */
export function useViagem(tripId: string | undefined) {
  const ler = useCallback(
    async (ctx: ContextoDeAcesso): Promise<ViagemCompleta | null> => {
      if (!tripId) return null;
      const viagem = await obterViagem(ctx, tripId);
      if (!viagem) return null;
      const [familias, pessoas] = await Promise.all([listarFamilias(ctx, tripId), listarPessoas(ctx, tripId)]);
      return { viagem, familia: familias[0] ?? null, pessoas };
    },
    [tripId],
  );
  return useLeitura(ler);
}
