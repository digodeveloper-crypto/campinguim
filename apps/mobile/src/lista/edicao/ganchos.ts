// Ganchos das telas de edição da lista (feature 1.3): ler um item com o motivo de estar na lista,
// gravar nome e nota pouco depois de a pessoa parar de digitar (e na saída da tela), e o aviso de uma
// vez ("Item adicionado.") que a tela da lista mostra quando volta ao primeiro plano.
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

import type { EntradaDaViagem } from '@campinguim/core';

import { useBanco } from '../../dados/ProvedorDoBanco';
import type { ItemGravado } from '../conversao';
import { lerViagemParaLista } from '../entrada';
import { lerItens } from '../gravar';
import { nomeDaCategoria } from '../modelo';
import { motivoDoItem } from './motivo';
import type { Gravado } from './operacoes';

export type DadosDoItem = { item: ItemGravado; entrada: EntradaDaViagem; categoria: string; motivo: string | null };
export type LeituraDoItem = { estado: 'carregando' } | { estado: 'pronto'; dados: DadosDoItem | null } | { estado: 'erro' };

/** Lê o item da viagem com o nome da categoria e o motivo. `dados` nulo: o item não existe mais. */
export function useDadosDoItem(tripId: string | undefined, itemId: string | undefined): { leitura: LeituraDoItem; recarregar: () => void } {
  const banco = useBanco();
  const ctx = banco.estado === 'pronto' ? banco.banco.ctx : null;
  const [leitura, setLeitura] = useState<LeituraDoItem>({ estado: 'carregando' });
  const [vez, setVez] = useState(0);

  useEffect(() => {
    if (!ctx || !tripId || !itemId) return undefined;
    let vivo = true;
    (async () => {
      const lida = await lerViagemParaLista(ctx, tripId);
      const item = lida ? (await lerItens(ctx, tripId)).find((i) => i.id === itemId) : undefined;
      if (!lida || !item) return null;
      return { item, entrada: lida.entrada, categoria: nomeDaCategoria(item.categoria), motivo: motivoDoItem(item, lida.entrada) };
    })()
      .then((dados) => {
        if (vivo) setLeitura({ estado: 'pronto', dados });
      })
      .catch((erro: unknown) => {
        console.error(`[campinguim:lista] erro ao ler o item: ${erro instanceof Error ? erro.message : String(erro)}`);
        if (vivo) setLeitura({ estado: 'erro' });
      });
    return () => {
      vivo = false;
    };
  }, [ctx, tripId, itemId, vez]);

  const recarregar = useCallback(() => {
    setLeitura({ estado: 'carregando' });
    setVez((n) => n + 1);
  }, []);

  if (banco.estado === 'erro') return { leitura: { estado: 'erro' }, recarregar };
  return { leitura, recarregar };
}

/** Os itens gravados da viagem (inclusive os removidos), para a busca saber o que já está na lista. Nulo enquanto lê. */
export function useItensDaViagem(tripId: string | undefined): ItemGravado[] | null {
  const banco = useBanco();
  const ctx = banco.estado === 'pronto' ? banco.banco.ctx : null;
  const [itens, setItens] = useState<ItemGravado[] | null>(null);
  useEffect(() => {
    if (!ctx || !tripId) return undefined;
    let vivo = true;
    lerItens(ctx, tripId)
      .then((lidos) => {
        if (vivo) setItens(lidos);
      })
      .catch((erro: unknown) => {
        console.error(`[campinguim:lista] erro ao ler os itens: ${erro instanceof Error ? erro.message : String(erro)}`);
        if (vivo) setItens([]);
      });
    return () => {
      vivo = false;
    };
  }, [ctx, tripId]);
  return itens;
}

/** Quanto a pessoa espera parado, digitando, até o texto ser gravado no aparelho. */
export const ATRASO_DA_GRAVACAO_MS = 500;

/**
 * Grava um texto digitado (nome, nota) pouco depois de a pessoa parar, e de novo na saída da tela
 * (desmontar ou `descarregar`), para nada se perder ao voltar com o texto ainda no campo. Texto que a
 * conferência recusa (nome vazio) não é gravado: `erro` traz a mensagem, e o que está gravado fica.
 * `gravado` é o último texto que o aparelho guardou.
 */
export function useGravarDepois(
  texto: string,
  inicial: string,
  gravar: (texto: string) => Promise<Gravado>,
  atrasoMs: number = ATRASO_DA_GRAVACAO_MS,
): { erro: string | null; gravado: string; descarregar: () => Promise<void> } {
  const [erro, setErro] = useState<string | null>(null);
  const [gravado, setGravado] = useState(inicial);
  const ultimo = useRef(inicial);
  const atual = useRef(texto);
  const funcao = useRef(gravar);
  const vivo = useRef(true);
  const fila = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    atual.current = texto;
    funcao.current = gravar;
  });

  const executar = useCallback((): Promise<void> => {
    fila.current = fila.current.then(async () => {
      const valor = atual.current;
      if (valor === ultimo.current) return;
      const r = await funcao.current(valor);
      if (r.ok) {
        ultimo.current = valor;
        if (vivo.current) {
          setGravado(valor);
          setErro(null);
        }
      } else if (vivo.current) setErro(r.erro);
    });
    return fila.current;
  }, []);

  useEffect(() => {
    if (texto === ultimo.current) return undefined;
    const espera = setTimeout(() => void executar(), atrasoMs);
    return () => clearTimeout(espera);
  }, [texto, atrasoMs, executar]);

  // Na saída da tela, o que ainda está no campo vai para o aparelho.
  useEffect(() => {
    vivo.current = true;
    return () => {
      vivo.current = false;
      void executar();
    };
  }, [executar]);

  return { erro, gravado, descarregar: executar };
}

// ---- Aviso de uma vez na lista ("Item adicionado.") -------------------------------------------

// A tela "adicionar item" grava e volta para a lista; a lista mostra a frase uma vez, quando volta ao
// primeiro plano. Fica na memória do app, não é dado da viagem (como a frase "N entraram, M saíram").
const avisos = new Map<string, string>();

export function guardarAviso(tripId: string, texto: string): void {
  avisos.set(tripId, texto);
}

/** O aviso guardado para a viagem, que sai da memória ao ser lido. */
export function tirarAviso(tripId: string): string | null {
  const texto = avisos.get(tripId) ?? null;
  avisos.delete(tripId);
  return texto;
}

/** O aviso de edição a mostrar na lista (some quando a pessoa sai da tela e volta). */
export function useAvisoDaEdicao(tripId: string | undefined): [string | null, (texto: string | null) => void] {
  const [aviso, setAviso] = useState<string | null>(null);
  useFocusEffect(
    useCallback(() => {
      setAviso(tripId ? tirarAviso(tripId) : null);
    }, [tripId]),
  );
  return [aviso, setAviso];
}
