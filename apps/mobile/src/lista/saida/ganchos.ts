// Ligação do aviso de saída com a tela (feature 1.5). Lê a viagem, os itens e as tarefas da véspera
// do aparelho, entrega a marcação "está no carro" da 1.4 (mesma regra e mesma fila de gravações, sem
// reescrever) e confirma a saída. Nada espera a rede.
import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';

import { useBanco } from '../../dados/ProvedorDoBanco';
import type { Viagem } from '../../dados/acesso/viagens';
import { obterViagem } from '../../dados/acesso/viagens';
import { sistemaDoAparelho } from '../../lembretes/avisosDoSistema';
import { useReavaliarLembretes } from '../../lembretes/ganchos';
import { useMedicao } from '../../medicao/ProvedorDaMedicao';
import { lerItens } from '../gravar';
import { criarMarcacao } from '../marcacao/ganchos';
import { secoesDaLista, type SecaoDaLista } from '../modelo';
import { marcarTarefa, tarefasDaVespera, type TarefaDaLista } from '../tarefas';
import { confirmarSaida, type ResultadoDaSaida } from './confirmar';

export type DadosDaSaida = { viagem: Viagem; secoes: SecaoDaLista[]; tarefas: TarefaDaLista[] };
export type LeituraDaSaida = { estado: 'carregando' } | { estado: 'pronto'; dados: DadosDaSaida | null } | { estado: 'erro' };

/** O aviso de saída da viagem para a tela. */
export function useAvisoDeSaida(tripId: string | undefined) {
  const banco = useBanco();
  const medicao = useMedicao();
  const ctx = banco.estado === 'pronto' ? banco.banco.ctx : null;
  const [leitura, setLeitura] = useState<LeituraDaSaida>({ estado: 'carregando' });
  const [vez, setVez] = useState(0);
  const reavaliarLembretes = useReavaliarLembretes(tripId);

  useFocusEffect(
    useCallback(() => {
      if (!ctx || !tripId) return undefined;
      let vivo = true;
      Promise.all([obterViagem(ctx, tripId), lerItens(ctx, tripId), tarefasDaVespera(ctx, tripId)])
        .then(([viagem, itens, tarefas]) => {
          if (vivo) setLeitura({ estado: 'pronto', dados: viagem ? { viagem, secoes: secoesDaLista(itens), tarefas } : null });
        })
        .catch((erro: unknown) => {
          console.error(`[campinguim:saida] erro ao ler: ${erro instanceof Error ? erro.message : String(erro)}`);
          if (vivo) setLeitura({ estado: 'erro' });
        });
      return () => {
        vivo = false;
      };
    }, [ctx, tripId, vez]),
  );

  const recarregar = useCallback(() => {
    setLeitura({ estado: 'carregando' });
    setVez((n) => n + 1);
  }, []);

  // A marcação da 1.4: o toque troca o estado na memória na hora e grava no aparelho em seguida.
  const dadosAgora = useRef<DadosDaSaida | null>(null);
  dadosAgora.current = leitura.estado === 'pronto' ? leitura.dados : null;
  const marcacao = useMemo(
    () =>
      criarMarcacao<DadosDaSaida>({
        ctx,
        medicao,
        dados: () => dadosAgora.current,
        trocar: (dados) => {
          dadosAgora.current = dados;
          setLeitura({ estado: 'pronto', dados });
        },
        recarregar,
        depoisDeMudarEstado: reavaliarLembretes,
      }),
    [ctx, medicao, recarregar, reavaliarLembretes],
  );

  /** "Feito" numa tarefa da véspera: some do grupo na hora e grava (a regra é a da 1.2). */
  const fazerTarefa = useCallback(
    (key: string) => {
      const atual = dadosAgora.current;
      if (!ctx || !tripId || !atual) return;
      const novos = { ...atual, tarefas: atual.tarefas.map((t) => (t.key === key ? { ...t, feito: true } : t)) };
      dadosAgora.current = novos;
      setLeitura({ estado: 'pronto', dados: novos });
      marcarTarefa(ctx, tripId, key, true).catch((erro: unknown) => {
        console.error(`[campinguim:saida] erro ao marcar tarefa: ${erro instanceof Error ? erro.message : String(erro)}`);
        recarregar();
      });
    },
    [ctx, tripId, recarregar],
  );

  /** Confirma a saída; `vistoNaTela` é o número de itens fora do carro que a pessoa viu (toques ainda na fila). */
  const confirmar = useCallback(
    async (vistoNaTela?: number): Promise<ResultadoDaSaida | null> => {
      if (!ctx || !tripId) return null;
      try {
        return await confirmarSaida(ctx, tripId, medicao, vistoNaTela, { sistema: sistemaDoAparelho });
      } catch (erro) {
        console.error(`[campinguim:saida] erro ao confirmar: ${erro instanceof Error ? erro.message : String(erro)}`);
        return null;
      }
    },
    [ctx, tripId, medicao],
  );

  if (banco.estado === 'erro') return { leitura: { estado: 'erro' } as LeituraDaSaida, recarregar, marcacao, fazerTarefa, confirmar };
  return { leitura, recarregar, marcacao, fazerTarefa, confirmar };
}
