// Leitura de um item para a tela Item (feature 1.4: só o bloco de estado; a 1.3 acrescenta o resto).
// Lê os itens da viagem pelo aparelho, acha o item e entrega a marcação (os dois passos e "preciso
// comprar"), com a mesma regra e a mesma fila de gravações da lista.
import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';

import { useBanco } from '../../dados/ProvedorDoBanco';
import { useReavaliarLembretes } from '../../lembretes/ganchos';
import { useMedicao } from '../../medicao/ProvedorDaMedicao';
import type { ItemGravado } from '../conversao';
import { lerItens } from '../gravar';
import { secoesDaLista, type SecaoDaLista } from '../modelo';
import { criarMarcacao } from './ganchos';
import { acharItem } from './secoes';

type Dados = { secoes: SecaoDaLista[] };
export type LeituraDoItem = { estado: 'carregando' } | { estado: 'pronto'; item: ItemGravado | null } | { estado: 'erro' };

export function useItemDaViagem(tripId: string | undefined, itemId: string | undefined) {
  const banco = useBanco();
  const medicao = useMedicao();
  const ctx = banco.estado === 'pronto' ? banco.banco.ctx : null;
  const [dados, setDados] = useState<Dados | 'carregando' | 'erro'>('carregando');
  const [vez, setVez] = useState(0);
  const agora = useRef<Dados | null>(null);
  agora.current = typeof dados === 'string' ? null : dados;

  useFocusEffect(
    useCallback(() => {
      if (!ctx || !tripId) return undefined;
      let vivo = true;
      lerItens(ctx, tripId)
        .then((itens) => {
          if (vivo) setDados({ secoes: secoesDaLista(itens) });
        })
        .catch((erro: unknown) => {
          console.error(`[campinguim:lista] erro ao ler o item: ${erro instanceof Error ? erro.message : String(erro)}`);
          if (vivo) setDados('erro');
        });
      return () => {
        vivo = false;
      };
    }, [ctx, tripId, vez]),
  );

  const recarregar = useCallback(() => {
    setDados('carregando');
    setVez((n) => n + 1);
  }, []);

  const reavaliarLembretes = useReavaliarLembretes(tripId);
  const marcacao = useMemo(
    () =>
      criarMarcacao<Dados>({
        ctx,
        medicao,
        dados: () => agora.current,
        trocar: (novos) => {
          agora.current = novos;
          setDados(novos);
        },
        recarregar,
        depoisDeMudarEstado: reavaliarLembretes,
      }),
    [ctx, medicao, recarregar, reavaliarLembretes],
  );

  const leitura: LeituraDoItem =
    banco.estado === 'erro' || dados === 'erro'
      ? { estado: 'erro' }
      : dados === 'carregando'
        ? { estado: 'carregando' }
        : { estado: 'pronto', item: itemId ? acharItem(dados.secoes, itemId) : null };
  return { leitura, marcacao, recarregar };
}
