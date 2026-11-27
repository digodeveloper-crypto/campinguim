// Abertura do app e origem da instalação (SPEC, seção 12; RET-10, DAT-04).
//   - `app_opened` a cada abertura do app, com `origin`: `icon` (ícone) ou `notification` (toque num
//     lembrete; quem trata o lembrete, a feature 1.6, entrega a origem). `invite_link` só com o link
//     de convite da feature 2.4.
//   - `install_attributed` uma única vez, na primeira abertura, com `channel`. Na 0.1.0 o canal é
//     sempre `unknown`: o app não pede o "install referrer" e não existe link de convite até a 2.4
//     (decidido em 27/11/2026, P20). Sem `invite_token_hash`, que só existe quando veio de convite.
// A marca de "primeira abertura já registrada" fica em `estado_local`. Se o registro falha, a marca
// não é gravada e a próxima abertura tenta de novo. Nada aqui lança erro.
import type { PropriedadesDe } from '@campinguim/core/eventos';

import type { ContextoDeAcesso } from '../dados/acesso/contexto';
import { gravarEstado, lerEstado } from '../dados/acesso/local';
import type { Medicao } from './registrador';

export type OrigemDaAbertura = PropriedadesDe<'app_opened'>['origin'];

/** Chave de `estado_local`: instante (UTC) em que a instalação foi atribuída. */
export const CHAVE_DA_PRIMEIRA_ABERTURA = 'primeira_abertura_registrada';

/** O canal de origem da instalação na 0.1.0. */
export const CANAL_NA_ETAPA_1 = 'unknown';

export async function registrarAberturaDoApp(dependencias: {
  medicao: Medicao;
  ctx: ContextoDeAcesso;
  origem: OrigemDaAbertura;
}): Promise<void> {
  const { medicao, ctx, origem } = dependencias;
  try {
    if ((await lerEstado(ctx, CHAVE_DA_PRIMEIRA_ABERTURA)) === null) {
      const atribuicao = await medicao.registrar('install_attributed', { channel: CANAL_NA_ETAPA_1 });
      if (atribuicao.ok) await gravarEstado(ctx, CHAVE_DA_PRIMEIRA_ABERTURA, ctx.agora());
    }
  } catch {
    // Banco indisponível: o evento de abertura abaixo também não será guardado, sem derrubar o app.
  }
  await medicao.registrar('app_opened', { origin: origem });
}
