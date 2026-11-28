import * as Notifications from 'expo-notifications';

import { lerDadosDoAviso } from '../src/lembretes/regras';

// Abertura a frio pelo toque num lembrete (feature 1.6; achado da prova F0-3): o app já nasce na
// tela da viagem do aviso, sem corrida com a raiz, que decide o destino só depois de ler o banco.
// Em qualquer outra abertura, o caminho segue como veio.
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }): string {
  try {
    if (initial) {
      const dados = lerDadosDoAviso(Notifications.getLastNotificationResponse()?.notification.request.content.data);
      if (dados) return dados.url;
    }
  } catch {
    // Sem resposta legível, abre pelo caminho normal.
  }
  return path;
}
