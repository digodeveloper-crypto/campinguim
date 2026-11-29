// Leitura da tela Lista (feature 1.2). Quando a tela abre (e sempre que volta ao primeiro plano),
// garante que a lista existe (viagem em `planning`: gera e passa a `packing`, decisão P6), lê os
// itens, as tarefas de véspera e a mudança que a tela "editar respostas" deixou. Tudo no aparelho.
import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';

import type { ContextoDeAcesso } from '../dados/acesso/contexto';
import type { Familia, Pessoa, Viagem } from '../dados/acesso/viagens';
import { config } from '../config';
import { useBanco } from '../dados/ProvedorDoBanco';
import { useReavaliarLembretes } from '../lembretes/ganchos';
import type { Medicao } from '../medicao';
import { useMedicao } from '../medicao/ProvedorDaMedicao';
import { lerViagemParaLista } from './entrada';
import { garantirLista, lerItens } from './gravar';
import { criarMarcacao } from './marcacao/ganchos';
import { secoesDaLista, tirarMudanca, type MudancaDaLista, type SecaoDaLista } from './modelo';
import { marcarTarefa, tarefasDaVespera, type TarefaDaLista } from './tarefas';

export type DadosDaLista = {
  viagem: Viagem;
  familia: Familia | null;
  pessoas: Pessoa[];
  secoes: SecaoDaLista[];
  tarefas: TarefaDaLista[];
};

export type LeituraDaLista = { estado: 'carregando' } | { estado: 'pronto'; dados: DadosDaLista | null } | { estado: 'erro' };

async function ler(ctx: ContextoDeAcesso, tripId: string, medicao: Medicao): Promise<DadosDaLista | null> {
  if (!(await lerViagemParaLista(ctx, tripId))) return null;
  // A medição nunca impede a gravação (B6); `list_generated` sai uma vez, quando a lista é gerada.
  const inicio = Date.now();
  const g = await garantirLista(ctx, tripId, { medicao });
  // Tempo de gerar e gravar (NF-04, até 1 s), lido no registro do emulador; só a contagem e o tempo.
  if (g.gerada && config.ambiente === 'local') console.info(`[campinguim:lista] lista gerada: ${String(g.itens)} itens em ${String(Date.now() - inicio)} ms`);
  const lida = await lerViagemParaLista(ctx, tripId);
  if (!lida) return null;
  const [itens, tarefas] = await Promise.all([lerItens(ctx, tripId), tarefasDaVespera(ctx, tripId)]);
  return { viagem: lida.viagem, familia: lida.familias[0] ?? null, pessoas: lida.pessoas, secoes: secoesDaLista(itens), tarefas };
}

/** A lista da viagem para a tela; `mudanca` é a contagem "N entraram, M saíram" a anunciar. */
export function useListaDaViagem(tripId: string | undefined) {
  const banco = useBanco();
  const medicao = useMedicao();
  const ctx = banco.estado === 'pronto' ? banco.banco.ctx : null;
  const [leitura, setLeitura] = useState<LeituraDaLista>({ estado: 'carregando' });
  const [mudanca, setMudanca] = useState<MudancaDaLista | null>(null);
  const [vez, setVez] = useState(0);

  useFocusEffect(
    useCallback(() => {
      if (!ctx || !tripId) return undefined;
      let vivo = true;
      const nova = tirarMudanca(tripId);
      if (nova) setMudanca(nova);
      ler(ctx, tripId, medicao)
        .then((dados) => {
          if (vivo) setLeitura({ estado: 'pronto', dados });
        })
        .catch((erro: unknown) => {
          console.error(`[campinguim:lista] erro ao ler: ${erro instanceof Error ? erro.message : String(erro)}`);
          if (vivo) setLeitura({ estado: 'erro' });
        });
      return () => {
        vivo = false;
      };
      // `vez` relê depois de "Tentar de novo" ou de marcar uma tarefa.
    }, [ctx, tripId, medicao, vez]),
  );

  const recarregar = useCallback(() => {
    setLeitura({ estado: 'carregando' });
    setVez((n) => n + 1);
  }, []);

  /** Marca ou desmarca "feito" numa tarefa e relê (sem voltar ao "carregando"). */
  const marcar = useCallback(
    async (key: string, feito: boolean) => {
      if (!ctx || !tripId) return;
      try {
        await marcarTarefa(ctx, tripId, key, feito);
      } catch (erro) {
        console.error(`[campinguim:lista] erro ao marcar tarefa: ${erro instanceof Error ? erro.message : String(erro)}`);
      }
      setVez((n) => n + 1);
    },
    [ctx, tripId],
  );

  // A marcação (1.4): o toque troca o estado na memória na hora e grava no aparelho em seguida.
  const dadosAgora = useRef<DadosDaLista | null>(null);
  dadosAgora.current = leitura.estado === 'pronto' ? leitura.dados : null;
  // Depois de cada mudança de estado, o aviso de 3 dias acompanha os itens a separar (1.6, RET-04).
  const reavaliarLembretes = useReavaliarLembretes(tripId);
  const marcacao = useMemo(
    () =>
      criarMarcacao({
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

  if (banco.estado === 'erro') return { leitura: { estado: 'erro' } as LeituraDaLista, mudanca, recarregar, marcar, marcacao };
  return { leitura, mudanca, recarregar, marcar, marcacao };
}
