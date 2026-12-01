// Ganchos das telas da 1.10 (Início, viagem repetida, modelos). Leem pela camada de acesso quando o banco
// está pronto e releem quando a tela volta ao primeiro plano. Tudo no aparelho, sem rede.
import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';

import type { ContextoDeAcesso } from '../dados/acesso/contexto';
import { useBanco } from '../dados/ProvedorDoBanco';
import { useMedicao } from '../medicao/ProvedorDaMedicao';
import { lerModelos, lerRepeticaoDoInicio, lerViagemRepetida, type DadosDoInicio, type LinhaDoModelo, type ViagemRepetida } from './leitura';
import { apagarModelo, criarDeModelo, renomearModelo, repetirAUltima, salvarComoModelo, type ResultadoDaRepeticao } from './repetir';

export type Leitura<T> = { estado: 'carregando' } | { estado: 'pronto'; dados: T } | { estado: 'erro' };

function useContexto(): ContextoDeAcesso | null {
  const banco = useBanco();
  return banco.estado === 'pronto' ? banco.banco.ctx : null;
}

/** Lê com o `ctx` do banco ao abrir e ao voltar à tela; `reler` lê de novo. */
function useLeitura<T>(ler: ((ctx: ContextoDeAcesso) => Promise<T>) | null) {
  const ctx = useContexto();
  const [leitura, setLeitura] = useState<Leitura<T>>({ estado: 'carregando' });
  const [vez, setVez] = useState(0);
  useFocusEffect(
    useCallback(() => {
      if (!ctx || !ler) return undefined;
      let vivo = true;
      ler(ctx)
        .then((dados) => {
          if (vivo) setLeitura({ estado: 'pronto', dados });
        })
        .catch((erro: unknown) => {
          console.error(`[campinguim:repetir] erro ao ler: ${erro instanceof Error ? erro.message : String(erro)}`);
          if (vivo) setLeitura({ estado: 'erro' });
        });
      return () => {
        vivo = false;
      };
    }, [ctx, ler, vez]),
  );
  const reler = useCallback(() => setVez((n) => n + 1), []);
  return { leitura, reler, ctx };
}

/** Uma ação que grava, uma de cada vez (dois toques rápidos não criam duas viagens). */
function useUmaDeCada() {
  const emCurso = useRef(false);
  const [ocupado, setOcupado] = useState(false);
  return {
    ocupado,
    async executar<T>(passo: () => Promise<T>): Promise<T | null> {
      if (emCurso.current) return null;
      emCurso.current = true;
      setOcupado(true);
      try {
        return await passo();
      } finally {
        emCurso.current = false;
        setOcupado(false);
      }
    },
  };
}

/** O bloco do Início: a última viagem concluída, quantos modelos há e "Repetir a última". */
export function useRepetirNoInicio() {
  const { leitura, ctx } = useLeitura<DadosDoInicio>(lerRepeticaoDoInicio);
  const medicao = useMedicao();
  const vez = useUmaDeCada();
  const repetir = useCallback(
    async (): Promise<ResultadoDaRepeticao | 'erro' | null> => {
      if (!ctx) return 'erro';
      try {
        return await vez.executar(() => repetirAUltima(ctx, { medicao }));
      } catch (erro) {
        console.error(`[campinguim:repetir] erro ao repetir: ${erro instanceof Error ? erro.message : String(erro)}`);
        return 'erro';
      }
    },
    [ctx, medicao, vez],
  );
  return { leitura, repetir, ocupado: vez.ocupado };
}

/** A viagem que acabou de nascer por "Repetir a última", com o resumo do que mudou. */
export function useViagemRepetida(tripId: string | undefined) {
  const ler = useCallback((ctx: ContextoDeAcesso) => (tripId ? lerViagemRepetida(ctx, tripId) : Promise.resolve(null)), [tripId]);
  return useLeitura<ViagemRepetida | null>(ler);
}

/** A tela dos modelos: a lista, salvar, renomear, apagar e criar viagem. Cada ação devolve se gravou. */
export function useModelos() {
  const { leitura, reler, ctx } = useLeitura<LinhaDoModelo[]>(lerModelos);
  const medicao = useMedicao();
  const vez = useUmaDeCada();

  const gravar = useCallback(
    async <T>(passo: (c: ContextoDeAcesso) => Promise<T>): Promise<T | 'erro' | null> => {
      if (!ctx) return 'erro';
      try {
        const r = await vez.executar(() => passo(ctx));
        reler();
        return r;
      } catch (erro) {
        console.error(`[campinguim:repetir] erro ao gravar modelo: ${erro instanceof Error ? erro.message : String(erro)}`);
        return 'erro';
      }
    },
    [ctx, reler, vez],
  );

  return {
    leitura,
    reler,
    ocupado: vez.ocupado,
    /** O `id` do modelo novo, ou `sem_viagem` se a viagem não existe mais. */
    salvar: (tripId: string, nome: string) => gravar(async (c) => (await salvarComoModelo(c, tripId, nome)) ?? ('sem_viagem' as const)),
    renomear: (id: string, nome: string) => gravar((c) => renomearModelo(c, id, nome)),
    apagar: (id: string) => gravar((c) => apagarModelo(c, id)),
    usar: (id: string) => gravar((c) => criarDeModelo(c, id, { medicao })),
  };
}
