// Ganchos das telas do "faltou" (feature 1.7): ler a estadia da viagem (itens da lista, o que já faltou e
// se o "faltou" está disponível) e o "faltou" de um item só, para a tela do item. Tudo no aparelho.
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { useBanco } from '../dados/ProvedorDoBanco';
import { obterViagem, type Viagem } from '../dados/acesso/viagens';
import { useReavaliarLembretes } from '../lembretes/ganchos';
import type { ItemGravado } from '../lista/conversao';
import { lerItens } from '../lista/gravar';
import { useMedicao } from '../medicao/ProvedorDaMedicao';
import { t, textos } from '../textos';
import { faltouDisponivel } from './disponibilidade';
import { anotarQueFaltou, lerQueFaltou, marcarFaltou, tirarDeFaltou, type ItemQueFaltou, type NovoQueFaltou, type ResultadoDoFaltou } from './operacoes';

export type DadosDaEstadia = {
  viagem: Viagem;
  /** Os itens da viagem (os removidos vêm junto, marcados `removido`), com a marca de "faltou" de cada um. */
  itens: ItemGravado[];
  /** Os que já faltaram, na ordem em que foram anotados. */
  faltou: ItemQueFaltou[];
  disponivel: boolean;
};

export type LeituraDaEstadia = { estado: 'carregando' } | { estado: 'pronto'; dados: DadosDaEstadia | null } | { estado: 'erro' };

/** A tela "Durante a estadia": lê ao abrir e depois de cada anotação; `mensagem` é a frase a anunciar. */
export function useEstadia(tripId: string | undefined) {
  const banco = useBanco();
  const medicao = useMedicao();
  const reavaliarLembretes = useReavaliarLembretes(tripId);
  const ctx = banco.estado === 'pronto' ? banco.banco.ctx : null;
  const [leitura, setLeitura] = useState<LeituraDaEstadia>({ estado: 'carregando' });
  const [mensagem, setMensagem] = useState<string | null>(null);
  const [vez, setVez] = useState(0);

  useFocusEffect(
    useCallback(() => {
      if (!ctx || !tripId) return undefined;
      let vivo = true;
      (async (): Promise<DadosDaEstadia | null> => {
        const viagem = await obterViagem(ctx, tripId);
        if (!viagem) return null;
        const [todos, faltou] = await Promise.all([lerItens(ctx, tripId), lerQueFaltou(ctx, tripId)]);
        return { viagem, itens: todos, faltou, disponivel: faltouDisponivel(viagem) };
      })()
        .then((dados) => {
          if (vivo) setLeitura({ estado: 'pronto', dados });
        })
        .catch((erro: unknown) => {
          console.error(`[campinguim:estadia] erro ao ler: ${erro instanceof Error ? erro.message : String(erro)}`);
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

  const depoisDeGravar = useCallback(
    (r: ResultadoDoFaltou, frase: (nome: string) => string): string | null => {
      if (!r.ok) return r.erro;
      setMensagem(frase(r.item.nome));
      setVez((n) => n + 1);
      return null;
    },
    [],
  );

  const acoes = useMemo(() => {
    const opcoes = { medicao, depois: reavaliarLembretes };
    const semBanco = textos.estadia.erroAoGravar;
    /** Cada ação devolve a mensagem de erro, ou nulo quando gravou. */
    const executar = async (passo: (c: NonNullable<typeof ctx>) => Promise<ResultadoDoFaltou>, frase: (nome: string) => string): Promise<string | null> => {
      if (!ctx) return semBanco;
      try {
        return depoisDeGravar(await passo(ctx), frase);
      } catch (erro) {
        console.error(`[campinguim:estadia] erro ao gravar: ${erro instanceof Error ? erro.message : String(erro)}`);
        return semBanco;
      }
    };
    const anotado = (nome: string) => t('estadia.anotado', { nome });
    return {
      marcar: (itemId: string) => executar((c) => marcarFaltou(c, itemId, opcoes), anotado),
      anotarNovo: (novo: NovoQueFaltou) => (tripId ? executar((c) => anotarQueFaltou(c, tripId, novo, opcoes), anotado) : Promise.resolve(semBanco)),
      tirar: (itemId: string) => executar((c) => tirarDeFaltou(c, itemId), (nome) => t('estadia.tirado', { nome })),
    };
  }, [ctx, tripId, medicao, reavaliarLembretes, depoisDeGravar]);

  if (banco.estado === 'erro') return { leitura: { estado: 'erro' } as LeituraDaEstadia, mensagem, recarregar, acoes };
  return { leitura, mensagem, recarregar, acoes };
}

export type FaltouDoItem = {
  /** Já lido: `false` até a viagem ser lida. */
  pronto: boolean;
  faltou: boolean;
  disponivel: boolean;
  /** Liga ou desliga "faltou" (o toque responde na hora e grava em seguida). */
  alternar: () => void;
  erro: boolean;
};

/** O "faltou" de um item, para a tela do item (dois toques a partir da lista: a linha e este botão). */
export function useFaltouDoItem(tripId: string | undefined, itemId: string, inicial: boolean): FaltouDoItem {
  const banco = useBanco();
  const medicao = useMedicao();
  const reavaliarLembretes = useReavaliarLembretes(tripId);
  const ctx = banco.estado === 'pronto' ? banco.banco.ctx : null;
  const [disponivel, setDisponivel] = useState<boolean | null>(null);
  const [faltou, setFaltou] = useState(inicial);
  const [erro, setErro] = useState(false);

  useEffect(() => setFaltou(inicial), [inicial]);
  useEffect(() => {
    if (!ctx || !tripId) return undefined;
    let vivo = true;
    obterViagem(ctx, tripId)
      .then((viagem) => {
        if (vivo) setDisponivel(viagem !== null && faltouDisponivel(viagem));
      })
      .catch((falha: unknown) => {
        console.error(`[campinguim:estadia] erro ao ler a viagem: ${falha instanceof Error ? falha.message : String(falha)}`);
        if (vivo) setDisponivel(false);
      });
    return () => {
      vivo = false;
    };
  }, [ctx, tripId]);

  const alternar = useCallback(() => {
    if (!ctx) return;
    const ligar = !faltou;
    setFaltou(ligar);
    setErro(false);
    const gravar = ligar ? marcarFaltou(ctx, itemId, { medicao, depois: reavaliarLembretes }) : tirarDeFaltou(ctx, itemId);
    gravar
      .then((r) => {
        if (!r.ok) {
          setFaltou(!ligar);
          setErro(true);
        }
      })
      .catch((falha: unknown) => {
        console.error(`[campinguim:estadia] erro ao gravar o item: ${falha instanceof Error ? falha.message : String(falha)}`);
        setFaltou(!ligar);
        setErro(true);
      });
  }, [ctx, faltou, itemId, medicao, reavaliarLembretes]);

  return { pronto: disponivel !== null, faltou, disponivel: disponivel ?? false, alternar, erro };
}
