// Leitura do checklist da volta para a tela (feature 1.8). Quando a tela abre (e sempre que volta ao
// primeiro plano), abre a volta (`traveling` passa a `returning`, P6), acerta os avisos (o dia da volta
// ficou gravado) e lê os itens e as tarefas. Tudo no aparelho, sem rede (SPEC §4).
import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';

import { useBanco } from '../dados/ProvedorDoBanco';
import { useReavaliarLembretes } from '../lembretes/ganchos';
import { useMedicao } from '../medicao/ProvedorDaMedicao';
import { abrirVolta, lerVolta, type DadosDaVolta } from './estado';
import { criarVolta } from './toques';

export type LeituraDaVolta = { estado: 'carregando' } | { estado: 'pronto'; dados: DadosDaVolta | null } | { estado: 'erro' };

export function useVoltaDaViagem(tripId: string | undefined) {
  const banco = useBanco();
  const medicao = useMedicao();
  const ctx = banco.estado === 'pronto' ? banco.banco.ctx : null;
  const [leitura, setLeitura] = useState<LeituraDaVolta>({ estado: 'carregando' });
  const [vez, setVez] = useState(0);
  const reavaliarLembretes = useReavaliarLembretes(tripId);

  useFocusEffect(
    useCallback(() => {
      if (!ctx || !tripId) return undefined;
      let vivo = true;
      void (async () => {
        try {
          const abertura = await abrirVolta(ctx, tripId);
          // O dia em que a volta abriu muda o aviso "A barraca já secou?" (e a conclusão, o "Antes de sair").
          if (abertura.mudouDeEstado) reavaliarLembretes();
          const dados = await lerVolta(ctx, tripId);
          if (vivo) setLeitura({ estado: 'pronto', dados });
        } catch (erro: unknown) {
          console.error(`[campinguim:volta] erro ao ler: ${erro instanceof Error ? erro.message : String(erro)}`);
          if (vivo) setLeitura({ estado: 'erro' });
        }
      })();
      return () => {
        vivo = false;
      };
      // `vez` relê depois de "Tentar de novo" ou de uma gravação que falhou.
    }, [ctx, tripId, vez, reavaliarLembretes]),
  );

  const recarregar = useCallback(() => {
    setLeitura({ estado: 'carregando' });
    setVez((n) => n + 1);
  }, []);

  // A memória é a verdade do toque; o banco a segue (`toques.ts`).
  const dadosAgora = useRef<DadosDaVolta | null>(null);
  dadosAgora.current = leitura.estado === 'pronto' ? leitura.dados : null;
  const volta = useMemo(
    () =>
      criarVolta({
        ctx,
        medicao,
        dados: () => dadosAgora.current,
        trocar: (dados) => {
          dadosAgora.current = dados;
          setLeitura({ estado: 'pronto', dados });
        },
        recarregar,
        reavaliarLembretes,
      }),
    [ctx, medicao, recarregar, reavaliarLembretes],
  );

  if (banco.estado === 'erro') return { leitura: { estado: 'erro' } as LeituraDaVolta, recarregar, volta };
  return { leitura, recarregar, volta };
}
