// O sistema de avisos do aparelho (expo-notifications), atrás da porta `SistemaDeAvisos`. Agendado
// pelo AlarmManager do Android: chega sem internet e com o app fechado (prova F0-3). O aviso sai no
// canal "Lembretes de viagem", com importância alta: aparece na barra, faz o som e vibra conforme o
// aparelho (por isso a permissão VIBRATE fica, pendência T8; docs/lembretes.md).
import * as Notifications from 'expo-notifications';
import { Linking } from 'react-native';

import { textos } from '../textos';
import { CANAL_DOS_LEMBRETES } from './configuracao';
import { dadosDoAviso, type LembretePlanejado } from './regras';
import type { PermissaoDeAviso, SistemaDeAvisos } from './sistema';

let canalPronto: Promise<unknown> | null = null;
function prepararCanal(): Promise<unknown> {
  // O Android 13 só mostra o pedido de permissão depois que o app tem um canal.
  canalPronto ??= Notifications.setNotificationChannelAsync(CANAL_DOS_LEMBRETES, {
    name: textos.notificacoes.canal,
    importance: Notifications.AndroidImportance.HIGH,
    enableVibrate: true,
  }).catch((erro: unknown) => {
    canalPronto = null;
    throw erro;
  });
  return canalPronto;
}

function permissaoDe(r: Notifications.NotificationPermissionsStatus): PermissaoDeAviso {
  if (r.granted) return 'concedida';
  return r.status === Notifications.PermissionStatus.UNDETERMINED ? 'nao-pedida' : 'negada';
}

/** Aviso que chega com o app aberto também aparece na barra (F0-3). Chamado uma vez, na raiz. */
export function mostrarAvisosComOAppAberto(): void {
  Notifications.setNotificationHandler({
    handleNotification: () =>
      Promise.resolve({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
  });
}

export const sistemaDoAparelho: SistemaDeAvisos = {
  async agendar(l: LembretePlanejado) {
    await prepararCanal();
    await Notifications.scheduleNotificationAsync({
      identifier: l.id,
      content: { title: l.titulo, body: l.corpo, data: dadosDoAviso(l) },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(l.quando), channelId: CANAL_DOS_LEMBRETES },
    });
  },
  async cancelar(id: string) {
    await Notifications.cancelScheduledNotificationAsync(id);
  },
  async listarAgendados() {
    return (await Notifications.getAllScheduledNotificationsAsync()).map((r) => ({
      id: r.identifier,
      titulo: r.content.title,
      corpo: r.content.body,
      dados: r.content.data,
    }));
  },
  async lerPermissao() {
    return permissaoDe(await Notifications.getPermissionsAsync());
  },
  async pedirPermissao() {
    await prepararCanal();
    return permissaoDe(await Notifications.requestPermissionsAsync());
  },
  async lerAlarmeExato() {
    return (await Notifications.getExactAlarmPermissionsAsync()).granted;
  },
  async pedirAlarmeExato() {
    return (await Notifications.requestExactAlarmPermissionsAsync()).granted;
  },
  async abrirConfiguracoes() {
    await Linking.openSettings();
  },
};
