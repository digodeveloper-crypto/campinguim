// Ganchos da raiz do app para os lembretes (feature 1.6). Ficam em `app/_layout.tsx`, dentro dos
// provedores do banco e da medição.
//   - `useLembretesEmDia`: ao abrir, ao voltar ao primeiro plano e ao ir para o segundo plano, deixa
//     os avisos do sistema iguais às viagens (a lista é gerada na tela da viagem, depois da criação;
//     os itens mudam na lista). Sem internet, como o resto.
//   - `useReavaliarLembretes`: para a marcação da lista e da tela do item (1.4): depois de gravar uma
//     mudança de estado, o aviso de 3 dias passa a mostrar o número atual de itens a separar (RET-04).
//   - `useAbrirTelaDoAviso`: tocar no aviso abre a tela da viagem, não o início (SPEC §10), com o app
//     aberto, em segundo plano ou fechado; registra `notification_opened` com o tipo do aviso.
import * as Notifications from 'expo-notifications';
import { usePathname, useRootNavigationState, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef } from 'react';
import { AppState } from 'react-native';

import { useBanco } from '../dados/ProvedorDoBanco';
import type { OrigemDaAbertura } from '../medicao/abertura';
import { useMedicao } from '../medicao/ProvedorDaMedicao';
import { agruparPassadas } from './agrupar';
import { sistemaDoAparelho } from './avisosDoSistema';
import { reagendarTodosOsLembretes, reavaliarLembretes, semFalhar } from './motor';
import { lerDadosDoAviso } from './regras';

export function useLembretesEmDia(): void {
  const banco = useBanco();
  const ctx = banco.estado === 'pronto' ? banco.banco.ctx : null;
  useEffect(() => {
    if (!ctx) return undefined;
    const acertar = (refazer = false) => void semFalhar(() => reagendarTodosOsLembretes({ ctx, sistema: sistemaDoAparelho }, { refazer }));
    // Ao abrir, agenda tudo de novo: depois de "forçar parada" os alarmes sumiram do Android.
    acertar(true);
    const assinatura = AppState.addEventListener('change', (estado) => {
      if (estado === 'active' || estado === 'background') acertar();
    });
    return () => assinatura.remove();
  }, [ctx]);
}

/** A reavaliação dos avisos de uma viagem, com os toques seguidos agrupados numa passada só. */
export function useReavaliarLembretes(tripId: string | undefined): () => void {
  const banco = useBanco();
  const ctx = banco.estado === 'pronto' ? banco.banco.ctx : null;
  return useMemo(() => {
    if (!ctx || !tripId) return () => undefined;
    const pedir = agruparPassadas(() => semFalhar(() => reavaliarLembretes({ ctx, sistema: sistemaDoAparelho }, tripId)));
    return () => void pedir();
  }, [ctx, tripId]);
}

/** A chave de uma resposta (o mesmo toque não abre a tela duas vezes). */
const chaveDoToque = (r: Notifications.NotificationResponse) => `${r.notification.request.identifier}:${String(r.notification.date)}`;
const tocados = new Set<string>();

/** Origem da abertura para a medição (1.11): `notification` quando o app abriu por um lembrete. */
export function origemDaAberturaPeloAviso(): OrigemDaAbertura {
  try {
    const r = Notifications.getLastNotificationResponse();
    return r && lerDadosDoAviso(r.notification.request.content.data) ? 'notification' : 'icon';
  } catch {
    return 'icon';
  }
}

export function useAbrirTelaDoAviso(): void {
  const roteador = useRouter();
  const medicao = useMedicao();
  const caminho = usePathname();
  const navegadorMontado = Boolean(useRootNavigationState()?.key);
  const resposta = Notifications.useLastNotificationResponse();
  // O caminho muda a cada tela; lido daqui, sem refazer o efeito por causa dele.
  const caminhoAtual = useRef(caminho);
  caminhoAtual.current = caminho;

  useEffect(() => {
    // Só depois que o navegador montou (achado da F0-3: antes disso o toque se perdia).
    if (!navegadorMontado || !resposta) return;
    const chave = chaveDoToque(resposta);
    if (tocados.has(chave)) return;
    const dados = lerDadosDoAviso(resposta.notification.request.content.data);
    if (!dados) return;
    tocados.add(chave);
    void medicao.registrar('notification_opened', { kind: dados.tipo });
    // Abertura a frio: o `+native-intent` já abriu esta tela.
    if (caminhoAtual.current !== dados.url) roteador.push(dados.url as never);
  }, [navegadorMontado, resposta, medicao, roteador]);
}
