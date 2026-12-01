// Ganchos da feature 1.9 para as telas: Em casa (ler, responder, concluir), a ação "Em casa" do rodapé
// da Lista (P33) e o que mudou pelo aprendizado na Lista (faixa da primeira abertura e "desfazer", P40 D5).
// Tudo no aparelho, sem rede (SPEC §4). A regra é de `emCasa.ts` e `mudancas.ts`; aqui só React.
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

import { useBanco } from '../dados/ProvedorDoBanco';
import type { Viagem } from '../dados/acesso/viagens';
import { useReavaliarLembretes } from '../lembretes/ganchos';
import type { ItemGravado } from '../lista/conversao';
import { useMedicao } from '../medicao/ProvedorDaMedicao';
import { t, textos } from '../textos';
import { concluirEmCasa, emCasaDisponivel, lerEmCasa, respostaDepoisDoToque, respostaDoItem, responder, type DadosDeEmCasa, type Resposta } from './emCasa';
import { abrirResumo, desfazer, itensQueMudaram } from './mudancas';

const erroNoRegistro = (onde: string, erro: unknown) =>
  console.error(`[campinguim:aprendizado] erro ao ${onde}: ${erro instanceof Error ? erro.message : String(erro)}`);

export type LeituraDeEmCasa = { estado: 'carregando' } | { estado: 'pronto'; dados: DadosDeEmCasa | null } | { estado: 'erro' };

/** A tela Em casa: lê ao abrir (e ao voltar ao primeiro plano), grava cada toque e conclui. */
export function useEmCasa(tripId: string | undefined) {
  const banco = useBanco();
  const medicao = useMedicao();
  const ctx = banco.estado === 'pronto' ? banco.banco.ctx : null;
  const [leitura, setLeitura] = useState<LeituraDeEmCasa>({ estado: 'carregando' });
  const [erro, setErro] = useState<string | null>(null);
  const [anuncio, setAnuncio] = useState<string | null>(null);
  const [vez, setVez] = useState(0);
  const reavaliarLembretes = useReavaliarLembretes(tripId);

  useFocusEffect(
    useCallback(() => {
      if (!ctx || !tripId) return undefined;
      let vivo = true;
      lerEmCasa(ctx, tripId)
        .then((dados) => {
          if (vivo) setLeitura({ estado: 'pronto', dados });
        })
        .catch((e: unknown) => {
          erroNoRegistro('ler Em casa', e);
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

  // A memória é a verdade do toque (a opção muda na hora); o banco a segue.
  const dadosAgora = useRef<DadosDeEmCasa | null>(null);
  dadosAgora.current = leitura.estado === 'pronto' ? leitura.dados : null;

  const tocar = useCallback(
    async (item: ItemGravado, tocada: Resposta) => {
      const dados = dadosAgora.current;
      if (!ctx || !dados) return;
      const nova = respostaDepoisDoToque(respostaDoItem(item), tocada);
      const itens = dados.itens.map((i) => (i.id === item.id ? { ...i, estado: { ...i.estado, missing: nova === 'faltou', leftover: nova === 'sobrou' } } : i));
      const depois = { ...dados, itens };
      dadosAgora.current = depois;
      setLeitura({ estado: 'pronto', dados: depois });
      setErro(null);
      setAnuncio(t('emCasa.opcaoAria', { nome: item.nome, opcao: nova === null ? textos.emCasa.semResposta : textos.estados[nova] }));
      try {
        await responder(ctx, item.id, nova, medicao);
      } catch (e) {
        erroNoRegistro('gravar a resposta', e);
        setErro(textos.emCasa.erroAoGravar);
        setVez((n) => n + 1);
      }
    },
    [ctx, medicao],
  );

  const concluir = useCallback(async () => {
    if (!ctx || !tripId) return;
    try {
      if (await concluirEmCasa(ctx, tripId)) reavaliarLembretes();
      setErro(null);
    } catch (e) {
      erroNoRegistro('concluir Em casa', e);
      setErro(textos.emCasa.erroAoGravar);
    }
    setVez((n) => n + 1);
  }, [ctx, tripId, reavaliarLembretes]);

  if (banco.estado === 'erro') return { leitura: { estado: 'erro' } as LeituraDeEmCasa, erro, anuncio, recarregar, tocar, concluir };
  return { leitura, erro, anuncio, recarregar, tocar, concluir };
}

/** A Lista mostra "Em casa" no rodapé (P33)? Em `returning`, depois da volta concluída. */
export function useEmCasaDisponivel(viagem: Pick<Viagem, 'id' | 'status'> | null): boolean {
  const banco = useBanco();
  const ctx = banco.estado === 'pronto' ? banco.banco.ctx : null;
  const [disponivel, setDisponivel] = useState(false);
  const id = viagem?.id;
  const status = viagem?.status;
  useFocusEffect(
    useCallback(() => {
      if (!ctx || !id || status !== 'returning') return undefined;
      let vivo = true;
      emCasaDisponivel(ctx, { id, status })
        .then((sim) => {
          if (vivo) setDisponivel(sim);
        })
        .catch((e: unknown) => erroNoRegistro('ler a volta', e));
      return () => {
        vivo = false;
      };
    }, [ctx, id, status]),
  );
  return status === 'returning' && disponivel;
}

/**
 * O que mudou pelo aprendizado na Lista: a faixa de resumo (só na primeira abertura, P40 D5) e o
 * "desfazer" de cada item (na faixa e na linha). `reler` relê a lista depois de desfazer.
 */
export function useAprendizadoNaLista(tripId: string | undefined, itens: readonly ItemGravado[] | null, reler: () => void) {
  const banco = useBanco();
  const ctx = banco.estado === 'pronto' ? banco.banco.ctx : null;
  const [noResumo, setNoResumo] = useState<ReadonlySet<string> | null>(null);
  const [mensagem, setMensagem] = useState<string | null>(null);
  const perguntou = useRef(false);

  useEffect(() => {
    if (!ctx || !tripId || !itens || perguntou.current) return;
    perguntou.current = true;
    const mudaram = itensQueMudaram(itens);
    abrirResumo(ctx, tripId, mudaram.length)
      .then((abre) => {
        if (abre) setNoResumo(new Set(mudaram.map((i) => i.id)));
      })
      .catch((e: unknown) => erroNoRegistro('ler o resumo', e));
  }, [ctx, tripId, itens]);

  const aoDesfazer = useCallback(
    async (item: ItemGravado) => {
      if (!ctx || !tripId) return;
      try {
        await desfazer(ctx, tripId, item.id);
        setMensagem(t('aprendizado.desfeito', { nome: item.nome }));
      } catch (e) {
        erroNoRegistro('desfazer', e);
        setMensagem(textos.aprendizado.erroAoDesfazer);
      }
      reler();
    },
    [ctx, tripId, reler],
  );

  // A faixa mostra os itens que estavam nela e ainda têm marca (o desfeito sai da faixa).
  const resumo = noResumo && itens ? itensQueMudaram(itens).filter((i) => noResumo.has(i.id)) : null;
  return { resumo, mostrarFaixa: noResumo !== null, mensagem, aoDesfazer };
}
